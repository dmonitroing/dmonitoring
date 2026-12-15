import "server-only";

import type { Role } from "@prisma/client";
import type { Prisma } from "@prisma/client";
import { getRequestIp } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export type AuditActor = {
  id: string | null;
  email: string;
  role: Role | null;
};

type AuditEvent = {
  action: string;
  entityType?: string;
  entityId?: string | null;
  targetUserId?: string | null;
  details?: Prisma.InputJsonValue;
};

export async function recordAuditEvent(actor: AuditActor, event: AuditEvent) {
  const ipAddress = await getRequestIp();
  return prisma.auditLog.create({
    data: {
      userId: actor.id,
      actorEmail: actor.email,
      actorRole: actor.role,
      action: event.action,
      entityType: event.entityType,
      entityId: event.entityId,
      targetUserId: event.targetUserId,
      ipAddress,
      ...(event.details === undefined ? {} : { details: event.details }),
    },
  });
}
