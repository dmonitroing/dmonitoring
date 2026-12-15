"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { recordAuditEvent } from "@/lib/audit-log";
import { parseSubscriptionPlan, PLAN_DETAILS } from "@/lib/plans";
import { prisma } from "@/lib/prisma";

export async function completeDemoCheckout(formData: FormData) {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  const plan = parseSubscriptionPlan(formData.get("plan"));
  if (!plan || plan === "FREE") {
    redirect("/pricing?error=Choose+a+paid+plan");
  }

  await prisma.user.update({
    where: { id: session.id },
    data: { plan },
  });
  await recordAuditEvent(session, {
    action: "DEMO_PAYMENT_COMPLETED",
    entityType: "SUBSCRIPTION_PLAN",
    entityId: plan,
    details: {
      plan,
      amount: PLAN_DETAILS[plan].price,
      currency: "USD",
    },
  });

  revalidatePath("/dashboard");
  revalidatePath("/pricing");
  redirect(`/dashboard?notice=${encodeURIComponent(`Plan changed to ${PLAN_DETAILS[plan].label}`)}`);
}
