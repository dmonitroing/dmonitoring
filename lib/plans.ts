import { SubscriptionPlan } from "@prisma/client";

export const PLAN_DETAILS = {
  [SubscriptionPlan.FREE]: { label: "Free", monitorLimit: 10 },
  [SubscriptionPlan.PRO]: { label: "Pro", monitorLimit: 50 },
  [SubscriptionPlan.BUSINESS]: { label: "Business", monitorLimit: 200 },
} satisfies Record<SubscriptionPlan, { label: string; monitorLimit: number }>;

export function parseSubscriptionPlan(value: FormDataEntryValue | null) {
  return Object.values(SubscriptionPlan).find((plan) => plan === value) ?? null;
}
