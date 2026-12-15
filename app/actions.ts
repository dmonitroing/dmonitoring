"use server";

import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { z } from "zod";
import { createSession, clearSession, getSession } from "@/lib/auth";
import { recordAuditEvent } from "@/lib/audit-log";
import { prisma } from "@/lib/prisma";

const registerSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(128),
});

export async function register(formData: FormData) {
  const parsed = registerSchema.safeParse({
    name: formData.get("name"),
    email: formData.get("email"),
    password: formData.get("password"),
  });

  if (!parsed.success) redirect("/sign-up?error=Invalid+form+data");

  const email = parsed.data.email.toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) redirect("/sign-up?error=An+account+with+this+email+already+exists");

  const user = await prisma.user.create({
    data: {
      name: parsed.data.name,
      email,
      password: await bcrypt.hash(parsed.data.password, 12),
    },
  });

  await recordAuditEvent(user, {
    action: "USER_REGISTERED",
    entityType: "USER",
    entityId: user.id,
  });
  await createSession({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  });
  redirect("/dashboard");
}

export async function signIn(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user || user.blocked || !(await bcrypt.compare(password, user.password))) {
    await recordAuditEvent({
      id: null,
      email: email.slice(0, 254) || "unknown",
      role: null,
    }, {
      action: "LOGIN_FAILED",
      entityType: user ? "USER" : undefined,
      entityId: user?.id,
      targetUserId: user?.id,
      details: { reason: user?.blocked ? "blocked_account" : user ? "invalid_credentials" : "unknown_account" },
    });
    redirect("/sign-in?error=Invalid+email+or+password");
  }

  await recordAuditEvent(user, {
    action: "LOGIN_SUCCEEDED",
    entityType: "USER",
    entityId: user.id,
  });
  await createSession({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  });
  redirect("/dashboard");
}

export async function signOut() {
  const session = await getSession();
  if (session) {
    await recordAuditEvent(session, {
      action: "LOGOUT",
      entityType: "USER",
      entityId: session.id,
    });
  }
  await clearSession();
  redirect("/");
}
