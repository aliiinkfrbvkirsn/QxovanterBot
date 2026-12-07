const TELEGRAM_API = "https://api.telegram.org";

async function telegram(env, method, payload) {
  const response = await fetch(`${TELEGRAM_API}/bot${env.BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload)
  });
  const data = await response.json();
  if (!data.ok) throw new Error(data.description || "Telegram API error");
  return data.result;
}

async function sendText(env, chatId, text) {
  return telegram(env, "sendMessage", { chat_id: chatId, text });
}

async function isAdmin(env, chatId, userId) {
  const member = await telegram(env, "getChatMember", {
    chat_id: chatId,
    user_id: userId
  });
  return member.status === "administrator" || member.status === "creator";
}

async function handleUpdate(update, env, ctx) {
  const message = update.message;
  if (!message?.text || !message.chat || !message.from) return;

  const chatId = message.chat.id;
  const text = message.text.trim();
  const command = text.split(/\s+/)[0].split("@")[0].toLowerCase();

  if (command === "/start") {
    await sendText(env, chatId,
      "Привет! Я бот для небольших тестов в вашей группе.\n" +
      "Команды:\n/prank — до 5 тестовых сообщений с интервалом 3 секунды.\n" +
      "Запуск доступен только администраторам групп."
    );
    return;
  }

  if (command === "/prank") {
    if (message.chat.type !== "group" && message.chat.type !== "supergroup") {
      await sendText(env, chatId, "Используй эту команду только в своей тестовой группе.");
      return;
    }

    let admin = false;
    try {
      admin = await isAdmin(env, chatId, message.from.id);
    } catch {
      await sendText(env, chatId, "Не удалось проверить права. Убедись, что бот добавлен в группу.");
      return;
    }

    if (!admin) {
      await sendText(env, chatId, "Запуск доступен только администраторам группы.");
      return;
    }

    await sendText(env, chatId, "Тест запущен: максимум 5 сообщений с интервалом 3 секунды.");
    ctx.waitUntil((async () => {
      for (let i = 0; i < 5; i++) {
        await sendText(env, chatId, "Тестовое сообщение");
        if (i < 4) await new Promise(resolve => setTimeout(resolve, 3000));
      }
    })());
  }
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);

    if (request.method === "GET" && url.pathname === "/setup") {
      if (!env.SETUP_KEY || url.searchParams.get("key") !== env.SETUP_KEY) {
        return new Response("Forbidden", { status: 403 });
      }
      const webhookUrl = `${url.origin}/telegram`;
      const result = await telegram(env, "setWebhook", {
        url: webhookUrl,
        secret_token: env.WEBHOOK_SECRET
      });
      return Response.json({ ok: true, webhook: webhookUrl, telegram: result });
    }

    if (url.pathname !== "/telegram" || request.method !== "POST") {
      return new Response("QxovanterBot is running", { status: 200 });
    }

    if (env.WEBHOOK_SECRET &&
        request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.WEBHOOK_SECRET) {
      return new Response("Unauthorized", { status: 401 });
    }

    let update;
    try {
      update = await request.json();
    } catch {
      return new Response("Bad Request", { status: 400 });
    }

    ctx.waitUntil(handleUpdate(update, env, ctx).catch(err => {
      console.error("Update handling failed:", err);
    }));
    return new Response("OK");
  }
};
