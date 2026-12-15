import { createHash } from "node:crypto";
import { prisma } from "../lib/prisma";
import { callTelegramApi } from "../lib/telegram";

type TelegramMessage = {
  text?: string;
  chat: { id: number; type: string };
};

type TelegramUpdate = {
  update_id: number;
  message?: TelegramMessage;
};

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function reply(chatId: number, text: string) {
  await callTelegramApi("sendMessage", {
    chat_id: chatId,
    text,
    disable_web_page_preview: true,
  });
}

async function handleMessage(message: TelegramMessage) {
  if (message.chat.type !== "private" || !message.text) return;

  const chatId = String(message.chat.id);
  const [command, payload] = message.text.trim().split(/\s+/, 2);
  const normalizedCommand = command.split("@")[0].toLowerCase();

  if (normalizedCommand === "/start") {
    if (!payload) {
      await reply(
        message.chat.id,
        "Привет! Я бот уведомлений DMonitoring.\n\nЧтобы подключить уведомления, открой DMonitoring → Profile settings → Connect Telegram. Нажми ссылку подключения, которую покажет сайт.\n\nКоманды: /status — состояние мониторов, /stop — отключить уведомления.",
      );
      return;
    }

    const tokenHash = createHash("sha256").update(payload).digest("hex");
    const now = new Date();
    const user = await prisma.user.findFirst({
      where: {
        telegramLinkTokenHash: tokenHash,
        telegramLinkExpiresAt: { gt: now },
      },
    select: { id: true, name: true, email: true, role: true },
    });

    if (!user) {
      await reply(message.chat.id, "Ссылка подключения недействительна или истекла. Создай новую в профиле DMonitoring.");
      return;
    }

    try {
      const updated = await prisma.user.updateMany({
        where: {
          id: user.id,
          telegramLinkTokenHash: tokenHash,
          telegramLinkExpiresAt: { gt: now },
        },
        data: {
          telegramChatId: chatId,
          telegramLinkTokenHash: null,
          telegramLinkExpiresAt: null,
          telegramLinkedAt: now,
        },
      });

      if (updated.count !== 1) {
        await reply(message.chat.id, "Ссылка уже использована или истекла. Создай новую в профиле DMonitoring.");
        return;
      }

      await prisma.auditLog.create({
        data: {
          userId: user.id,
          actorEmail: user.email,
          actorRole: user.role,
          action: "TELEGRAM_LINKED",
          entityType: "USER",
          entityId: user.id,
          ipAddress: null,
        },
      });
      await reply(
        message.chat.id,
        `Готово, ${user.name}! Telegram подключён к DMonitoring. Теперь я буду присылать уведомления, когда твои мониторы переходят в DOWN или восстанавливаются.`,
      );
    } catch (error) {
      if (
        error &&
        typeof error === "object" &&
        "code" in error &&
        error.code === "P2002"
      ) {
        await reply(message.chat.id, "Этот Telegram-аккаунт уже подключён к другому пользователю DMonitoring.");
        return;
      }
      throw error;
    }
    return;
  }

  if (normalizedCommand === "/help") {
    const user = await prisma.user.findUnique({
      where: { telegramChatId: chatId },
      select: { id: true, email: true, role: true },
    });
    if (user) {
      await prisma.auditLog.create({
        data: {
          userId: user.id,
          actorEmail: user.email,
          actorRole: user.role,
          action: "TELEGRAM_HELP_REQUESTED",
          entityType: "TELEGRAM_BOT",
          ipAddress: null,
        },
      });
    }
    await reply(
      message.chat.id,
      "DMonitoring — уведомления о состоянии сайтов и серверов.\n\n/status — сводка DOWN/UP по твоим мониторам.\n/stop — отключить Telegram-уведомления.\n\nПодключение выполняется в Profile settings на сайте DMonitoring.",
    );
    return;
  }

  if (normalizedCommand === "/status") {
    const user = await prisma.user.findUnique({
      where: { telegramChatId: chatId },
      select: {
        id: true,
        email: true,
        role: true,
        name: true,
        monitors: { select: { name: true, status: true } },
      },
    });
    if (!user) {
      await reply(message.chat.id, "Этот чат ещё не подключён. Открой Profile settings в DMonitoring и нажми Connect Telegram.");
      return;
    }
    await prisma.auditLog.create({
      data: {
        userId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        action: "TELEGRAM_STATUS_REQUESTED",
        entityType: "TELEGRAM_BOT",
        ipAddress: null,
      },
    });
    const down = user.monitors.filter((monitor) => monitor.status === "DOWN");
    const up = user.monitors.filter((monitor) => monitor.status === "UP");
    const unknown = user.monitors.filter((monitor) => monitor.status === "UNKNOWN");
    const lines = [
      `DMonitoring — ${user.name}`,
      `Всего мониторов: ${user.monitors.length}`,
      `🟢 UP: ${up.length}`,
      `🔴 DOWN: ${down.length}`,
      `⚪ UNKNOWN: ${unknown.length}`,
      ...down.slice(0, 10).map((monitor) => `• ${monitor.name}`),
    ];
    await reply(message.chat.id, lines.join("\n"));
    return;
  }

  if (normalizedCommand === "/stop") {
    const user = await prisma.user.findUnique({
      where: { telegramChatId: chatId },
      select: { id: true, email: true, role: true },
    });
    const result = await prisma.user.updateMany({
      where: { telegramChatId: chatId },
      data: {
        telegramChatId: null,
        telegramLinkedAt: null,
        telegramLinkTokenHash: null,
        telegramLinkExpiresAt: null,
      },
    });
    if (user && result.count) {
      await prisma.auditLog.create({
        data: {
          userId: user.id,
          actorEmail: user.email,
          actorRole: user.role,
          action: "TELEGRAM_UNLINKED",
          entityType: "USER",
          entityId: user.id,
          ipAddress: null,
        },
      });
    }
    await reply(
      message.chat.id,
      result.count ? "Telegram-уведомления отключены. Подключить их снова можно в профиле DMonitoring." : "Этот чат не подключён к DMonitoring.",
    );
    return;
  }

  const user = await prisma.user.findUnique({
    where: { telegramChatId: chatId },
    select: { id: true, email: true, role: true },
  });
  if (user) {
    await prisma.auditLog.create({
      data: {
        userId: user.id,
        actorEmail: user.email,
        actorRole: user.role,
        action: "TELEGRAM_UNKNOWN_COMMAND",
        entityType: "TELEGRAM_BOT",
        ipAddress: null,
      },
    });
  }
  await reply(message.chat.id, "Неизвестная команда. Напиши /help.");
}

