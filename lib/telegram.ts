import { createHash, randomBytes } from "node:crypto";
import { prisma } from "./prisma";

type TelegramEnvelope<T> = {
  ok: boolean;
  result: T;
  description?: string;
};

function getBotToken() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error("TELEGRAM_BOT_TOKEN is not configured");
  return token;
}

export async function callTelegramApi<T>(
  method: string,
  payload: Record<string, unknown> = {},
  timeoutMs = 15_000,
): Promise<T> {
  const token = getBotToken();
  const response = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });

  let result: TelegramEnvelope<T>;
  try {
    result = await response.json() as TelegramEnvelope<T>;
  } catch {
    throw new Error(`Telegram API returned an unreadable response (HTTP ${response.status})`);
  }

  if (!response.ok || !result.ok) {
    throw new Error(result.description ?? `Telegram API returned HTTP ${response.status}`);
  }
  return result.result;
}

export async function getTelegramBotUsername() {
  const bot = await callTelegramApi<{ username?: string }>("getMe");
  if (!bot.username) throw new Error("Telegram bot does not have a username");
  return bot.username;
}

export async function createTelegramConnectionLink(userId: string) {
  const username = await getTelegramBotUsername();
  const token = randomBytes(24).toString("base64url");
  const tokenHash = createHash("sha256").update(token).digest("hex");

  await prisma.user.update({
    where: { id: userId },
    data: {
      telegramLinkTokenHash: tokenHash,
      telegramLinkExpiresAt: new Date(Date.now() + 10 * 60 * 1000),
    },
  });

  return `https://t.me/${username}?start=${token}`;
}

export async function sendTelegramMessage(chatId: string, text: string) {
  await callTelegramApi("sendMessage", {
    chat_id: chatId,
    text,
    disable_web_page_preview: true,
  });
}
