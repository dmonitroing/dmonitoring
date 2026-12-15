import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
import { recordAuditEvent } from "@/lib/audit-log";
import { createTelegramConnectionLink } from "@/lib/telegram";

export async function GET() {
  const session = await getSession();
  if (!session) redirect("/sign-in");

  let link: string;
  try {
    link = await createTelegramConnectionLink(session.id);
  } catch {
    redirect("/dashboard/profile?error=Telegram+bot+is+not+configured");
  }

  await recordAuditEvent(session, {
    action: "TELEGRAM_LINK_REQUESTED",
    entityType: "USER",
    entityId: session.id,
  });
  redirect(link);
}
