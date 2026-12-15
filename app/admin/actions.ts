"use server";

import { Role } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { parseSubscriptionPlan } from "@/lib/plans";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { z } from "zod";

async function requireAdmin() {
  const session = await getSession();
  if (!session || session.role !== "ADMIN") throw new Error("Forbidden");
}

const publicMonitorSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2).max(80),
  target: z.string().trim().url().max(2048),
  iconUrl: z.string().trim().max(2048).optional(),
  active: z.boolean(),
  sortOrder: z.coerce.number().int().min(0).max(999),
  checkIntervalSeconds: z.coerce.number().int().min(10).max(3600),
});

export async function savePublicMonitor(formData: FormData) {
  await requireAdmin();
  const parsed = publicMonitorSchema.safeParse({
    id: String(formData.get("id") ?? "") || undefined,
    name: formData.get("name"),
    target: formData.get("target"),
    iconUrl: formData.get("iconUrl"),
    active: formData.get("active") === "on",
    sortOrder: formData.get("sortOrder") ?? 0,
    checkIntervalSeconds: formData.get("checkIntervalSeconds") ?? 60,
  });
  if (!parsed.success) redirect("/admin?error=Check+public+monitor+details");

  const url = new URL(parsed.data.target);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    redirect("/admin?error=Only+HTTP+and+HTTPS+URLs+are+supported");
  }

  const data = {
    name: parsed.data.name,
    target: url.toString(),
    iconUrl: parsed.data.iconUrl?.trim()
      ? parsed.data.iconUrl.trim()
      : `https://www.google.com/s2/favicons?domain=${encodeURIComponent(url.hostname)}&sz=64`,
    active: parsed.data.active,
    sortOrder: parsed.data.sortOrder,
    checkIntervalSeconds: parsed.data.checkIntervalSeconds,
  };
  if (parsed.data.id) {
    await prisma.publicMonitor.update({ where: { id: parsed.data.id }, data });
  } else {
    await prisma.publicMonitor.create({ data });
  }
  revalidatePath("/admin");
  revalidatePath("/");
  redirect("/admin?notice=Public+monitor+saved");
}

export async function deletePublicMonitor(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) redirect("/admin?error=Public+monitor+not+found");
  await prisma.publicMonitor.delete({ where: { id } });
  revalidatePath("/admin");
  revalidatePath("/");
  redirect("/admin?notice=Public+monitor+removed");
}

export async function setUserRole(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const role = formData.get("role") === "ADMIN" ? Role.ADMIN : Role.USER;
  await prisma.user.update({ where: { id }, data: { role } });
  revalidatePath("/admin");
}

export async function setUserPlan(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const plan = parseSubscriptionPlan(formData.get("plan"));
  if (!id || !plan) throw new Error("Choose a valid subscription plan");

  await prisma.user.update({ where: { id }, data: { plan } });
  revalidatePath("/admin");
  revalidatePath("/dashboard");
}

export async function toggleUserBlocked(formData: FormData) {
  await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) return;
  await prisma.user.update({ where: { id }, data: { blocked: !user.blocked } });
  revalidatePath("/admin");
}

const adminUserSchema = z.object({
  id: z.string().min(1),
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
  role: z.enum(["USER", "ADMIN"]),
  plan: z.enum(["FREE", "PRO", "BUSINESS"]),
  blocked: z.boolean(),
  password: z.string().max(128).optional(),
});

export async function updateAdminUser(formData: FormData) {
  await requireAdmin();
  const parsed = adminUserSchema.safeParse({
    id: String(formData.get("id") ?? ""),
    name: formData.get("name"),
    email: formData.get("email"),
    notificationEmail: formData.get("notificationEmail"),
    emailNotifications: formData.get("emailNotifications") === "on",
    role: formData.get("role"),
    plan: formData.get("plan"),
    blocked: formData.get("blocked") === "on",
    password: String(formData.get("password") ?? ""),
  });
  if (!parsed.success) redirect(`/admin/users/${encodeURIComponent(String(formData.get("id") ?? ""))}?error=Check+the+user+details`);
  if (parsed.data.password && parsed.data.password.length < 8) {
    redirect(`/admin/users/${parsed.data.id}?error=Password+must+contain+at+least+8+characters`);
  }

  const email = parsed.data.email.toLowerCase();
  const existing = await prisma.user.findFirst({
    where: { email, id: { not: parsed.data.id } },
    select: { id: true },
  });
  if (existing) redirect(`/admin/users/${parsed.data.id}?error=An+account+with+this+email+already+exists`);

  await prisma.user.update({
    where: { id: parsed.data.id },
    data: {
      name: parsed.data.name,
      email,
      notificationEmail: parsed.data.notificationEmail?.toLowerCase() ?? null,
      emailNotifications: parsed.data.emailNotifications,
      role: parsed.data.role,
      plan: parsed.data.plan,
      blocked: parsed.data.blocked,
      ...(parsed.data.password
        ? { password: await bcrypt.hash(parsed.data.password, 12) }
        : {}),
    },
  });
  revalidatePath("/admin");
  revalidatePath(`/admin/users/${parsed.data.id}`);
  revalidatePath("/dashboard");
  redirect(`/admin/users/${parsed.data.id}?notice=User+updated`);
}
