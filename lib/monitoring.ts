import "server-only";

import { lookup } from "node:dns/promises";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { createConnection, isIP } from "node:net";
import { execFile } from "node:child_process";
import { z } from "zod";
import { MonitorStatus, MonitorType, type Monitor } from "@prisma/client";
import { prisma } from "@/lib/prisma";

const monitorInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  target: z.string().trim().min(1).max(2048),
  port: z.coerce.number().int().min(1).max(65535).optional(),
  notifyEmail: z.boolean(),
  telegramChatId: z.string().trim().max(128).optional(),
  checkType: z.enum(["HTTP", "TCP", "ICMP", "MAIL", "CUSTOM"]).optional(),
  customExpectedOutput: z.string().trim().max(4096).optional(),
});

const dnsOverHttpsResponseSchema = z.object({
  Status: z.number(),
  Answer: z.array(z.object({ type: z.number(), data: z.string() })).optional(),
});

export type ParsedMonitorInput = {
  name: string;
  target: string;
  type: MonitorType;
  port: number | null;
  notifyEmail: boolean;
  telegramChatId: string | null;
  customExpectedOutput: string | null;
};

function isPublicAddress(address: string) {
  const family = isIP(address);
  if (family === 4) {
    const [a, b] = address.split(".").map(Number);
    return !(
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && (b === 0 || b === 168)) ||
      (a === 198 && (b === 18 || b === 19 || b === 51)) ||
      (a === 203 && b === 0) ||
      a >= 224
    );
  }

  if (family === 6) {
    const normalized = address.toLowerCase();
    if (normalized.startsWith("::ffff:")) {
      return isPublicAddress(normalized.slice(7));
    }
    if (normalized.startsWith("2001:db8:")) return false;
    return normalized.startsWith("2") || normalized.startsWith("3");
  }
  return false;
}

function isDnsLookupError(error: unknown) {
  return error instanceof Error &&
    "code" in error &&
    [
      "ENOTFOUND",
      "EAI_AGAIN",
      "EAI_FAIL",
      "EAI_NODATA",
      "ESERVFAIL",
      "ETIMEOUT",
      "ECONNREFUSED",
      "ECONNRESET",
    ].includes(String(error.code));
}

async function resolveWithDnsOverHttps(hostname: string) {
  const answers = await Promise.all(([{ type: 1, family: 4 }, { type: 28, family: 6 }] as const).map(
    async ({ type, family }) => {
      const query = new URL("https://cloudflare-dns.com/dns-query");
      query.searchParams.set("name", hostname);
      query.searchParams.set("type", String(type));
      const response = await fetch(query, {
        headers: { accept: "application/dns-json" },
        signal: AbortSignal.timeout(5_000),
      });
      if (!response.ok) {
        throw new Error(`DNS-over-HTTPS resolver returned HTTP ${response.status}`);
      }

      const parsed = dnsOverHttpsResponseSchema.safeParse(await response.json());
      if (!parsed.success) throw new Error("DNS-over-HTTPS resolver returned an invalid response");
      if (parsed.data.Status !== 0) {
        throw new Error(`DNS-over-HTTPS lookup failed with status ${parsed.data.Status}`);
      }

      return (parsed.data.Answer ?? [])
        .filter((answer) => answer.type === type)
        .map(({ data }) => {
          if (isIP(data) !== family) throw new Error("DNS-over-HTTPS resolver returned an invalid IP address");
          return { address: data, family };
        });
    },
  ));
  const addresses = answers.flat();
  if (addresses.length === 0 || addresses.some(({ address }) => !isPublicAddress(address))) {
    throw new Error("Target must resolve only to public IP addresses");
  }
  return addresses[0];
}

