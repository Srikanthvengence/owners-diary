import { Bot, InlineKeyboard, webhookCallback } from 'grammy';
import { prisma } from '@/lib/prisma';
import { billingService, billBalancePaise } from './billing.service';
import { waterService } from './water.service';
import { vacancyService } from './vacancy.service';
import { expenseService } from './expense.service';
import { ActionSource, BillKind, PaymentMode, UnitStatus } from '@prisma/client';
import { formatPaise } from '@/lib/currency';
import { formatDateIST, formatMonthYear } from '@/lib/date';
import { auditService } from './audit.service';

export class TelegramService {
  private bot: Bot | null = null;

  constructor() {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (token && token !== 'your_telegram_bot_token_from_botfather') {
      try {
        this.bot = new Bot(token);
        this.setupBotHandlers();
      } catch (err) {
        console.error('[TelegramService] Failed to initialize grammY bot:', err);
      }
    }
  }

  getBot() {
    return this.bot;
  }

  /**
   * Generates a 6-digit one-time linking code for an owner (expires in 10 minutes).
   */
  async generateLinkingCode(userId: string): Promise<string> {
    const code = Math.floor(100000 + Math.random() * 900000).toString();
    const expiresAt = new Date(Date.now() + 10 * 60 * 1000);

    await prisma.telegramLinkCode.create({
      data: {
        userId,
        code,
        expiresAt,
      },
    });

    return code;
  }

  /**
   * Disconnects an owner's Telegram account.
   */
  async disconnectTelegram(userId: string) {
    const updated = await prisma.user.update({
      where: { id: userId },
      data: { telegramChatId: null },
    });

    await auditService.log({
      userId,
      source: ActionSource.WEB,
      action: 'DISCONNECT_TELEGRAM',
      entity: 'User',
      entityId: userId,
    });

    return updated;
  }

  private setupBotHandlers() {
    if (!this.bot) return;

    // Handle /start <code> command for linking
    this.bot.command('start', async (ctx) => {
      const chatId = ctx.chat.id.toString();
      const text = ctx.message?.text || '';
      const parts = text.split(' ');
      const code = parts[1]?.trim();

      if (!code) {
        // Check if already linked
        const existingUser = await prisma.user.findUnique({
          where: { telegramChatId: chatId },
        });

        if (existingUser) {
          const keyboard = new InlineKeyboard()
            .text('🏢 My Properties', 'menu_properties')
            .text('⚠️ Overdue Dues', 'menu_overdue')
            .row()
            .text('💰 Record Payment', 'action_payment')
            .text('💧 Water Reading', 'action_water')
            .row()
            .text('🔧 Add Expense', 'action_expense')
            .text('ℹ️ Dues Summary', 'menu_summary');

          await ctx.reply(
            `Welcome back, *${existingUser.name}*!\n\n*BLACK DOG'S — Owners Diary*\nSelect an action below:`,
            { parse_mode: 'Markdown', reply_markup: keyboard }
          );
        } else {
          await ctx.reply(
            'To connect your Owners Diary account, click "Connect Telegram" in your web dashboard and send:\n`/start <6-digit-code>`',
            { parse_mode: 'Markdown' }
          );
        }
        return;
      }

      // Validate 6-digit linking code
      const linkRecord = await prisma.telegramLinkCode.findUnique({
        where: { code },
        include: { user: true },
      });

      if (!linkRecord || linkRecord.usedAt || new Date() > linkRecord.expiresAt) {
        await ctx.reply('❌ Invalid or expired connection code. Please generate a new code from the web dashboard.');
        return;
      }

      // Link user
      await prisma.$transaction([
        prisma.user.update({
          where: { id: linkRecord.userId },
          data: { telegramChatId: chatId },
        }),
        prisma.telegramLinkCode.update({
          where: { id: linkRecord.id },
          data: { usedAt: new Date() },
        }),
      ]);

      await auditService.log({
        userId: linkRecord.userId,
        source: ActionSource.TELEGRAM,
        action: 'CONNECT_TELEGRAM',
        entity: 'User',
        entityId: linkRecord.userId,
        after: { chatId },
      });

      const keyboard = new InlineKeyboard()
        .text('🏢 View Properties', 'menu_properties')
        .text('⚠️ Overdue Dues', 'menu_overdue');

      await ctx.reply(
        `✅ *Account Successfully Connected!*\n\nWelcome, *${linkRecord.user.name}*.\nYou can now record payments, log water readings, and check dues directly through Telegram.`,
        { parse_mode: 'Markdown', reply_markup: keyboard }
      );
    });

    // Callback query handler for inline button menus
    this.bot.on('callback_query:data', async (ctx) => {
      const chatId = ctx.chat?.id.toString();
      if (!chatId) return;

      const user = await prisma.user.findUnique({
        where: { telegramChatId: chatId },
      });

      if (!user) {
        await ctx.answerCallbackQuery({ text: 'Account not linked' });
        return;
      }

      const data = ctx.callbackQuery.data;

      if (data === 'menu_properties') {
        const properties = await prisma.property.findMany({
          where: { ownerId: user.id, deletedAt: null },
          include: { units: true },
        });

        if (properties.length === 0) {
          await ctx.reply('No properties registered yet. Create properties in your web dashboard.');
          await ctx.answerCallbackQuery();
          return;
        }

        const keyboard = new InlineKeyboard();
        for (const p of properties) {
          keyboard.text(`${p.name} (${p.units.length} units)`, `prop_${p.id}`).row();
        }

        await ctx.reply('*Select a Property:*', { parse_mode: 'Markdown', reply_markup: keyboard });
        await ctx.answerCallbackQuery();
      } else if (data === 'menu_overdue') {
        const overdueBills = await prisma.bill.findMany({
          where: {
            unit: { ownerId: user.id },
            status: { in: ['UNPAID', 'PARTIAL'] },
          },
          include: {
            unit: true,
            tenancy: { include: { tenant: true } },
            receipts: true,
          },
        });

        if (overdueBills.length === 0) {
          await ctx.reply('🎉 No overdue dues currently. All accounts up to date!');
          await ctx.answerCallbackQuery();
          return;
        }

        let message = '⚠️ *Today Overdue Dues List:*\n\n';
        for (const b of overdueBills.slice(0, 10)) {
          const bal = billBalancePaise(b);
          if (bal > 0) {
            message += `• *${b.unit.unitId}* (${b.tenancy?.tenant.name || 'Tenant'})\n`;
            message += `  ${b.kind} Bill: *${formatPaise(bal)}* due on ${formatDateIST(b.dueDate)}\n\n`;
          }
        }

        await ctx.reply(message, { parse_mode: 'Markdown' });
        await ctx.answerCallbackQuery();
      } else {
        await ctx.answerCallbackQuery({ text: 'Action received' });
      }
    });
  }
}

export const telegramService = new TelegramService();
