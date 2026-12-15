"use server";

import { RegionalProbeHealthStatus, Role } from "@prisma/client";
import { revalidatePath } from "next/cache";
import { getSession } from "@/lib/auth";
import { recordAuditEvent } from "@/lib/audit-log";
import { parseSubscriptionPlan } from "@/lib/plans";
import { prisma } from "@/lib/prisma";
import bcrypt from "bcryptjs";
import { redirect } from "next/navigation";
import { z } from "zod";
import ssh2 from "ssh2";
import {
  encryptProbeSecret,
  MAX_REGIONAL_PROBES,
  testRegionalProbeConnection,
} from "@/lib/regional-probe";

async function requireAdmin() {
  const session = await getSession();
  if (!session || session.role !== "ADMIN") throw new Error("Forbidden");
  return session;
}

function isUniqueConstraintError(error: unknown) {
  return error !== null &&
    typeof error === "object" &&
    "code" in error &&
    error.code === "P2002";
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
  const actor = await requireAdmin();
  const parsed = publicMonitorSchema.safeParse({
    id: String(formData.get("id") ?? "") || undefined,
    name: formData.get("name"),
    target: formData.get("target"),
    iconUrl: formData.get("iconUrl"),
    active: formData.get("active") === "on",
    sortOrder: formData.get("sortOrder") ?? 0,
    checkIntervalSeconds: formData.get("checkIntervalSeconds") ?? 60,
  });
  if (!parsed.success) redirect("/admin/public-status?error=Check+public+monitor+details");

  const url = new URL(parsed.data.target);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    redirect("/admin/public-status?error=Only+HTTP+and+HTTPS+URLs+are+supported");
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
  const monitor = parsed.data.id
    ? await prisma.publicMonitor.update({ where: { id: parsed.data.id }, data, select: { id: true } })
    : await prisma.publicMonitor.create({ data, select: { id: true } });
  await recordAuditEvent(actor, {
    action: parsed.data.id ? "PUBLIC_MONITOR_UPDATED" : "PUBLIC_MONITOR_CREATED",
    entityType: "PUBLIC_MONITOR",
    entityId: monitor.id,
    details: { name: data.name },
  });
  revalidatePath("/admin/public-status");
  revalidatePath("/");
  redirect("/admin/public-status?notice=Public+monitor+saved");
}

export async function deletePublicMonitor(formData: FormData) {
  const actor = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) redirect("/admin/public-status?error=Public+monitor+not+found");
  const monitor = await prisma.publicMonitor.findUnique({
    where: { id },
    select: { id: true, name: true },
  });
  if (!monitor) redirect("/admin/public-status?error=Public+monitor+not+found");
  await prisma.publicMonitor.delete({ where: { id } });
  await recordAuditEvent(actor, {
    action: "PUBLIC_MONITOR_DELETED",
    entityType: "PUBLIC_MONITOR",
    entityId: id,
    details: { name: monitor.name },
  });
  revalidatePath("/admin/public-status");
  revalidatePath("/");
  redirect("/admin/public-status?notice=Public+monitor+removed");
}

const regionalProbeServerSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2).max(80),
  region: z.string().trim().min(2).max(80),
  host: z.string().trim().min(1).max(253).regex(/^[a-zA-Z0-9.:-]+$/),
  port: z.coerce.number().int().min(1).max(65535),
  sshKeyId: z.string().min(1),
  hostKeyFingerprint: z.string().trim().regex(/^SHA256:[A-Za-z0-9+/]{43}$/),
  active: z.boolean(),
});

