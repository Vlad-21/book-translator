import { InlineKeyboard, InputFile } from 'grammy';
import JSZip from 'jszip';
import fs from 'fs/promises';
import path from 'path';
import type { BotContext } from '../middlewares/session.js';
import { MSG } from '../../constants/messages.js';
import { BTN } from '../../constants/keyboards.js';
import { getProjectDir, readConfig, getChapterPath } from '../../utils/project.js';
import { buildEpub } from '../../services/epub.js';

function getUserId(ctx: BotContext): string {
  return String(ctx.from?.id ?? '');
}

export async function handleExportMenu(ctx: BotContext, projectId: string): Promise<void> {
  await ctx.answerCallbackQuery();
  const userId = getUserId(ctx);
  const projectDir = getProjectDir(userId, projectId);

  try {
    const config = await readConfig(projectDir);

    const translatedChapters = config.chapters.filter((c) => c.status === 'translated');
    if (translatedChapters.length === 0) {
      await ctx.editMessageText(MSG.exportNoChapters, {
        reply_markup: new InlineKeyboard().text(BTN.backToProject, `project:${projectId}`),
      });
      return;
    }

    const kb = new InlineKeyboard()
      .text(BTN.exportEpubFull, `export_epub:${projectId}`)
      .row()
      .text(BTN.exportDocx, `export_docx:${projectId}`)
      .row()
      .text(BTN.backToProject, `project:${projectId}`);

    await ctx.editMessageText(MSG.exportMenu(config.title), { reply_markup: kb });
  } catch {
    await ctx.editMessageText(MSG.unknownError);
  }
}

export async function handleExportEpub(ctx: BotContext, projectId: string): Promise<void> {
  await ctx.answerCallbackQuery();
  const userId = getUserId(ctx);
  const projectDir = getProjectDir(userId, projectId);

  const progressMsg = await ctx.reply(MSG.exportEpubBuilding);

  try {
    const config = await readConfig(projectDir);
    const epubPath = await buildEpub(projectDir, config);

    try { await ctx.api.deleteMessage(ctx.chat!.id, progressMsg.message_id); } catch { /* ignore */ }

    const buffer = await fs.readFile(epubPath);
    const filename = path.basename(epubPath);

    await ctx.replyWithDocument(
      new InputFile(buffer, filename),
      { caption: MSG.exportEpubReady },
    );
  } catch (err) {
    console.error('[export_epub]', err);
    try { await ctx.api.deleteMessage(ctx.chat!.id, progressMsg.message_id); } catch { /* ignore */ }
    await ctx.reply(MSG.exportEpubError);
  }
}

export async function handleExportDocx(ctx: BotContext, projectId: string): Promise<void> {
  await ctx.answerCallbackQuery();
  const userId = getUserId(ctx);
  const projectDir = getProjectDir(userId, projectId);

  const progressMsg = await ctx.reply(MSG.exportDocxBuilding);

  try {
    const config = await readConfig(projectDir);
    const translatedChapters = config.chapters.filter((c) => c.status === 'translated');

    if (translatedChapters.length === 0) {
      await ctx.reply(MSG.exportNoChapters);
      return;
    }

    const zip = new JSZip();

    for (const ch of translatedChapters) {
      const chapterPath = getChapterPath(projectDir, ch.number);
      try {
        const buffer = await fs.readFile(chapterPath);
        const safeTitle = ch.title ? ch.title.replace(/[^a-zA-Z0-9а-яА-ЯіІїЇєЄ\s]/g, '').trim() : '';
        zip.file(safeTitle ? `ch_${ch.number}_${safeTitle}.docx` : `ch_${ch.number}.docx`, buffer);
      } catch {
        // skip missing
      }
    }

    const zipBuffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    const safeTitle = config.title.replace(/[^a-zA-Z0-9а-яА-ЯіІїЇєЄ\s]/g, '').trim();

    try { await ctx.api.deleteMessage(ctx.chat!.id, progressMsg.message_id); } catch { /* ignore */ }

    await ctx.replyWithDocument(
      new InputFile(zipBuffer, `${safeTitle}_chapters.zip`),
      { caption: MSG.exportDocxReady },
    );
  } catch (err) {
    console.error('[export_docx]', err);
    try { await ctx.api.deleteMessage(ctx.chat!.id, progressMsg.message_id); } catch { /* ignore */ }
    await ctx.reply(MSG.exportEpubError);
  }
}
