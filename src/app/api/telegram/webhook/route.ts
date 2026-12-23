import { NextRequest, NextResponse } from 'next/server';
import { telegramService } from '@/server/services/telegram.service';
import { webhookCallback } from 'grammy';

export async function POST(req: NextRequest) {
  const bot = telegramService.getBot();
  if (!bot) {
    return NextResponse.json({ message: 'Telegram bot not initialized' }, { status: 200 });
  }

  try {
    const handleUpdate = webhookCallback(bot, 'std/http');
    return await handleUpdate(req);
  } catch (err) {
    console.error('[Telegram Webhook Error]:', err);
    return NextResponse.json({ error: 'Webhook processing error' }, { status: 500 });
  }
}
