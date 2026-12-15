"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { recordAuditEvent } from "@/lib/audit-log";
import { prisma } from "@/lib/prisma";

const VOTE_SESSION_COOKIE = "dmonitoring_status_session";

export async function submitPublicStatusVote(formData: FormData) {
  const id = String(formData.get("id") ?? "");
  const works = formData.get("works") === "true";
  if (!id) redirect("/status");

  const session = await getSession();
  const cookieStore = await cookies();
  let sessionId = cookieStore.get(VOTE_SESSION_COOKIE)?.value;
  if (!sessionId) {
    sessionId = crypto.randomUUID();
    cookieStore.set(VOTE_SESSION_COOKIE, sessionId, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 24 * 365,
    });
  }

  const previous = await prisma.publicMonitorVote.findUnique({
    where: {
      publicMonitorId_sessionId: { publicMonitorId: id, sessionId },
    },
  });
  await prisma.publicMonitorVote.upsert({
    where: {
      publicMonitorId_sessionId: { publicMonitorId: id, sessionId },
    },
    update: {
      works,
      userId: session?.id ?? null,
    },
    create: {
      publicMonitorId: id,
      sessionId,
      userId: session?.id ?? null,
      works,
    },
  });
  if (!previous || previous.works !== works) {
    await prisma.publicMonitorVoteEvent.create({
      data: { publicMonitorId: id, works },
    });
  }
  if (session) {
    await recordAuditEvent(session, {
      action: "PUBLIC_STATUS_VOTE_SUBMITTED",
      entityType: "PUBLIC_MONITOR",
      entityId: id,
      details: { works },
    });
  }
  revalidatePath(`/status/${id}`);
  revalidatePath("/");
  redirect(`/status/${id}?notice=Vote+saved`);
}

export async function addPublicStatusComment(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const id = String(formData.get("id") ?? "");
  const body = String(formData.get("body") ?? "").trim();
  if (!id) redirect("/status");
  if (body.length < 2 || body.length > 1000) {
    redirect(`/status/${id}?error=Comment+must+contain+2+to+1000+characters`);
  }

  const comment = await prisma.publicMonitorComment.create({
    data: {
      publicMonitorId: id,
      userId: session.id,
      body,
    },
  });
  await recordAuditEvent(session, {
    action: "PUBLIC_STATUS_COMMENT_ADDED",
    entityType: "PUBLIC_MONITOR_COMMENT",
    entityId: comment.id,
    details: { publicMonitorId: id },
  });
  revalidatePath(`/status/${id}`);
  redirect(`/status/${id}?notice=Comment+added`);
}

export async function deletePublicStatusComment(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const id = String(formData.get("id") ?? "");
  const publicMonitorId = String(formData.get("publicMonitorId") ?? "");
  if (!id) redirect("/status");

  const comment = await prisma.publicMonitorComment.findUnique({
    where: { id },
    select: { userId: true, publicMonitorId: true },
  });
  if (!comment) redirect(publicMonitorId ? `/status/${publicMonitorId}` : "/");
  if (session.role !== "ADMIN" && comment.userId !== session.id) {
    redirect(`/status/${comment.publicMonitorId}?error=You+cannot+delete+this+comment`);
  }

  await prisma.publicMonitorComment.delete({ where: { id } });
  await recordAuditEvent(session, {
    action: "PUBLIC_STATUS_COMMENT_DELETED",
    entityType: "PUBLIC_MONITOR_COMMENT",
    entityId: id,
    details: { publicMonitorId: comment.publicMonitorId },
  });
  revalidatePath(`/status/${comment.publicMonitorId}`);
  redirect(`/status/${comment.publicMonitorId}?notice=Comment+deleted`);
}
