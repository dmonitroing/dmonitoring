"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { parseMonitorInput } from "@/lib/monitoring";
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
      const count = await transaction.monitor.count({ where: { userId: session.id } });
      if (count >= 10) throw new Error("Free accounts can monitor up to 10 targets");
      await transaction.monitor.create({ data: { ...monitor, userId: session.id } });
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to add monitor";
    redirect(`/dashboard?error=${encodeURIComponent(message)}`);
  }

  revalidatePath("/dashboard");
  redirect("/dashboard?notice=Monitor+added");
}

export async function deleteMonitor(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const id = String(formData.get("id") ?? "");
  await prisma.monitor.deleteMany({ where: { id, userId: session.id } });
  revalidatePath("/dashboard");
  redirect("/dashboard?notice=Monitor+removed");
}
