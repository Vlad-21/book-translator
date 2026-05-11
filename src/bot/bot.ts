import 'dotenv/config';
import { Bot, InlineKeyboard, session } from 'grammy';
import type { BotContext, SessionData } from './middlewares/session.js';
import { initialSession } from './middlewares/session.js';
import { authMiddleware } from './middlewares/auth.js';
import { handleStart } from './handlers/start.js';
import { mainMenuKeyboard, replyMenuKeyboard, adminReplyKeyboard } from './keyboards/main.js';
import { isAdmin } from './middlewares/auth.js';
import { BTN } from '../constants/keyboards.js';
import { MSG } from '../constants/messages.js';

// Project handlers
import {
  handleMainMenu,
  handleMyProjects,
  handleNewProject,
  handleProjectMenu,
  handleProjectSettings,
  handleProjectEditField,
  handleProjectDeleteConfirm,
  handleProjectDeleteExecute,
  handleProjectTextStep,
  handleSkipStep,
} from './handlers/project.js';

// Chapter handlers
import {
  handleChapterList,
  handleChapterMenu,
  handleChapterAdd,
  handleChapterTranslate,
  handleChapterRegen,
  handleChapterRegenExecute,
  handleChapterDownload,
  handleChapterDelete,
  handleChapterRename,
  handleChapterTextStep,
  handleChapterFile,
  handleChapterConfirmTranslate,
  handleChapterConfirmReplace,
  handleChapterUploadEdited,
  handleChapterUploadEditedFile,
} from './handlers/chapter.js';

// Illustration handlers
import {
  handleIllustrationMenu,
  handleIllustrationCover,
  handleIllustrationVol,
  handleIllustrationChapter,
  handleIllustrationPhoto,
} from './handlers/illustrations.js';

// Export handlers
import {
  handleExportMenu,
  handleExportEpub,
  handleExportDocx,
} from './handlers/export.js';

// Support handlers
import {
  handleSupportStart,
  handleSupportExit,
  handleSupportMessage,
  handleAdminReply,
} from './handlers/support.js';

// Admin handlers
import {
  handleAdminAddCredits,
  handleAdminStatus,
  handleAdminBan,
  handleAdminUsersCount,
  handleAdminWaitDeleteId,
  handleAdminWaitBanId,
  handleAdminDeleteById,
  handleAdminBanById,
  handleAdminUsersList,
  handleAdminWaitFindId,
  handleAdminFindById,
  handleAdminStartMessageToUser,
  handleAdminSendMessageToUser,
  handleAdminWaitBroadcast,
  handleAdminBroadcast,
  handleAdminLogs,
  handleAdminGrantMenu,
  handleAdminGrantProduct,
  handleAdminPurchases,
  handleAdminTogglePurchases,
} from './handlers/admin.js';

// Price handlers
import {
  handlePriceMenu,
  handleProductSelect,
  handleAddonSelect,
  handleAddonTextStep,
  buildPriceMenuKeyboard,
} from './handlers/price.js';

import { loadSettings } from '../utils/settings.js';

// ─── Bot initialization ───────────────────────────────────────────────────────

const token = process.env.BOT_TOKEN;
if (!token) throw new Error('BOT_TOKEN is not set in environment');

const bot = new Bot<BotContext>(token);

// ─── Session middleware ───────────────────────────────────────────────────────

bot.use(
  session({
    initial: initialSession,
  }),
);

// ─── Auth middleware ──────────────────────────────────────────────────────────

bot.use(authMiddleware);

// ─── Commands ─────────────────────────────────────────────────────────────────

bot.command('start', handleStart);

// Admin commands (only in support group topics)
bot.command('add_credits', handleAdminAddCredits);
bot.command('status', handleAdminStatus);
bot.command('ban', handleAdminBan);

// ─── Callback query handlers ──────────────────────────────────────────────────

