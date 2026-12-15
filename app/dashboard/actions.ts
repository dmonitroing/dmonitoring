"use server";

import { MonitorStatus } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { parseMonitorInput, type ParsedMonitorInput } from "@/lib/monitoring";
import { PLAN_DETAILS } from "@/lib/plans";
import { prisma } from "@/lib/prisma";

export async function createMonitor(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  try {
    const monitor = await parseMonitorInput({
      name: formData.get("name"),
      target: formData.get("target"),
      port: formData.get("port") || undefined,
      notifyEmail: formData.get("notifyEmail") === "on",
      telegramChatId: formData.get("telegramChatId") || undefined,
    });
    await prisma.$transaction(async (transaction) => {
      await transaction.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${session.id} FOR UPDATE`;
      const user = await transaction.user.findUniqueOrThrow({
        where: { id: session.id },
        select: { plan: true },
      });
      const monitorLimit = PLAN_DETAILS[user.plan].monitorLimit;
      const count = await transaction.monitor.count({ where: { userId: session.id } });
      if (count >= monitorLimit) {
        throw new Error(`${PLAN_DETAILS[user.plan].label} plan allows up to ${monitorLimit} monitors`);
      }
      await transaction.monitor.create({ data: { ...monitor, userId: session.id } });
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to add monitor";
    redirect(`/dashboard?error=${encodeURIComponent(message)}`);
  }

  revalidatePath("/dashboard");
  redirect("/dashboard?notice=Monitor+added");
}

export async function updateMonitor(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const id = String(formData.get("id") ?? "");
  const current = await prisma.monitor.findFirst({
    where: { id, userId: session.id },
    select: { target: true, type: true, port: true },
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
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to update monitor";
    redirect(`/dashboard/monitors/${encodeURIComponent(id)}?error=${encodeURIComponent(message)}`);
  }

  const targetChanged =
    current.target !== monitor.target ||
    current.type !== monitor.type ||
    current.port !== monitor.port;
  const result = await prisma.monitor.updateMany({
    where: { id, userId: session.id },
    data: {
      ...monitor,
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

  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/monitors/${id}`);
  redirect(`/dashboard/monitors/${id}?notice=Monitor+updated`);
}

export async function deleteMonitor(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const id = String(formData.get("id") ?? "");
  await prisma.monitor.deleteMany({ where: { id, userId: session.id } });
  revalidatePath("/dashboard");
  redirect("/dashboard?notice=Monitor+removed");
}
