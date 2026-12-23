import { NextRequest, NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';
import { telegramService } from '@/server/services/telegram.service';
import { prisma } from '@/lib/prisma';

async function getBotMetadata() {
  const bot = telegramService.getBot();
  if (!bot) {
    return {
      botConfigured: false,
      botUsername: null as string | null,
      botName: null as string | null,
      botError: 'TELEGRAM_BOT_TOKEN is not configured in .env',
    };
  }
  try {
    const me = await bot.api.getMe();
    return {
      botConfigured: true,
      botUsername: me.username || null,
      botName: me.first_name || 'Owners Diary Bot',
      botError: null as string | null,
    };
  } catch (err: unknown) {
    return {
      botConfigured: false,
      botUsername: null as string | null,
      botName: null as string | null,
      botError: err instanceof Error ? err.message : 'Failed to reach Telegram API',
    };
  }
}

export async function GET() {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  const [dbUser, botMeta] = await Promise.all([
    prisma.user.findUnique({
      where: { id: user.id },
      select: { telegramChatId: true },
    }),
    getBotMetadata(),
  ]);

  return NextResponse.json({
    connected: Boolean(dbUser?.telegramChatId),
    chatId: dbUser?.telegramChatId ?? null,
    ...botMeta,
  });
}

export async function POST(req: NextRequest) {
  const session = await getServerSession(authOptions);
  const user = session?.user as unknown as { id?: string; accessStatus?: string };

  if (!user?.id || user.accessStatus !== 'APPROVED') {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
  }

  try {
    const body = await req.json().catch(() => ({}));

    if (body.action === 'disconnect') {
      await telegramService.disconnectTelegram(user.id);
      return NextResponse.json({ success: true, message: 'Disconnected' });
    }

    const [code, botMeta] = await Promise.all([
      telegramService.generateLinkingCode(user.id),
      getBotMetadata(),
    ]);

    const deepLink = botMeta.botUsername
      ? `https://t.me/${botMeta.botUsername}?start=${code}`
      : null;

    return NextResponse.json({
      success: true,
      code,
      expiresInMinutes: 10,
      deepLink,
      ...botMeta,
    });
  } catch (error: unknown) {
    const msg = error instanceof Error ? error.message : 'Failed to generate code';
    console.error('[API Telegram Connect Error]:', error);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
