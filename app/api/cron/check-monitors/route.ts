import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkMonitor } from "@/lib/monitoring";

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "Monitor scheduler is not configured" }, { status: 503 });
  }
  if (request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const staleBefore = new Date(Date.now() - 60_000);
  const monitors = await prisma.monitor.findMany({
    where: {
      OR: [{ lastCheckedAt: null }, { lastCheckedAt: { lt: staleBefore } }],
    },
    orderBy: [{ lastCheckedAt: "asc" }, { createdAt: "asc" }],
    take: 100,
  });

  let failed = 0;
  for (const monitor of monitors) {
    const updated = await checkMonitor(monitor);
    if (updated.status === "DOWN") failed += 1;
  }

  return NextResponse.json({ checked: monitors.length, down: failed });
}