async function main() {
  if (!process.env.TELEGRAM_BOT_TOKEN) {
    throw new Error("TELEGRAM_BOT_TOKEN is not configured");
  }

  const bot = await callTelegramApi<{ username?: string }>("getMe");
  await callTelegramApi("deleteWebhook", { drop_pending_updates: false });
  await callTelegramApi("setMyCommands", {
    commands: [
      { command: "start", description: "Подключить DMonitoring" },
      { command: "status", description: "Сводка состояния мониторов" },
      { command: "help", description: "Помощь" },
      { command: "stop", description: "Отключить уведомления" },
    ],
  });

  console.log(`DMonitoring Telegram bot @${bot.username ?? "unknown"} is polling for updates`);
  let offset: number | undefined;

  while (true) {
    try {
      const updates = await callTelegramApi<TelegramUpdate[]>(
        "getUpdates",
        { ...(offset === undefined ? {} : { offset }), timeout: 25, allowed_updates: ["message"] },
        35_000,
      );

      for (const update of updates) {
        offset = update.update_id + 1;
        if (!update.message) continue;
        try {
          await handleMessage(update.message);
        } catch (error) {
          console.error("Telegram update handling failed:", error instanceof Error ? error.message : "Unknown error");
          try {
            await reply(update.message.chat.id, "Не удалось обработать команду. Попробуй ещё раз или обратись к администратору DMonitoring.");
          } catch {}
        }
      }
    } catch (error) {
      console.error("Telegram polling failed:", error instanceof Error ? error.message : "Unknown error");
      await wait(3_000);
    }
  }
}

main().catch((error) => {
  console.error("Telegram bot failed to start:", error instanceof Error ? error.message : "Unknown error");
  process.exitCode = 1;
});
