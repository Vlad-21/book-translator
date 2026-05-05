import { InlineKeyboard, InputFile } from 'grammy';
import JSZip from 'jszip'; // used for TXT export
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
      .text(BTN.exportTxt, `export_txt:${projectId}`)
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

  try {
    const config = await readConfig(projectDir);

    // Find pre-built epub or build on demand
    const files = await fs.readdir(projectDir);
    const epubFile = files.find((f) => f.endsWith('.epub'));

    let epubPath: string;
    if (epubFile) {
      epubPath = path.join(projectDir, epubFile);
    } else {
      const progressMsg = await ctx.reply(MSG.exportEpubBuilding);
      epubPath = await buildEpub(projectDir, config);
      try { await ctx.api.deleteMessage(ctx.chat!.id, progressMsg.message_id); } catch { /* ignore */ }
    }

    const buffer = await fs.readFile(epubPath);
    const filename = path.basename(epubPath);

    await ctx.replyWithDocument(
      new InputFile(buffer, filename),
      { caption: MSG.exportEpubReady },
    );
  } catch (err) {
    console.error('[export_epub]', err);
    await ctx.reply(MSG.exportEpubError);
  }
}

export async function handleExportTxt(ctx: BotContext, projectId: string): Promise<void> {
  await ctx.answerCallbackQuery();
  const userId = getUserId(ctx);
  const projectDir = getProjectDir(userId, projectId);

  const progressMsg = await ctx.reply(MSG.exportTxtBuilding);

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
        const content = await fs.readFile(chapterPath, 'utf-8');
        const safeTitle = ch.title.replace(/[^a-zA-Z0-9а-яА-ЯіІїЇєЄ\s]/g, '').trim();
        const filename = `${ch.number}_${safeTitle}.txt`;
        zip.file(filename, content);
      } catch {
        // Skip missing files
      }
    }

    const zipBuffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE' });
    const safeTitle = config.title.replace(/[^a-zA-Z0-9а-яА-ЯіІїЇєЄ\s]/g, '').trim();
    const filename = `${safeTitle}_chapters.zip`;

    try {
      await ctx.api.deleteMessage(ctx.chat!.id, progressMsg.message_id);
    } catch {
      // ignore
    }

    await ctx.replyWithDocument(
      new InputFile(zipBuffer, filename),
      { caption: MSG.exportTxtReady },
    );
  } catch (err) {
    console.error('[export_txt]', err);
    try {
      await ctx.api.deleteMessage(ctx.chat!.id, progressMsg.message_id);
    } catch {
      // ignore
    }
    await ctx.reply(MSG.exportEpubError);
  }
}