export async function saveRegionalProbeServer(formData: FormData) {
  const actor = await requireAdmin();
  const parsed = regionalProbeServerSchema.safeParse({
    id: String(formData.get("id") ?? "") || undefined,
    name: formData.get("name"),
    region: formData.get("region"),
    host: formData.get("host"),
    port: formData.get("port") ?? 22,
    sshKeyId: formData.get("sshKeyId"),
    hostKeyFingerprint: formData.get("hostKeyFingerprint"),
    active: formData.get("active") === "on",
  });
  if (!parsed.success) redirect("/admin/regional-probes?error=Check+the+regional+probe+details");
  const sshKey = await prisma.adminSshKey.findUnique({
    where: { id: parsed.data.sshKeyId },
  });
  if (!sshKey) redirect("/admin/regional-probes?error=Choose+a+saved+administrator+SSH+key");
  if (parsed.data.id) {
    const existing = await prisma.regionalProbeServer.findUnique({
      where: { id: parsed.data.id },
      select: { id: true },
    });
    if (!existing) redirect("/admin/regional-probes?error=Regional+probe+not+found");
  }
  if (!parsed.data.id && await prisma.regionalProbeServer.count() >= MAX_REGIONAL_PROBES) {
    redirect(`/admin/regional-probes?error=Only+${MAX_REGIONAL_PROBES}+regional+probe+servers+are+supported`);
  }
  try {
    await testRegionalProbeConnection({
      host: parsed.data.host,
      port: parsed.data.port,
      hostKeyFingerprint: parsed.data.hostKeyFingerprint,
    }, sshKey);
  } catch (error) {
    const message = error instanceof Error ? error.message : "SSH probe test failed";
    redirect(`/admin/regional-probes?error=${encodeURIComponent(`Server test failed: ${message}`)}`);
  }

  const { id, ...serverData } = parsed.data;
  const data = {
    ...serverData,
    healthStatus: RegionalProbeHealthStatus.ONLINE,
    lastHealthCheckedAt: new Date(),
    lastHealthError: null,
  };
  const server = id
    ? await prisma.regionalProbeServer.update({ where: { id }, data, select: { id: true } })
    : await prisma.regionalProbeServer.create({ data, select: { id: true } });
  await recordAuditEvent(actor, {
    action: id ? "REGIONAL_PROBE_SERVER_UPDATED" : "REGIONAL_PROBE_SERVER_CREATED",
    entityType: "REGIONAL_PROBE_SERVER",
    entityId: server.id,
    details: { name: data.name, region: data.region },
  });
  revalidatePath("/admin/regional-probes");
  revalidatePath("/dashboard/regional-check");
  redirect("/admin/regional-probes?notice=Regional+probe+server+tested+and+saved");
}

export async function deleteRegionalProbeServer(formData: FormData) {
  const actor = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) redirect("/admin/regional-probes?error=Regional+probe+not+found");
  const existing = await prisma.regionalProbeServer.findUnique({
    where: { id },
    select: { id: true, name: true, region: true },
  });
  if (!existing) redirect("/admin/regional-probes?error=Regional+probe+not+found");
  await prisma.regionalProbeServer.delete({ where: { id } });
  await recordAuditEvent(actor, {
    action: "REGIONAL_PROBE_SERVER_DELETED",
    entityType: "REGIONAL_PROBE_SERVER",
    entityId: id,
    details: { name: existing.name, region: existing.region },
  });
  revalidatePath("/admin/regional-probes");
  revalidatePath("/dashboard/regional-check");
  redirect("/admin/regional-probes?notice=Regional+probe+server+removed");
}

export async function deleteAdminSshKey(formData: FormData) {
  const actor = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  if (!id) redirect("/dashboard/profile/ssh-keys?error=SSH+key+not+found");
  const existing = await prisma.adminSshKey.findUnique({
    where: { id },
    select: { id: true, name: true },
  });
  if (!existing) redirect("/dashboard/profile/ssh-keys?error=SSH+key+not+found");
  const assignedServer = await prisma.regionalProbeServer.findFirst({
    where: { sshKeyId: id },
    select: { id: true },
  });
  if (assignedServer) {
    redirect("/dashboard/profile/ssh-keys?error=Remove+or+reassign+probe+servers+before+deleting+this+key");
  }
  await prisma.adminSshKey.delete({ where: { id } });
  await recordAuditEvent(actor, {
    action: "ADMIN_SSH_KEY_DELETED",
    entityType: "ADMIN_SSH_KEY",
    entityId: id,
    details: { name: existing.name },
  });
  revalidatePath("/dashboard/profile/ssh-keys");
  revalidatePath("/admin/regional-probes");
  redirect("/dashboard/profile/ssh-keys?notice=SSH+key+removed");
}

const adminSshKeySchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2).max(80),
  username: z.string().trim().min(1).max(64).regex(/^[a-zA-Z_][a-zA-Z0-9_.-]*$/),
  privateKey: z.string().max(20_000).optional(),
  passphrase: z.string().max(512).optional(),
});

export async function saveAdminSshKey(formData: FormData) {
  const actor = await requireAdmin();
  const parsed = adminSshKeySchema.safeParse({
    id: String(formData.get("id") ?? "") || undefined,
    name: formData.get("name"),
    username: formData.get("username"),
    privateKey: String(formData.get("privateKey") ?? "") || undefined,
    passphrase: String(formData.get("passphrase") ?? "") || undefined,
  });
  if (!parsed.success) redirect("/dashboard/profile/ssh-keys?error=Check+the+SSH+key+details");

  const { id, privateKey, passphrase, ...keyData } = parsed.data;
  const existing = id
    ? await prisma.adminSshKey.findUnique({
        where: { id },
        select: { secretCiphertext: true, secretIv: true, secretTag: true },
      })
    : null;
  if (id && !existing) redirect("/dashboard/profile/ssh-keys?error=SSH+key+not+found");
  if (!privateKey && !existing) {
    redirect("/dashboard/profile/ssh-keys?error=Add+a+private+key+for+the+new+entry");
  }
  if (!privateKey && passphrase) {
    redirect("/dashboard/profile/ssh-keys?error=Enter+a+new+private+key+with+its+passphrase");
  }

  let secret;
  if (privateKey) {
    const parsedKey = ssh2.utils.parseKey(privateKey, passphrase);
    if (parsedKey instanceof Error || !parsedKey.isPrivateKey()) {
      redirect("/dashboard/profile/ssh-keys?error=The+SSH+private+key+or+passphrase+is+invalid");
    }
    try {
      secret = encryptProbeSecret({ privateKey, passphrase: passphrase ?? "" });
    } catch (error) {
      const message = error instanceof Error ? error.message : "Unable to encrypt SSH credentials";
      redirect(`/dashboard/profile/ssh-keys?error=${encodeURIComponent(message)}`);
    }
  } else if (existing) {
    secret = existing;
  } else {
    redirect("/dashboard/profile/ssh-keys?error=SSH+key+not+found");
  }

  try {
    if (id) {
      await prisma.$transaction([
        prisma.adminSshKey.update({ where: { id }, data: { ...keyData, ...secret } }),
        prisma.regionalProbeServer.updateMany({
          where: { sshKeyId: id },
          data: {
            healthStatus: RegionalProbeHealthStatus.UNKNOWN,
            lastHealthCheckedAt: null,
            lastHealthError: "SSH key changed; waiting for the next health check",
          },
        }),
      ]);
      await recordAuditEvent(actor, {
        action: "ADMIN_SSH_KEY_UPDATED",
        entityType: "ADMIN_SSH_KEY",
        entityId: id,
        details: { name: keyData.name, username: keyData.username },
      });
    } else {
      const key = await prisma.adminSshKey.create({
        data: { ...keyData, ...secret },
        select: { id: true },
      });
      await recordAuditEvent(actor, {
        action: "ADMIN_SSH_KEY_CREATED",
        entityType: "ADMIN_SSH_KEY",
        entityId: key.id,
        details: { name: keyData.name, username: keyData.username },
      });
    }
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      redirect("/dashboard/profile/ssh-keys?error=An+SSH+key+with+that+name+already+exists");
    }
    throw error;
  }
  revalidatePath("/dashboard/profile/ssh-keys");
  revalidatePath("/admin/regional-probes");
  revalidatePath("/dashboard/regional-check");
  redirect("/dashboard/profile/ssh-keys?notice=SSH+key+saved");
}

