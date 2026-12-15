import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkMonitor } from "@/lib/monitoring";
import { MonitorStatus, RegionalProbeHealthStatus } from "@prisma/client";
import { MAX_REGIONAL_PROBES, testRegionalProbeConnection } from "@/lib/regional-probe";

async function checkPublicMonitor(publicMonitor: {
  id: string;
  target: string;
}) {
  const startedAt = Date.now();
  let status: "UP" | "DOWN" | "UNKNOWN" = "DOWN";
  let statusCode: number | null = null;
  let lastError: string | null = null;

  try {
    const response = await fetch(publicMonitor.target, {
      method: "GET",
      redirect: "follow",
      signal: AbortSignal.timeout(10_000),
    });
    statusCode = response.status;
    status = response.status >= 200 && response.status < 400
      ? MonitorStatus.UP
      : MonitorStatus.DOWN;
    if (status === MonitorStatus.DOWN) lastError = `Service returned HTTP ${response.status}`;
  } catch (error) {
    lastError = error instanceof Error ? error.message.slice(0, 500) : "Check failed";
  }
  const responseTimeMs = Date.now() - startedAt;

  await prisma.$transaction([
    prisma.publicMonitor.update({
      where: { id: publicMonitor.id },
      data: { status, statusCode, responseTimeMs, lastCheckedAt: new Date(), lastError },
    }),
    prisma.publicMonitorCheck.create({
      data: { publicMonitorId: publicMonitor.id, status, statusCode, responseTimeMs },
    }),
  ]);
  return status;
}

async function checkRegionalProbeServer(server: {
  id: string;
  sshKeyId: string;
  host: string;
  port: number;
  hostKeyFingerprint: string;
  updatedAt: Date;
  sshKey: {
    id: string;
    username: string;
    secretCiphertext: string;
    secretIv: string;
    secretTag: string;
  };
}) {
  const checkedAt = new Date();
  let healthStatus: RegionalProbeHealthStatus = RegionalProbeHealthStatus.ONLINE;
  let lastHealthError: string | null = null;
  try {
    await testRegionalProbeConnection(server, server.sshKey);
  } catch (error) {
    healthStatus = RegionalProbeHealthStatus.OFFLINE;
    lastHealthError = (error instanceof Error ? error.message : "SSH probe failed").slice(0, 500);
  }
  await prisma.regionalProbeServer.updateMany({
    where: {
      id: server.id,
      active: true,
      sshKeyId: server.sshKeyId,
      updatedAt: server.updatedAt,
    },
    data: { healthStatus, lastHealthCheckedAt: checkedAt, lastHealthError },
  });
  return healthStatus;
}

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "Monitor scheduler is not configured" }, { status: 503 });
  }
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const regionalProbeServers = await prisma.regionalProbeServer.findMany({
    where: { active: true },
    orderBy: [{ lastHealthCheckedAt: "asc" }, { createdAt: "asc" }],
    take: MAX_REGIONAL_PROBES,
    include: { sshKey: true },
  });
  const regionalProbeStatuses = await Promise.all(
    regionalProbeServers.map(checkRegionalProbeServer),
  );
  const regionalProbeOffline = regionalProbeStatuses.filter(
    (status) => status === RegionalProbeHealthStatus.OFFLINE,
  ).length;

  const monitors = await prisma.monitor.findMany({
    orderBy: [{ lastCheckedAt: "asc" }, { createdAt: "asc" }],
    take: 100,
    include: { user: { select: { plan: true } } },
  });

  let failed = 0;
  const dueMonitors = monitors.filter((monitor) => {
    const interval = monitor.user.plan === "FREE"
      ? 900
      : monitor.checkIntervalSeconds;
    return !monitor.lastCheckedAt ||
      monitor.lastCheckedAt.getTime() <= Date.now() - interval * 1000;
  });
  for (const monitor of dueMonitors) {
    const updated = await checkMonitor(monitor);
    if (updated.status === "DOWN") failed += 1;
  }

  const publicMonitors = await prisma.publicMonitor.findMany({
    where: { active: true },
    take: 20,
  });
  let publicFailed = 0;
  const publicDue = publicMonitors.filter((publicMonitor) =>
    !publicMonitor.lastCheckedAt ||
    publicMonitor.lastCheckedAt.getTime() <= Date.now() - publicMonitor.checkIntervalSeconds * 1000
  );
  for (const publicMonitor of publicDue) {
    const status = await checkPublicMonitor(publicMonitor);
    if (status === MonitorStatus.DOWN) publicFailed += 1;
  }

  return NextResponse.json({
    checked: dueMonitors.length,
    down: failed,
    publicChecked: publicDue.length,
    publicDown: publicFailed,
    regionalProbeChecked: regionalProbeStatuses.length,
    regionalProbeOffline,
  });
}