async function resolvePublicAddress(hostname: string) {
  const cleanHostname = hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (
    !cleanHostname ||
    cleanHostname === "localhost" ||
    cleanHostname.endsWith(".localhost") ||
    cleanHostname.endsWith(".local")
  ) {
    throw new Error("Local network targets are not allowed");
  }

  if (isIP(cleanHostname)) {
    if (!isPublicAddress(cleanHostname)) {
      throw new Error("Private or reserved IP addresses are not allowed");
    }
    return { address: cleanHostname, family: isIP(cleanHostname) };
  }

  let addresses: { address: string; family: number }[];
  try {
    addresses = await lookup(cleanHostname, { all: true, verbatim: true });
  } catch (error) {
    if (!isDnsLookupError(error)) throw error;
    addresses = [];
  }
  if (addresses.length === 0) {
    try {
      return await resolveWithDnsOverHttps(cleanHostname);
    } catch (fallbackError) {
      throw new Error("Could not resolve hostname. Check its DNS records and try again.", {
        cause: fallbackError,
      });
    }
  }
  if (addresses.some(({ address }) => !isPublicAddress(address))) {
    throw new Error("Target must resolve only to public IP addresses");
  }
  return addresses[0];
}

async function validateMonitorTarget(hostname: string) {
  try {
    await resolvePublicAddress(hostname);
  } catch (error) {
    const code = error instanceof Error && "code" in error ? error.code : undefined;
    if (code === "ENOTFOUND" || code === "EAI_AGAIN" || code === "ESERVFAIL") return;
    throw error;
  }
}

export async function parseMonitorInput(input: unknown): Promise<ParsedMonitorInput> {
  const parsed = monitorInputSchema.safeParse(input);
  if (!parsed.success) throw new Error("Check the monitor details and try again");

  const { name, target, port, notifyEmail, telegramChatId, checkType, customExpectedOutput } = parsed.data;
  let normalizedTarget: string;
  let type: MonitorType;
  let normalizedPort: number | null;

  if (checkType === "ICMP") {
    const host = target.replace(/^\[|\]$/g, "");
    if (
      host.length > 253 ||
      !/^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)(?:\.(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?))*$/.test(host) &&
      !isIP(host)
    ) {
      throw new Error("Enter a valid IP address or hostname");
    }
    await validateMonitorTarget(host);
    normalizedTarget = host;
    type = MonitorType.ICMP;
    normalizedPort = null;
  } else if (checkType === "MAIL") {
    const host = target.replace(/^\[|\]$/g, "");
    if (
      host.length > 253 ||
      !/^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)(?:\.(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?))*$/.test(host) &&
      !isIP(host)
    ) {
      throw new Error("Enter a valid mail server hostname or IP");
    }
    await validateMonitorTarget(host);
    normalizedTarget = host;
    type = MonitorType.MAIL;
    normalizedPort = port ?? 587;
  } else if (checkType === "CUSTOM") {
    const rawTarget = /^https?:\/\//i.test(target) ? target : `https://${target}`;
    let url: URL;
    try {
      url = new URL(rawTarget);
    } catch {
      throw new Error("Enter a valid URL or hostname for CUSTOM checks");
    }
    if (
      (url.protocol !== "http:" && url.protocol !== "https:") ||
      url.username ||
      url.password
    ) {
      throw new Error("Only public HTTP and HTTPS URLs are supported");
    }
    await validateMonitorTarget(url.hostname);
    normalizedTarget = url.toString();
    type = MonitorType.CUSTOM;
    normalizedPort = null;
    if (!customExpectedOutput) {
      throw new Error("Enter the output that must be present for CUSTOM checks");
    }
  } else if (/^https?:\/\//i.test(target)) {
    let url: URL;
    try {
      url = new URL(target);
    } catch {
      throw new Error("Enter a valid website URL or a server IP/hostname");
    }
    if (
      (url.protocol !== "http:" && url.protocol !== "https:") ||
      url.username ||
      url.password
    ) {
      throw new Error("Only public HTTP and HTTPS URLs are supported");
    }
    await validateMonitorTarget(url.hostname);
    normalizedTarget = url.toString();
    type = MonitorType.HTTP;
    normalizedPort = null;
  } else {
    const host = target.replace(/^\[|\]$/g, "");
    if (
      host.length > 253 ||
      !/^(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)(?:\.(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?))*$/.test(host) &&
      !isIP(host)
    ) {
      throw new Error("Enter a valid IP address or hostname");
    }
    await validateMonitorTarget(host);
    normalizedTarget = host;
    type = MonitorType.TCP;
    normalizedPort = port ?? 443;
  }

  if (telegramChatId && !/^-?\d+$/.test(telegramChatId)) {
    throw new Error("Telegram chat ID must contain only digits");
  }

  return {
    name,
    target: normalizedTarget,
    type,
    port: normalizedPort,
    notifyEmail,
    telegramChatId: telegramChatId || null,
    customExpectedOutput: type === MonitorType.CUSTOM ? customExpectedOutput ?? null : null,
  };
}

