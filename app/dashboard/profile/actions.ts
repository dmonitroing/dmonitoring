"use server";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { createSession, getSession } from "@/lib/auth";
import { recordAuditEvent } from "@/lib/audit-log";
import { prisma } from "@/lib/prisma";
import { sendTelegramMessage } from "@/lib/telegram";

const profileSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(254),
  notificationEmail: z
    .string()
    .trim()
    .max(254)
    .transform((value) => value || null)
    .pipe(z.string().email().nullable())
    .optional(),
  emailNotifications: z.boolean(),
});

export async function updateProfile(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const parsed = profileSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    notificationEmail: formData.get("notificationEmail"),
    emailNotifications: formData.get("emailNotifications") === "on",
  });
  if (!parsed.success) redirect("/dashboard/profile?error=Check+the+profile+details");

  const email = parsed.data.email.toLowerCase();
  const previous = await prisma.user.findUniqueOrThrow({
    where: { id: session.id },
    select: {
      name: true,
      email: true,
      notificationEmail: true,
      emailNotifications: true,
    },
  });
  const existing = await prisma.user.findFirst({
    where: { email, id: { not: session.id } },
    select: { id: true },
  });
  if (existing) redirect("/dashboard/profile?error=An+account+with+this+email+already+exists");

  const notificationEmail = parsed.data.notificationEmail?.toLowerCase() ?? null;
  const user = await prisma.user.update({
    where: { id: session.id },
    data: {
      name: parsed.data.name,
      email,
      notificationEmail,
      emailNotifications: parsed.data.emailNotifications,
    },
  });

  const changedFields = [
    ...(previous.name !== user.name ? ["name"] : []),
    ...(previous.email !== user.email ? ["email"] : []),
    ...(previous.notificationEmail !== user.notificationEmail ? ["notification_email"] : []),
    ...(previous.emailNotifications !== user.emailNotifications ? ["email_notifications"] : []),
  ];
  await recordAuditEvent(session, {
    action: "PROFILE_UPDATED",
    entityType: "USER",
    entityId: session.id,
    details: { changedFields },
  });
  await createSession({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    sessionId: session.sessionId,
  });
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/profile");
  redirect("/dashboard/profile?notice=Profile+updated");
}

export async function updatePassword(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const currentPassword = String(formData.get("currentPassword") ?? "");
  const password = String(formData.get("password") ?? "");
  const confirmation = String(formData.get("confirmation") ?? "");
  if (password.length < 8 || password.length > 128) {
    redirect("/dashboard/profile?error=Password+must+contain+8+to+128+characters");
  }
  if (password !== confirmation) {
    redirect("/dashboard/profile?error=New+passwords+do+not+match");
  }

  const user = await prisma.user.findUniqueOrThrow({
    where: { id: session.id },
    select: { password: true },
  });
  if (!(await bcrypt.compare(currentPassword, user.password))) {
    redirect("/dashboard/profile?error=Current+password+is+incorrect");
  }

  await prisma.user.update({
    where: { id: session.id },
    data: { password: await bcrypt.hash(password, 12) },
  });
  await recordAuditEvent(session, {
    action: "PASSWORD_CHANGED",
    entityType: "USER",
    entityId: session.id,
  });
  redirect("/dashboard/profile?notice=Password+updated");
}

export async function sendTelegramTestMessage() {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const user = await prisma.user.findUnique({
    where: { id: session.id },
    select: { telegramChatId: true },
  });
  if (!user?.telegramChatId) {
    redirect("/dashboard/profile?error=Telegram+is+not+connected");
  }

  try {
    await sendTelegramMessage(
      user.telegramChatId,
      "✅ Тестовое сообщение DMonitoring\nУведомления в Telegram работают корректно.",
    );
  } catch (error) {
    await recordAuditEvent(session, {
      action: "TELEGRAM_TEST_FAILED",
      entityType: "USER",
      entityId: session.id,
    });
    const message = error instanceof Error ? error.message : "Unable to send Telegram test message";
    redirect(`/dashboard/profile?error=${encodeURIComponent(`Test message failed: ${message}`)}`);
  }

  await recordAuditEvent(session, {
    action: "TELEGRAM_TEST_SENT",
    entityType: "USER",
    entityId: session.id,
  });
  redirect("/dashboard/profile?notice=Test+message+sent+to+Telegram");
}