export async function setUserRole(formData: FormData) {
  const actor = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const role = formData.get("role") === "ADMIN" ? Role.ADMIN : Role.USER;
  await prisma.user.update({ where: { id }, data: { role } });
  await recordAuditEvent(actor, {
    action: "USER_ROLE_CHANGED",
    entityType: "USER",
    entityId: id,
    targetUserId: id,
    details: { role },
  });
  revalidatePath("/admin");
  revalidatePath(`/admin/users/${id}`);
  revalidatePath(`/admin/users/${id}/activity`);
}

export async function setUserPlan(formData: FormData) {
  const actor = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const plan = parseSubscriptionPlan(formData.get("plan"));
  if (!id || !plan) throw new Error("Choose a valid subscription plan");

  await prisma.user.update({ where: { id }, data: { plan } });
  await recordAuditEvent(actor, {
    action: "USER_PLAN_CHANGED",
    entityType: "USER",
    entityId: id,
    targetUserId: id,
    details: { plan },
  });
  revalidatePath("/admin");
  revalidatePath(`/admin/users/${id}`);
  revalidatePath(`/admin/users/${id}/activity`);
  revalidatePath("/dashboard");
}

export async function toggleUserBlocked(formData: FormData) {
  const actor = await requireAdmin();
  const id = String(formData.get("id") ?? "");
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) return;
  const updated = await prisma.user.update({
    where: { id },
    data: { blocked: !user.blocked },
    select: { blocked: true },
  });
  await recordAuditEvent(actor, {
    action: updated.blocked ? "USER_BLOCKED" : "USER_UNBLOCKED",
    entityType: "USER",
    entityId: id,
    targetUserId: id,
  });
  revalidatePath("/admin");
  revalidatePath(`/admin/users/${id}`);
  revalidatePath(`/admin/users/${id}/activity`);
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
  const actor = await requireAdmin();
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
  const previous = await prisma.user.findUniqueOrThrow({
    where: { id: parsed.data.id },
    select: {
      name: true,
      email: true,
      notificationEmail: true,
      emailNotifications: true,
      role: true,
      plan: true,
      blocked: true,
    },
  });
  const existing = await prisma.user.findFirst({
    where: { email, id: { not: parsed.data.id } },
    select: { id: true },
  });
  if (existing) redirect(`/admin/users/${parsed.data.id}?error=An+account+with+this+email+already+exists`);

  const updated = await prisma.user.update({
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
    select: {
      name: true,
      email: true,
      notificationEmail: true,
      emailNotifications: true,
      role: true,
      plan: true,
      blocked: true,
    },
  });
  const changedFields = [
    ...(previous.name !== updated.name ? ["name"] : []),
    ...(previous.email !== updated.email ? ["email"] : []),
    ...(previous.notificationEmail !== updated.notificationEmail ? ["notification_email"] : []),
    ...(previous.emailNotifications !== updated.emailNotifications ? ["email_notifications"] : []),
    ...(previous.role !== updated.role ? ["role"] : []),
    ...(previous.plan !== updated.plan ? ["plan"] : []),
    ...(previous.blocked !== updated.blocked ? ["blocked"] : []),
    ...(parsed.data.password ? ["password"] : []),
  ];
  await recordAuditEvent(actor, {
    action: "ADMIN_USER_UPDATED",
    entityType: "USER",
    entityId: parsed.data.id,
    targetUserId: parsed.data.id,
    details: { changedFields },
  });
  revalidatePath("/admin");
  revalidatePath(`/admin/users/${parsed.data.id}`);
  revalidatePath(`/admin/users/${parsed.data.id}/activity`);
  revalidatePath("/dashboard");
  redirect(`/admin/users/${parsed.data.id}?notice=User+updated`);
}
