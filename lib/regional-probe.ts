import "server-only";

import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import {
  RegionalProbeStatus,
  type AdminSshKey,
  type RegionalProbeServer,
} from "@prisma/client";
import { Client, type ConnectConfig } from "ssh2";

const MAX_PROBE_OUTPUT_BYTES = 8_192;
const PROBE_TIMEOUT_MS = 20_000;
const REGIONAL_PROBE_HEALTH_TIMEOUT_MS = 8_000;
export const MAX_REGIONAL_PROBES = 8;

const remoteProbeScript = `
import base64,http.client,ipaddress,json,socket,ssl,sys,time,urllib.parse
def emit(value):
 print(json.dumps(value,separators=(",",":")))
try:
 raw=base64.b64decode(sys.argv[1],validate=True).decode("utf-8")
 if any(ord(c)<32 or ord(c)==127 for c in raw): raise ValueError("Invalid URL")
 u=urllib.parse.urlsplit(raw)
 if u.scheme not in ("http","https") or not u.hostname or u.username or u.password: raise ValueError("Only public HTTP and HTTPS URLs are allowed")
 host=u.hostname
 try: host=host.encode("idna").decode("ascii")
 except UnicodeError: raise ValueError("Invalid hostname")
 port=u.port
 if port is None: port=443 if u.scheme=="https" else 80
 if port<1 or port>65535: raise ValueError("Invalid port")
 infos=socket.getaddrinfo(host,port,type=socket.SOCK_STREAM)
 if not infos: raise OSError("Hostname did not resolve")
 for item in infos:
  if not ipaddress.ip_address(item[4][0]).is_global: raise ValueError("Target resolves to a non-public IP address")
 family,socktype,proto,_,address=infos[0]
 path=urllib.parse.quote(u.path or "/",safe="/%:@!$&'()*+,;=-._~")
 query=urllib.parse.quote(u.query,safe="/?%:@!$&'()*+,;=-._~")
 target=path+("?"+query if query else "")
 host_header=("["+host+"]" if ":" in host else host)+(f":{port}" if port!=(443 if u.scheme=="https" else 80) else "")
 start=time.monotonic()
 sock=socket.socket(family,socktype,proto)
 sock.settimeout(8)
 sock.connect(address)
 if u.scheme=="https": sock=ssl.create_default_context().wrap_socket(sock,server_hostname=host)
 request=("GET "+target+" HTTP/1.1\\r\\nHost: "+host_header+"\\r\\nUser-Agent: DMonitoring-Regional-Probe/1.0\\r\\nAccept: */*\\r\\nRange: bytes=0-0\\r\\nConnection: close\\r\\n\\r\\n").encode("ascii")
 sock.sendall(request)
 response=http.client.HTTPResponse(sock)
 response.begin()
 emit({"latencyMs":round((time.monotonic()-start)*1000),"statusCode":response.status,"reason":response.reason})
 response.close()
except Exception as error:
 emit({"error":(type(error).__name__+": "+str(error))[:450]})
`;

const encodedRemoteProbeScript = Buffer.from(remoteProbeScript).toString("base64");

export type ProbeSecret = {
  privateKey: string;
  passphrase: string;
};

type ProbeResponse = {
  latencyMs?: number;
  statusCode?: number;
  reason?: string;
  error?: string;
};

export type RegionalProbeOutcome = {
  status: RegionalProbeStatus;
  latencyMs: number | null;
  statusCode: number | null;
  error: string | null;
};

export type SshServerAddress = Pick<
  RegionalProbeServer,
  "host" | "port" | "hostKeyFingerprint"
>;
type SshKeyCredentials = Pick<
  AdminSshKey,
  "username" | "secretCiphertext" | "secretIv" | "secretTag"
>;

function getEncryptionKey() {
  const encoded = process.env.REGIONAL_PROBE_ENCRYPTION_KEY?.trim();
  if (!encoded) throw new Error("REGIONAL_PROBE_ENCRYPTION_KEY is not configured");
  const key = Buffer.from(encoded, "base64");
  if (key.length !== 32 || key.toString("base64") !== encoded) {
    throw new Error("REGIONAL_PROBE_ENCRYPTION_KEY must be a base64-encoded 32-byte key");
  }
  return key;
}

export function encryptProbeSecret(secret: ProbeSecret) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", getEncryptionKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(secret), "utf8"),
    cipher.final(),
  ]);
  return {
    secretCiphertext: ciphertext.toString("base64"),
    secretIv: iv.toString("base64"),
    secretTag: cipher.getAuthTag().toString("base64"),
  };
}

function decryptProbeSecret(server: Pick<
  SshKeyCredentials,
  "secretCiphertext" | "secretIv" | "secretTag"
>): ProbeSecret {
  const decipher = createDecipheriv(
    "aes-256-gcm",
    getEncryptionKey(),
    Buffer.from(server.secretIv, "base64"),
  );
  decipher.setAuthTag(Buffer.from(server.secretTag, "base64"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(server.secretCiphertext, "base64")),
    decipher.final(),
  ]).toString("utf8");
  const secret = JSON.parse(plaintext) as Partial<ProbeSecret>;
  if (typeof secret.privateKey !== "string" || typeof secret.passphrase !== "string") {
    throw new Error("Stored regional probe credentials are invalid");
  }
  return { privateKey: secret.privateKey, passphrase: secret.passphrase };
}