function checkHttp(target: string) {
  return new Promise<{ responseTimeMs: number; statusCode: number }>(async (resolve, reject) => {
    try {
      const url = new URL(target);
      const hostname = url.hostname.replace(/^\[|\]$/g, "");
      const { address, family } = await resolvePublicAddress(hostname);
      const startedAt = Date.now();
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(new Error("Request timed out")), 10_000);
      const request = (url.protocol === "https:" ? httpsRequest : httpRequest)({
        hostname: address,
        family,
        port: url.port ? Number(url.port) : url.protocol === "https:" ? 443 : 80,
        path: `${url.pathname}${url.search}`,
        method: "GET",
        headers: { host: url.host, "user-agent": "DMonitoring/1.0" },
        signal: controller.signal,
        ...(url.protocol === "https:" && !isIP(hostname) ? { servername: hostname } : {}),
      }, (response) => {
        const statusCode = response.statusCode ?? 0;
        const responseTimeMs = Date.now() - startedAt;
        clearTimeout(timeout);
        response.destroy();
        resolve({ responseTimeMs, statusCode });
      });

      request.once("error", (error) => {
        clearTimeout(timeout);
        reject(error);
      });
      request.end();
    } catch (error) {
      reject(error);
    }
  });
}

function checkTcp(target: string, port: number) {
  return new Promise<number>((resolve, reject) => {
    void resolvePublicAddress(target).then(({ address, family }) => {
      const startedAt = Date.now();
      const socket = createConnection({
        host: address,
        family,
        port,
      });
      socket.setTimeout(10_000);
      socket.once("connect", () => {
        socket.destroy();
        resolve(Date.now() - startedAt);
      });
      socket.once("timeout", () => socket.destroy(new Error("Connection timed out")));
      socket.once("error", reject);
    }).catch(reject);
  });
}

