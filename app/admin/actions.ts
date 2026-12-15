"use server";

import { Role } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { parseSubscriptionPlan } from "@/lib/plans";
import { prisma } from "@/lib/prisma";

async function requireAdmin() {
  const session = await getSession();
  if (!session || session.role !== "ADMIN") throw new Error("Forbidden");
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
