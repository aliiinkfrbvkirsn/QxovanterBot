import asyncio
import os
from telegram import Update
from telegram.ext import Application, CommandHandler, ContextTypes

BOT_TOKEN = os.environ.get("BOT_TOKEN")
DEFAULT_WORD = "Привет"
MAX_MESSAGES = 5
active_tasks = {}

async def is_group_admin(update: Update, context: ContextTypes.DEFAULT_TYPE) -> bool:
    chat = update.effective_chat
    user = update.effective_user
    if not chat or chat.type not in ("group", "supergroup") or not user:
        return False
    member = await context.bot.get_chat_member(chat.id, user.id)
    return member.status in ("administrator", "creator")

async def start(update: Update, context: ContextTypes.DEFAULT_TYPE):
    await update.message.reply_text(
        "Привет! Я бот для небольших розыгрышей в тестовой группе.\n"
        "Команды:\n"
        "/word ТЕКСТ — выбрать слово\n"
        "/prank — отправить до 5 сообщений с интервалом\n"
        "/stop — остановить рассылку"
    )

async def set_word(update: Update, context: ContextTypes.DEFAULT_TYPE):
    global DEFAULT_WORD
    if not await is_group_admin(update, context):
        await update.message.reply_text("Эта команда доступна администраторам тестовой группы.")
        return
    word = " ".join(context.args).strip()
    if not word:
        await update.message.reply_text("Использование: /word Привет")
        return
    DEFAULT_WORD = word[:80]
    await update.message.reply_text(f"Слово для теста установлено: {DEFAULT_WORD}")

async def stop(update: Update, context: ContextTypes.DEFAULT_TYPE):
    chat_id = update.effective_chat.id
    task = active_tasks.get(chat_id)
    if task and not task.done():
        task.cancel()
        await update.message.reply_text("Розыгрыш остановлен.")
    else:
        await update.message.reply_text("Сейчас ничего не отправляется.")

async def prank(update: Update, context: ContextTypes.DEFAULT_TYPE):
    chat = update.effective_chat
    if not chat or chat.type not in ("group", "supergroup"):
        await update.message.reply_text("Запускай розыгрыш только в своей тестовой группе.")
        return
    if not await is_group_admin(update, context):
        await update.message.reply_text("Запуск доступен только администраторам тестовой группы.")
        return
    old = active_tasks.get(chat.id)
    if old and not old.done():
        await update.message.reply_text("Розыгрыш уже запущен. Для остановки используй /stop.")
        return

    async def run():
        try:
            for i in range(MAX_MESSAGES):
                await context.bot.send_message(chat_id=chat.id, text=DEFAULT_WORD)
                if i < MAX_MESSAGES - 1:
                    await asyncio.sleep(3)
        except asyncio.CancelledError:
            raise
        finally:
            active_tasks.pop(chat.id, None)

    active_tasks[chat.id] = asyncio.create_task(run())
    await update.message.reply_text(f"Тест запущен: до {MAX_MESSAGES} сообщений с интервалом 3 секунды.")

def main():
    if not BOT_TOKEN:
        raise RuntimeError("Добавь BOT_TOKEN в переменные окружения хостинга.")
    app = Application.builder().token(BOT_TOKEN).build()
    app.add_handler(CommandHandler("start", start))
    app.add_handler(CommandHandler("word", set_word))
    app.add_handler(CommandHandler("prank", prank))
    app.add_handler(CommandHandler("stop", stop))
    app.run_polling()

if __name__ == "__main__":
    main()