bot.callbackQuery('main_menu', handleMainMenu);
bot.callbackQuery('my_projects', (ctx) => handleMyProjects(ctx));
bot.callbackQuery(/^my_projects:page:(\d+)$/, (ctx) => handleMyProjects(ctx, parseInt(ctx.match[1]!)));
bot.callbackQuery('noop', (ctx) => ctx.answerCallbackQuery());
bot.callbackQuery(/^admin_users:(\d+)$/, async (ctx) => {
  await ctx.answerCallbackQuery();
  await handleAdminUsersList(ctx, parseInt(ctx.match[1]!));
});
bot.callbackQuery(/^admin_msg_user:(.+)$/, async (ctx) => {
  await handleAdminStartMessageToUser(ctx, ctx.match[1]!);
});
bot.callbackQuery(/^admin_grant:(.+)$/, async (ctx) => {
  await handleAdminGrantMenu(ctx, ctx.match[1]!);
});
bot.callbackQuery(/^admin_grant_product:([^:]+):(.+)$/, async (ctx) => {
  await handleAdminGrantProduct(ctx, ctx.match[1]!, ctx.match[2]!);
});
bot.callbackQuery('skip_step', handleSkipStep);
bot.callbackQuery('new_project', handleNewProject);
bot.callbackQuery('balance', async (ctx) => {
  await ctx.answerCallbackQuery();
  const { getUser } = await import('../db/queries.js');
  const userId = String(ctx.from?.id ?? '');
  const user = await getUser(userId);
  if (!user) return;
  const kb = new InlineKeyboard()
    .text(BTN.topUp, 'price_menu').row()
    .text(BTN.back, 'main_menu');
  await ctx.editMessageText(MSG.balanceInfo(user.credits, user.regens), {
    parse_mode: 'Markdown',
    reply_markup: kb,
  });
});

bot.callbackQuery('support', handleSupportStart);
bot.callbackQuery('support_exit', handleSupportExit);

// Price callbacks
bot.callbackQuery('price_menu', handlePriceMenu);
bot.callbackQuery(/^product:(.+)$/, async (ctx) => {
  await handleProductSelect(ctx, ctx.match[1]!);
});
bot.callbackQuery(/^addon:(credits|regens)$/, async (ctx) => {
  await handleAddonSelect(ctx, ctx.match[1]! as 'credits' | 'regens');
});
bot.callbackQuery('admin_purchases_on', (ctx) => handleAdminTogglePurchases(ctx, true));
bot.callbackQuery('admin_purchases_off', (ctx) => handleAdminTogglePurchases(ctx, false));

// Project callbacks
bot.callbackQuery(/^project:(.+)$/, async (ctx) => {
  const projectId = ctx.match[1]!;
  await handleProjectMenu(ctx, projectId);
});

bot.callbackQuery(/^project_settings:(.+)$/, async (ctx) => {
  const projectId = ctx.match[1]!;
  await handleProjectSettings(ctx, projectId);
});

bot.callbackQuery(/^project_edit_(title|author|genre|description|glossary|instructions):(.+)$/, async (ctx) => {
  const field = ctx.match[1]!;
  const projectId = ctx.match[2]!;
  await handleProjectEditField(ctx, field, projectId);
});

bot.callbackQuery(/^project_delete_confirm:(.+)$/, async (ctx) => {
  const projectId = ctx.match[1]!;
  await handleProjectDeleteConfirm(ctx, projectId);
});

bot.callbackQuery(/^project_delete_execute:(.+)$/, async (ctx) => {
  const projectId = ctx.match[1]!;
  await handleProjectDeleteExecute(ctx, projectId);
});

// Chapter callbacks
bot.callbackQuery(/^chapters:([^:]+):page:(\d+)$/, async (ctx) => {
  const projectId = ctx.match[1]!;
  const page = parseInt(ctx.match[2]!);
  await handleChapterList(ctx, projectId, page);
});

bot.callbackQuery(/^chapters:([^:]+)$/, async (ctx) => {
  const projectId = ctx.match[1]!;
  await handleChapterList(ctx, projectId);
});

bot.callbackQuery(/^chapter:([^:]+):([^:]+)$/, async (ctx) => {
  const projectId = ctx.match[1]!;
  const num = ctx.match[2]!;
  await handleChapterMenu(ctx, projectId, num);
});

bot.callbackQuery(/^chapter_add:(.+)$/, async (ctx) => {
  const projectId = ctx.match[1]!;
  await handleChapterAdd(ctx, projectId);
});

bot.callbackQuery(/^chapter_translate:([^:]+):([^:]+)$/, async (ctx) => {
  const projectId = ctx.match[1]!;
  const num = ctx.match[2]!;
  await handleChapterTranslate(ctx, projectId, num);
});

bot.callbackQuery(/^chapter_regen:([^:]+):([^:]+)$/, async (ctx) => {
  const projectId = ctx.match[1]!;
  const num = ctx.match[2]!;
  await handleChapterRegen(ctx, projectId, num);
});

