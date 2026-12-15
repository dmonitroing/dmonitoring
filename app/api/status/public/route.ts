import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const monitors = await prisma.publicMonitor.findMany({
    where: { active: true },
    take: 20,
  });
  const dueMonitors = monitors.filter((monitor) =>
    !monitor.lastCheckedAt ||
    monitor.lastCheckedAt.getTime() <= Date.now() - monitor.checkIntervalSeconds * 1000
  );

  await Promise.all(dueMonitors.map(async (monitor) => {
    const startedAt = Date.now();
    let status: "UP" | "DOWN" = "DOWN";
    let statusCode: number | null = null;
    let lastError: string | null = null;
    try {
      const response = await fetch(monitor.target, {
        redirect: "follow",
        signal: AbortSignal.timeout(10_000),
      });
      statusCode = response.status;
      status = response.status >= 200 && response.status < 400 ? "UP" : "DOWN";
      if (status === "DOWN") lastError = `Service returned HTTP ${response.status}`;
    } catch (error) {
      lastError = error instanceof Error ? error.message.slice(0, 500) : "Check failed";
    }
    const responseTimeMs = Date.now() - startedAt;
    const checkedAt = new Date();
    await prisma.$transaction([
      prisma.publicMonitor.update({
        where: { id: monitor.id },
        data: {
          status,
          statusCode,
          responseTimeMs,
          lastCheckedAt: checkedAt,
          lastError,
        },
      }),
      prisma.publicMonitorCheck.create({
        data: {
          publicMonitorId: monitor.id,
          status,
          statusCode,
          responseTimeMs,
          checkedAt,
        },
      }),
    ]);
  }));

  const publicMonitors = await prisma.publicMonitor.findMany({
    where: { active: true },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    include: {
      checks: {
        orderBy: { checkedAt: "desc" },
        take: 24,
      },
    },
  });

  return NextResponse.json(publicMonitors.map((monitor) => ({
    id: monitor.id,
    name: monitor.name,
    target: monitor.target,
    iconUrl: monitor.iconUrl,
    status: monitor.status,
    responseTimeMs: monitor.responseTimeMs,
    lastCheckedAt: monitor.lastCheckedAt,
    checks: monitor.checks.map((check) => ({
      id: check.id,
      status: check.status,
      responseTimeMs: check.responseTimeMs,
      checkedAt: check.checkedAt,
    })),
  })), {
    headers: { "Cache-Control": "no-store" },
  });
}