async function sendEmail(monitor: Monitor, down: boolean, details: string) {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) throw new Error("RESEND_API_KEY and EMAIL_FROM must be configured");

  const user = await prisma.user.findUniqueOrThrow({ where: { id: monitor.userId } });
  if (!user.emailNotifications) return;
  const state = down ? "is DOWN" : "has recovered";
  const recipient = user.notificationEmail?.trim() || user.email;
  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [recipient],
      subject: `DMonitoring: ${monitor.name} ${state}`,
      text: `${monitor.name} (${monitor.target}) ${state}.${details ? `\nDetails: ${details}` : ""}`,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Email provider returned HTTP ${response.status}`);
}

async function sendTelegram(monitor: Monitor, down: boolean, details: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token || !monitor.telegramChatId) {
    throw new Error("TELEGRAM_BOT_TOKEN and a Telegram chat ID must be configured");
  }

  const state = down ? "is DOWN" : "has recovered";
  const response = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: monitor.telegramChatId,
      text: `${monitor.name} (${monitor.target}) ${state}.${details ? `\nDetails: ${details}` : ""}`,
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`Telegram API returned HTTP ${response.status}`);
}

function checkIcmp(target: string) {
  return new Promise<number>(async (resolve, reject) => {
    try {
      const { address } = await resolvePublicAddress(target);
      const startedAt = Date.now();
      const args = process.platform === "darwin"
        ? ["-c", "3", "-W", "5000", address]
        : ["-c", "3", "-W", "5", address];
      execFile("ping", args, { timeout: 20_000 }, (error, stdout) => {
        if (error) {
          const packetSummary = typeof stdout === "string"
            ? stdout.match(/(\d+)% packet loss/)
            : null;
          if (packetSummary && packetSummary[1] === "100") {
            reject(new Error("ICMP ping received no replies"));
          } else {
            reject(new Error("ICMP ping failed"));
          }
          return;
        }
        resolve(Date.now() - startedAt);
      });
    } catch (error) {
      reject(error);
    }
  });
}

async function checkCustom(target: string, expectedOutput: string | null) {
  if (!expectedOutput) throw new Error("CUSTOM check has no expected output");
  const response = await fetch(target, {
    redirect: "follow",
    signal: AbortSignal.timeout(10_000),
  });
  const statusCode = response.status;
  if (statusCode < 200 || statusCode >= 400) {
    throw Object.assign(new Error(`Website returned HTTP ${statusCode}`), { statusCode });
  }
  const body = await response.text();
  if (!body.includes(expectedOutput)) {
    throw Object.assign(new Error("Custom output did not match the expected text"), { statusCode });
  }
  return { responseTimeMs: 0, statusCode };
}

export async function checkMonitor(monitor: Monitor) {
  let status: MonitorStatus;
  let responseTimeMs: number | null = null;
  let statusCode: number | null = null;
  let lastError: string | null = null;

  try {
    if (monitor.type === MonitorType.HTTP) {
      const result = await checkHttp(monitor.target);
      responseTimeMs = result.responseTimeMs;
      statusCode = result.statusCode;
      if (statusCode < 200 || statusCode >= 400) {
        throw new Error(`Website returned HTTP ${statusCode}`);
      }
    } else if (monitor.type === MonitorType.CUSTOM) {
      const startedAt = Date.now();
      const result = await checkCustom(monitor.target, monitor.customExpectedOutput);
      responseTimeMs = Date.now() - startedAt;
      statusCode = result.statusCode;
    } else if (monitor.type === MonitorType.ICMP) {
      responseTimeMs = await checkIcmp(monitor.target);
    } else if (monitor.type === MonitorType.MAIL) {
      responseTimeMs = await checkTcp(monitor.target, monitor.port ?? 587);
    } else {
      responseTimeMs = await checkTcp(monitor.target, monitor.port ?? 443);
    }
    status = MonitorStatus.UP;
  } catch (error) {
    status = MonitorStatus.DOWN;
    lastError = error instanceof Error ? error.message.slice(0, 500) : "Monitor check failed";
  }

  const previousStatus = monitor.status;
  const checkedAt = new Date();
  const [updated] = await prisma.$transaction([
    prisma.monitor.update({
      where: { id: monitor.id },
      data: {
        status,
        lastCheckedAt: checkedAt,
        responseTimeMs,
        statusCode,
        lastError,
      },
    }),
    prisma.monitorCheck.create({
      data: {
        monitorId: monitor.id,
        status,
        responseTimeMs,
        statusCode,
        lastError,
        checkedAt,
      },
    }),
  ]);

  if (previousStatus !== status && (status === MonitorStatus.DOWN || previousStatus === MonitorStatus.DOWN)) {
    const down = status === MonitorStatus.DOWN;
    const details = lastError ?? (statusCode ? `HTTP ${statusCode}` : "");
    const deliveries = [
      ...(monitor.notifyEmail ? [["email", () => sendEmail(monitor, down, details)] as const] : []),
      ...(monitor.telegramChatId ? [["Telegram", () => sendTelegram(monitor, down, details)] as const] : []),
    ];
    await Promise.all(deliveries.map(async ([channel, send]) => {
      try {
        await send();
      } catch (error) {
        console.error(`Monitor ${monitor.id} ${channel} notification failed`, error);
      }
    }));
  }

  return updated;
}
