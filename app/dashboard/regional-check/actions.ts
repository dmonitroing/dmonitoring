"use server";

import { RegionalAvailabilityRunStatus, RegionalProbeStatus } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession, getSessionFingerprint } from "@/lib/auth";
import { recordAuditEvent } from "@/lib/audit-log";
import {
  MAX_REGIONAL_PROBES,
  checkFromRegionalServer,
} from "@/lib/regional-probe";
import { prisma } from "@/lib/prisma";

function isUniqueConstraintError(error: unknown) {
  return error !== null &&
    typeof error === "object" &&
    "code" in error &&
    error.code === "P2002";
}

export async function runRegionalAvailabilityCheck(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const [sessionFingerprint, user] = await Promise.all([
    getSessionFingerprint(),
    prisma.user.findUniqueOrThrow({
      where: { id: session.id },
      select: { plan: true },
    }),
  ]);
  if (!sessionFingerprint) redirect("/sign-in");
  if (user.plan === "FREE") {
    redirect("/dashboard/regional-check?error=Regional+checks+require+a+paid+plan");
  }

  const monitorId = String(formData.get("monitorId") ?? "");
  const serverIds = formData.getAll("serverIds").map(String);
  const uniqueServerIds = [...new Set(serverIds)];
  if (
    !monitorId ||
    uniqueServerIds.length === 0 ||
    uniqueServerIds.length > MAX_REGIONAL_PROBES ||
    uniqueServerIds.length !== serverIds.length
  ) {
    redirect("/dashboard/regional-check?error=Choose+one+monitor+and+1%E2%80%938+probe+servers");
  }

  const [monitor, servers] = await Promise.all([
    prisma.monitor.findFirst({
      where: { id: monitorId, userId: session.id, type: "HTTP" },
      select: { id: true, target: true },
    }),
    prisma.regionalProbeServer.findMany({
      where: { id: { in: uniqueServerIds }, active: true, healthStatus: "ONLINE" },
      include: { sshKey: true },
    }),
  ]);
  if (!monitor) {
    redirect("/dashboard/regional-check?error=Choose+one+of+your+HTTP+monitors");
  }
  if (servers.length !== uniqueServerIds.length) {
    redirect("/dashboard/regional-check?error=One+or+more+probe+servers+are+unavailable");
  }

  let run;
  try {
    run = await prisma.regionalAvailabilityRun.create({
      data: {
        userId: session.id,
        monitorId: monitor.id,
        sessionFingerprint,
      },
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      redirect("/dashboard/regional-check?error=You+already+used+your+regional+check+this+session");
    }
    throw error;
  }

  await recordAuditEvent(session, {
    action: "REGIONAL_CHECK_STARTED",
    entityType: "REGIONAL_AVAILABILITY_RUN",
    entityId: run.id,
    details: {
      monitorId: monitor.id,
      selectedServerIds: uniqueServerIds,
    },
  });

  const results = await Promise.all(servers.map(async (server) => {
    const outcome = await checkFromRegionalServer(server, server.sshKey, monitor.target);
    return {
      runId: run.id,
      serverId: server.id,
      serverName: server.name,
      region: server.region,
      status: outcome.status,
      latencyMs: outcome.latencyMs,
      statusCode: outcome.statusCode,
      error: outcome.error,
    };
  }));
  await prisma.$transaction([
    prisma.regionalProbeResult.createMany({ data: results }),
    prisma.regionalAvailabilityRun.update({
      where: { id: run.id },
      data: { status: RegionalAvailabilityRunStatus.COMPLETED },
    }),
  ]);

  const availableCount = results.filter((result) => result.status === RegionalProbeStatus.UP).length;
  await recordAuditEvent(session, {
    action: "REGIONAL_CHECK_COMPLETED",
    entityType: "REGIONAL_AVAILABILITY_RUN",
    entityId: run.id,
    details: {
      resultCount: results.length,
      availableCount,
    },
  });
  revalidatePath("/dashboard/regional-check");
  redirect(`/dashboard/regional-check?notice=${availableCount}+of+${results.length}+regional+checks+responded+successfully`);
}
