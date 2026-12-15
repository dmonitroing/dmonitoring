import { redirect } from "next/navigation";
import { getSession } from "@/lib/auth";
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

  redirect(link);
}