function errorOutcome(error: string): RegionalProbeOutcome {
  return {
    status: RegionalProbeStatus.ERROR,
    latencyMs: null,
    statusCode: null,
    error: error.slice(0, 500),
  };
}

function parseProbeResponse(output: string): RegionalProbeOutcome {
  let response: ProbeResponse;
  try {
    response = JSON.parse(output) as ProbeResponse;
  } catch {
    return errorOutcome("Probe returned an invalid response");
  }
  if (typeof response.error === "string") return errorOutcome(response.error);
  if (
    typeof response.latencyMs !== "number" ||
    !Number.isFinite(response.latencyMs) ||
    response.latencyMs < 0 ||
    typeof response.statusCode !== "number" ||
    !Number.isInteger(response.statusCode) ||
    response.statusCode < 100 ||
    response.statusCode > 599
  ) {
    return errorOutcome("Probe returned incomplete check results");
  }
  const status = response.statusCode < 400
    ? RegionalProbeStatus.UP
    : RegionalProbeStatus.DOWN;
  return {
    status,
    latencyMs: Math.round(response.latencyMs),
    statusCode: response.statusCode,
    error: status === RegionalProbeStatus.DOWN
      ? `HTTP ${response.statusCode}${response.reason ? ` ${response.reason}` : ""}`.slice(0, 500)
      : null,
  };
}

function getSshConnectionConfig(
  server: SshServerAddress,
  key: Pick<SshKeyCredentials, "username">,
  secret: ProbeSecret,
): ConnectConfig {
  return {
    host: server.host,
    port: server.port,
    username: key.username,
    privateKey: secret.privateKey,
    ...(secret.passphrase ? { passphrase: secret.passphrase } : {}),
    readyTimeout: 8_000,
    keepaliveInterval: 5_000,
    keepaliveCountMax: 2,
    hostVerifier: (hostKey: Buffer) => {
      const fingerprint = `SHA256:${createHash("sha256")
        .update(hostKey)
        .digest("base64")
        .replace(/=+$/, "")}`;
      return fingerprint === server.hostKeyFingerprint;
    },
  };
}

function runRemoteCommand(
  server: SshServerAddress,
  key: SshKeyCredentials,
  command: string,
  timeoutMs = PROBE_TIMEOUT_MS,
): Promise<{ stdout: string; stderr: string; exitCode: number | null }> {
  const secret = decryptProbeSecret(key);
  return new Promise((resolve, reject) => {
    const client = new Client();
    let settled = false;
    let outputBytes = 0;
    let stdout = "";
    let stderr = "";
    const timeout = setTimeout(() => finish(new Error("SSH probe timed out")), timeoutMs);

    function finish(
      error: Error | null,
      result?: { stdout: string; stderr: string; exitCode: number | null },
    ) {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      client.end();
      if (error) reject(error);
      else if (result) resolve(result);
      else reject(new Error("SSH command completed without a result"));
    };

    client.once("error", (error) => finish(new Error(`SSH: ${error.message}`)));
    client.once("ready", () => {
      client.exec(command, (error, stream) => {
        if (error) {
          finish(new Error(`SSH: ${error.message}`));
          return;
        }

        stream.on("data", (chunk: Buffer) => {
          outputBytes += chunk.length;
          if (outputBytes > MAX_PROBE_OUTPUT_BYTES) {
            finish(new Error("Probe response exceeded the size limit"));
            return;
          }
          stdout += chunk.toString("utf8");
        });
        stream.stderr.on("data", (chunk: Buffer) => {
          if (stderr.length < 1_000) stderr += chunk.toString("utf8");
        });
        stream.once("close", (code: number | null) => finish(null, {
          stdout,
          stderr: stderr.trim(),
          exitCode: code,
        }));
      });
    });

    try {
      client.connect(getSshConnectionConfig(server, key, secret));
    } catch (error) {
      finish(error instanceof Error ? error : new Error("Unable to start SSH connection"));
    }
  });
}

export async function testRegionalProbeConnection(
  server: SshServerAddress,
  key: SshKeyCredentials,
) {
  const result = await runRemoteCommand(
    server,
    key,
    `python3 -c "import sys; print('DMonitoringProbeReady:'+str(sys.version_info[0]))"`,
    REGIONAL_PROBE_HEALTH_TIMEOUT_MS,
  );
  if (result.exitCode !== 0 || !result.stdout.trim().startsWith("DMonitoringProbeReady:3")) {
    throw new Error(result.stderr || "SSH connected, but Python 3 probe execution failed");
  }
}

export async function checkFromRegionalServer(
  server: RegionalProbeServer,
  key: SshKeyCredentials,
  target: string,
): Promise<RegionalProbeOutcome> {
  const encodedTarget = Buffer.from(target, "utf8").toString("base64");
  const command = `python3 -c "exec(__import__('base64').b64decode('${encodedRemoteProbeScript}'))" '${encodedTarget}'`;
  try {
    const result = await runRemoteCommand(server, key, command);
    if (result.exitCode !== 0) {
      return errorOutcome(result.stderr || "Remote probe could not complete the check");
    }
    return parseProbeResponse(result.stdout.trim());
  } catch (error) {
    return errorOutcome(error instanceof Error ? error.message : "Unable to run regional probe");
  }
}
