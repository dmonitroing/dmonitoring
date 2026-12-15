"use server";

import { MonitorStatus, type Monitor } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { recordAuditEvent } from "@/lib/audit-log";
import { checkMonitor, parseMonitorInput, type ParsedMonitorInput } from "@/lib/monitoring";
import { PLAN_DETAILS } from "@/lib/plans";
import { prisma } from "@/lib/prisma";

export async function createMonitor(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  let createdMonitor: Monitor;
  try {
    const monitor = await parseMonitorInput({
      name: formData.get("name"),
      target: formData.get("target"),
      port: formData.get("port") || undefined,
      notifyEmail: formData.get("notifyEmail") === "on",
      telegramChatId: formData.get("telegramChatId") || undefined,
      checkType: formData.get("checkType") || undefined,
      customExpectedOutput: formData.get("customExpectedOutput") || undefined,
      tags: formData.get("tags") || undefined,
    });
    createdMonitor = await prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${session.id} FOR UPDATE`;
      const user = await transaction.user.findUniqueOrThrow({
        where: { id: session.id },
        select: { plan: true },
      });
      const monitorLimit = PLAN_DETAILS[user.plan].monitorLimit;
      const submittedInterval = Number(formData.get("checkIntervalSeconds") ?? 900);
      const checkIntervalSeconds = user.plan === "FREE"
        ? 900
        : Number.isFinite(submittedInterval)
          ? Math.min(86400, Math.max(10, submittedInterval))
          : 900;
      const count = await transaction.monitor.count({ where: { userId: session.id } });
      if (count >= monitorLimit) {
        throw new Error(`${PLAN_DETAILS[user.plan].label} plan allows up to ${monitorLimit} monitors`);
      }
      return transaction.monitor.create({
        data: { ...monitor, userId: session.id, checkIntervalSeconds },
      });
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to add monitor";
    redirect(`/dashboard?error=${encodeURIComponent(message)}`);
  }

  await recordAuditEvent(session, {
    action: "MONITOR_CREATED",
    entityType: "MONITOR",
    entityId: createdMonitor.id,
    details: { name: createdMonitor.name, type: createdMonitor.type, tags: createdMonitor.tags },
  });
  const checkResult = await checkMonitor(createdMonitor);
  await recordAuditEvent(session, {
    action: "MONITOR_CHECK_REQUESTED",
    entityType: "MONITOR",
    entityId: createdMonitor.id,
    details: {
      trigger: "created",
      status: checkResult.status,
      responseTimeMs: checkResult.responseTimeMs,
      statusCode: checkResult.statusCode,
      error: checkResult.lastError,
    },
  });
  revalidatePath("/dashboard");
  redirect("/dashboard?notice=Monitor+added+and+checked");
}

export async function updateMonitor(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const id = String(formData.get("id") ?? "");
  const current = await prisma.monitor.findFirst({
    where: { id, userId: session.id },
    select: {
      name: true,
      target: true,
      type: true,
      port: true,
      notifyEmail: true,
      telegramChatId: true,
      customExpectedOutput: true,
      tags: true,
      checkIntervalSeconds: true,
    },
  });
  if (!current) redirect("/dashboard?error=Monitor+not+found");

  let monitor: ParsedMonitorInput;
  try {
    monitor = await parseMonitorInput({
      name: formData.get("name"),
      target: formData.get("target"),
      port: formData.get("port") || undefined,
      notifyEmail: formData.get("notifyEmail") === "on",
      telegramChatId: formData.get("telegramChatId") || undefined,
      checkType: formData.get("checkType") || undefined,
      customExpectedOutput: formData.get("customExpectedOutput") || undefined,
      tags: formData.get("tags") || undefined,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to update monitor";
    redirect(`/dashboard/monitors/${encodeURIComponent(id)}?error=${encodeURIComponent(message)}`);
  }

  const targetChanged =
    current.target !== monitor.target ||
    current.type !== monitor.type ||
    current.port !== monitor.port ||
    current.customExpectedOutput !== monitor.customExpectedOutput;
  const user = await prisma.user.findUniqueOrThrow({
    where: { id: session.id },
    select: { plan: true },
  });
  const submittedInterval = Number(formData.get("checkIntervalSeconds") ?? 900);
  const checkIntervalSeconds = user.plan === "FREE"
    ? 900
    : Number.isFinite(submittedInterval)
      ? Math.min(86400, Math.max(10, submittedInterval))
      : 900;
  const result = await prisma.monitor.updateMany({
    where: { id, userId: session.id },
    data: {
      ...monitor,
      checkIntervalSeconds,
      ...(targetChanged
        ? {
            status: MonitorStatus.UNKNOWN,
            lastCheckedAt: null,
            responseTimeMs: null,
            statusCode: null,
            lastError: null,
          }
        : {}),
    },
  });
  if (result.count === 0) redirect("/dashboard?error=Monitor+not+found");
  const updatedMonitor = await prisma.monitor.findFirst({
    where: { id, userId: session.id },
  });
  if (!updatedMonitor) redirect("/dashboard?error=Monitor+not+found");
  const changedFields = [
    ...(current.name !== monitor.name ? ["name"] : []),
    ...(current.target !== monitor.target ? ["target"] : []),
    ...(current.type !== monitor.type ? ["type"] : []),
    ...(current.port !== monitor.port ? ["port"] : []),
    ...(current.notifyEmail !== monitor.notifyEmail ? ["email_notifications"] : []),
    ...(current.telegramChatId !== monitor.telegramChatId ? ["telegram_notifications"] : []),
    ...(current.customExpectedOutput !== monitor.customExpectedOutput ? ["expected_output"] : []),
    ...(current.tags.join(",") !== monitor.tags.join(",") ? ["tags"] : []),
    ...(current.checkIntervalSeconds !== checkIntervalSeconds ? ["check_interval"] : []),
  ];
  await recordAuditEvent(session, {
    action: "MONITOR_UPDATED",
    entityType: "MONITOR",
    entityId: id,
    details: { changedFields, tags: monitor.tags },
  });
  const checkResult = await checkMonitor(updatedMonitor);
  await recordAuditEvent(session, {
    action: "MONITOR_CHECK_REQUESTED",
    entityType: "MONITOR",
    entityId: id,
    details: {
      trigger: "updated",
      status: checkResult.status,
      responseTimeMs: checkResult.responseTimeMs,
      statusCode: checkResult.statusCode,
      error: checkResult.lastError,
    },
  });

  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/monitors/${id}`);
  redirect(`/dashboard/monitors/${id}?notice=Monitor+updated+and+checked`);
}

export async function deleteMonitor(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const id = String(formData.get("id") ?? "");
  const result = await prisma.monitor.deleteMany({ where: { id, userId: session.id } });
  if (result.count > 0) {
    await recordAuditEvent(session, {
      action: "MONITOR_DELETED",
      entityType: "MONITOR",
      entityId: id,
      details: { count: result.count },
    });
  }
  revalidatePath("/dashboard");
  redirect("/dashboard?notice=Monitor+removed");
}

export async function checkMonitorNow(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const id = String(formData.get("id") ?? "");
  if (!id) redirect("/dashboard?error=Monitor+not+found");

  const monitor = await prisma.monitor.findFirst({
    where: { id, userId: session.id },
  });
  if (!monitor) redirect("/dashboard?error=Monitor+not+found");

  await checkMonitor(monitor);
  await recordAuditEvent(session, {
    action: "MONITOR_CHECK_REQUESTED",
    entityType: "MONITOR",
    entityId: monitor.id,
  });
  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/monitors/${id}`);
  redirect(`/dashboard/monitors/${id}?notice=Check+completed`);
}