bot.callbackQuery(/^chapter_regen_execute:([^:]+):([^:]+)$/, async (ctx) => {
  const projectId = ctx.match[1]!;
  const num = ctx.match[2]!;
  await handleChapterRegenExecute(ctx, projectId, num);
});

bot.callbackQuery(/^chapter_download:([^:]+):([^:]+)$/, async (ctx) => {
  const projectId = ctx.match[1]!;
  const num = ctx.match[2]!;
  await handleChapterDownload(ctx, projectId, num);
});

bot.callbackQuery(/^chapter_delete:([^:]+):([^:]+)$/, async (ctx) => {
  const projectId = ctx.match[1]!;
  const num = ctx.match[2]!;
  await handleChapterDelete(ctx, projectId, num);
});

bot.callbackQuery(/^chapter_rename:([^:]+):([^:]+)$/, async (ctx) => {
  const projectId = ctx.match[1]!;
  const num = ctx.match[2]!;
  await handleChapterRename(ctx, projectId, num);
});

bot.callbackQuery(/^chapter_confirm_translate:(.+)$/, async (ctx) => {
  const projectId = ctx.match[1]!;
  await handleChapterConfirmTranslate(ctx, projectId);
});

bot.callbackQuery(/^chapter_confirm_replace:(.+)$/, async (ctx) => {
  const projectId = ctx.match[1]!;
  await handleChapterConfirmReplace(ctx, projectId);
});

bot.callbackQuery(/^chapter_upload_edited:([^:]+):([^:]+)$/, async (ctx) => {
  const projectId = ctx.match[1]!;
  const num = ctx.match[2]!;
  await handleChapterUploadEdited(ctx, projectId, num);
});

// Illustration callbacks
bot.callbackQuery(/^illustrations:(.+)$/, async (ctx) => {
  const projectId = ctx.match[1]!;
  await handleIllustrationMenu(ctx, projectId);
});

bot.callbackQuery(/^illustration_cover:(.+)$/, async (ctx) => {
  const projectId = ctx.match[1]!;
  await handleIllustrationCover(ctx, projectId);
});

bot.callbackQuery(/^illustration_vol:([^:]+):([^:]+)$/, async (ctx) => {
  const projectId = ctx.match[1]!;
  const n = ctx.match[2]!;
  await handleIllustrationVol(ctx, projectId, n);
});

bot.callbackQuery(/^illustration_ch:([^:]+):([^:]+)$/, async (ctx) => {
  const projectId = ctx.match[1]!;
  const num = ctx.match[2]!;
  await handleIllustrationChapter(ctx, projectId, num);
});

// Export callbacks
bot.callbackQuery(/^export:(.+)$/, async (ctx) => {
  const projectId = ctx.match[1]!;
  await handleExportMenu(ctx, projectId);
});

bot.callbackQuery(/^export_epub:(.+)$/, async (ctx) => {
  const projectId = ctx.match[1]!;
  await handleExportEpub(ctx, projectId);
});

bot.callbackQuery(/^export_docx:(.+)$/, async (ctx) => {
  const projectId = ctx.match[1]!;
  await handleExportDocx(ctx, projectId);
});

// ─── Message handlers (ALL in bot.ts) ────────────────────────────────────────

