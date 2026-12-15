import { SubscriptionPlan } from "@prisma/client";

export const PLAN_DETAILS = {
  [SubscriptionPlan.FREE]: {
    label: "Free",
    monitorLimit: 10,
    price: 0,
    description: "For personal projects and essential uptime checks.",
    features: ["10 monitors", "Checks every minute", "Email alerts", "30-day history"],
  },
  [SubscriptionPlan.PRO]: {
    label: "Pro",
    monitorLimit: 50,
    price: 12,
    description: "For growing teams that need broader coverage.",
    features: ["50 monitors", "Checks every minute", "Email & Telegram alerts", "Regional checks", "90-day history", "Priority support"],
  },
  [SubscriptionPlan.BUSINESS]: {
    label: "Business",
    monitorLimit: 200,
    price: 39,
    description: "For organizations monitoring critical infrastructure.",
    features: ["200 monitors", "Checks every minute", "All alert channels", "Regional checks", "1-year history", "Priority support", "Team-ready monitoring"],
  },
} satisfies Record<
  SubscriptionPlan,
  {
    label: string;
    monitorLimit: number;
    price: number;
    description: string;
    features: string[];
  }
>;

export function parseSubscriptionPlan(value: FormDataEntryValue | null) {
  return Object.values(SubscriptionPlan).find((plan) => plan === value) ?? null;
}
