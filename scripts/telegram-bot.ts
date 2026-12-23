import 'dotenv/config';
import { telegramService } from '../src/server/services/telegram.service';

async function main() {
  const bot = telegramService.getBot();
  if (!bot) {
    console.error('[TelegramBot] TELEGRAM_BOT_TOKEN is missing or placeholder. Exiting.');
    process.exit(1);
  }

  try {
    const me = await bot.api.getMe();
    console.log(`[TelegramBot] Authenticated as @${me.username} (${me.first_name})`);

    // Ensure webhook is cleared so local long-polling works cleanly
    await bot.api.deleteWebhook({ drop_pending_updates: false });
    console.log('[TelegramBot] Starting long-polling mode...');

    const stop = () => {
      console.log('[TelegramBot] Stopping...');
      bot.stop();
      process.exit(0);
    };
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);

    await bot.start({
      onStart: (botInfo) => {
        console.log(`[TelegramBot] Polling active for @${botInfo.username}`);
      },
    });
  } catch (err) {
    console.error('[TelegramBot] Failed to start polling:', err);
    process.exit(1);
  }
}

main();