// Handle text messages
bot.on('message:text', async (ctx) => {
  const step = ctx.session.step;
  const text = ctx.message.text;

  // Handle support group messages from admin
  if (await handleAdminReply(ctx)) return;

  // Reply keyboard buttons — always accessible
  if (text === BTN.myProjects) {
    const { listProjects } = await import('../utils/project.js');
    const { InlineKeyboard } = await import('grammy');
    const projects = await listProjects(String(ctx.from?.id ?? ''));
    if (projects.length === 0) {
      const kb = new InlineKeyboard().text(BTN.newProject, 'new_project');
      await ctx.reply(MSG.noProjects, { reply_markup: kb });
    } else {
      const kb = new InlineKeyboard();
      for (const project of projects) {
        kb.text(`📖 ${project.title}`, `project:${project.id}`).row();
      }
      kb.text(BTN.newProject, 'new_project');
      await ctx.reply(MSG.projectList(projects.length), { reply_markup: kb });
    }
    return;
  }
  if (text === BTN.newProject) {
    ctx.session.step = 'project_wait_title';
    ctx.session.currentProjectId = null;
    await ctx.reply(MSG.enterTitle);
    return;
  }
  if (text === BTN.balance) {
    const { getUser } = await import('../db/queries.js');
    const user = await getUser(String(ctx.from?.id ?? ''));
    if (user) {
      const kb = new InlineKeyboard()
        .text(BTN.topUp, 'price_menu').row()
        .text(BTN.back, 'main_menu');
      await ctx.reply(MSG.balanceInfo(user.credits, user.regens), {
        parse_mode: 'Markdown',
        reply_markup: kb,
      });
    }
    return;
  }
  if (text === BTN.support) {
    ctx.session.step = 'support_active';
    const { supportKeyboard } = await import('./keyboards/support.js');
    await ctx.reply(MSG.supportWelcome, { reply_markup: supportKeyboard() });
    return;
  }
  if (text === BTN.howItWorks) {
    await ctx.reply(MSG.howItWorks, { parse_mode: 'Markdown' });
    return;
  }
  if (text === BTN.topUp) {
    ctx.session.step = null;
    await ctx.reply(MSG.priceMenu, { reply_markup: buildPriceMenuKeyboard(), parse_mode: 'Markdown' });
    return;
  }

  // Admin reply keyboard buttons
  if (isAdmin(ctx)) {
    if (text === BTN.adminUsersCount) {
      await handleAdminUsersCount(ctx);
      return;
    }
    if (text === BTN.adminDeleteUser) {
      await handleAdminWaitDeleteId(ctx);
      return;
    }
    if (text === BTN.adminBanUser) {
      await handleAdminWaitBanId(ctx);
      return;
    }
    if (text === BTN.adminFindUser) {
      await handleAdminWaitFindId(ctx);
      return;
    }
    if (text === BTN.adminBroadcast) {
      await handleAdminWaitBroadcast(ctx);
      return;
    }
    if (text === BTN.adminLogs) {
      await handleAdminLogs(ctx);
      return;
    }
    if (text === BTN.adminPurchases) {
      await handleAdminPurchases(ctx);
      return;
    }
    if (step === 'admin_wait_delete_id') {
      await handleAdminDeleteById(ctx);
      return;
    }
    if (step === 'admin_wait_ban_id') {
      await handleAdminBanById(ctx);
      return;
    }
    if (step === 'admin_wait_find_id') {
      await handleAdminFindById(ctx);
      return;
    }
    if (step === 'admin_wait_broadcast') {
      await handleAdminBroadcast(ctx);
      return;
    }
    if (step?.startsWith('admin_msg_to:')) {
      const telegramId = step.replace('admin_msg_to:', '');
      await handleAdminSendMessageToUser(ctx, telegramId);
      return;
    }
  }

  // Handle support active messages
  if (step === 'support_active') {
    await handleSupportMessage(ctx);
    return;
  }

  // Handle addon quantity input
  if (step === 'price_wait_credits_qty' || step === 'price_wait_regens_qty') {
    await handleAddonTextStep(ctx);
    return;
  }

  // Handle project text steps
  if (step && step.startsWith('project_')) {
    await handleProjectTextStep(ctx);
    return;
  }

  // Handle chapter text steps
  if (step === 'chapter_wait_title' || step === 'chapter_wait_number') {
    await handleChapterTextStep(ctx);
    return;
  }
});

// Handle documents (file uploads)
bot.on('message:document', async (ctx) => {
  // Check for admin reply in support group
  if (await handleAdminReply(ctx)) return;

  // Forward to admin if in support mode
  if (ctx.session.step === 'support_active') {
    await handleSupportMessage(ctx);
    return;
  }

  // Handle edited docx upload
  if (await handleChapterUploadEditedFile(ctx)) return;

  // Handle chapter file upload
  if (await handleChapterFile(ctx)) return;

  // Handle illustration as document
  if (await handleIllustrationPhoto(ctx)) return;
});

// Handle photos (illustrations)
bot.on('message:photo', async (ctx) => {
  // Forward to admin if in support mode
  if (ctx.session.step === 'support_active') {
    await handleSupportMessage(ctx);
    return;
  }

  if (await handleIllustrationPhoto(ctx)) return;
});

// ─── Error handling ───────────────────────────────────────────────────────────

bot.catch((err) => {
  console.error('[Bot Error]', err);
});

// ─── Start polling ────────────────────────────────────────────────────────────

console.log('🤖 Book Translator bot starting...');

await loadSettings();

bot.start({
  onStart: (info) => {
    console.log(`✅ Bot started as @${info.username}`);
  },
});

// Graceful shutdown
process.once('SIGINT', () => bot.stop());
process.once('SIGTERM', () => bot.stop());
