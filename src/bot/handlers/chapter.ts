import { InlineKeyboard, InputFile } from 'grammy';
import fs from 'fs/promises';
import path from 'path';
import os from 'os';
import type { BotContext } from '../middlewares/session.js';
import { MSG } from '../../constants/messages.js';
import { BTN } from '../../constants/keyboards.js';
import { projectMenuKeyboard } from '../keyboards/project.js';
import { chapterMenuKeyboard } from '../keyboards/chapter.js';
import {
  getProjectDir,
  readConfig,
  saveConfig,
  getChapterPath,
  getOriginPath,
  hasOrigin,
  type ChapterMeta,
} from '../../utils/project.js';
import { getUser, updateCredits, updateRegens } from '../../db/queries.js';

import { translateChapter, regenerateChapter, updateContext } from '../../services/translation.js';
import { extractText, getMimeType, isSupportedFormat } from '../../services/files.js';
import { applyTranslationToDocx, createDocxFromText } from '../../utils/docx-helper.js';

function getUserId(ctx: BotContext): string {
  return String(ctx.from?.id ?? '');
}

function nextChapterNumber(chapters: ChapterMeta[]): string {
  if (chapters.length === 0) return '1';
  const max = Math.max(...chapters.map((ch) => parseInt(ch.number, 10)));
  return String(max + 1);
}

function chapterLabel(ch: ChapterMeta): string {
  return ch.title ? `Розділ ${ch.number}: ${ch.title}` : `Розділ ${ch.number}`;
}

// ─── Callbacks ───────────────────────────────────────────────────────────────

const CHAPTERS_PER_PAGE = 8;

export async function handleChapterList(ctx: BotContext, projectId: string, page = 0): Promise<void> {
  await ctx.answerCallbackQuery();
  const userId = getUserId(ctx);
  const projectDir = getProjectDir(userId, projectId);

  try {
    const config = await readConfig(projectDir);
    ctx.session.currentProjectId = projectId;

    if (config.chapters.length === 0) {
      const kb = new InlineKeyboard()
        .text(BTN.addChapter, `chapter_add:${projectId}`)
        .row()
        .text(BTN.backToProject, `project:${projectId}`);
      await ctx.editMessageText(MSG.noChapters, { reply_markup: kb });
      return;
    }

    const totalPages = Math.ceil(config.chapters.length / CHAPTERS_PER_PAGE);
    const safePage = Math.max(0, Math.min(page, totalPages - 1));
    const slice = config.chapters.slice(safePage * CHAPTERS_PER_PAGE, (safePage + 1) * CHAPTERS_PER_PAGE);

    const kb = new InlineKeyboard();
    for (const ch of slice) {
      const statusIcon = ch.status === 'translated' ? '✅' : '⏳';
      const volLabel = ch.volume ? ` [Т${ch.volume}]` : '';
      kb.text(`${statusIcon} ${chapterLabel(ch)}${volLabel}`, `chapter:${projectId}:${ch.number}`).row();
    }

    if (totalPages > 1) {
      const prevBtn = safePage > 0 ? `◀️` : '·';
      const nextBtn = safePage < totalPages - 1 ? `▶️` : '·';
      const pageLabel = `${safePage + 1}/${totalPages}`;
      kb.text(prevBtn, safePage > 0 ? `chapters:${projectId}:page:${safePage - 1}` : 'noop')
        .text(pageLabel, 'noop')
        .text(nextBtn, safePage < totalPages - 1 ? `chapters:${projectId}:page:${safePage + 1}` : 'noop')
        .row();
    }

    kb.text(BTN.addChapter, `chapter_add:${projectId}`).row()
      .text(BTN.exportDocx, `export_docx:${projectId}`).row()
      .text(BTN.backToProject, `project:${projectId}`);

    await ctx.editMessageText(MSG.chapterList(config.title), { reply_markup: kb });
  } catch {
    await ctx.editMessageText(MSG.unknownError);
  }
}

export async function handleChapterMenu(
  ctx: BotContext,
  projectId: string,
  num: string,
): Promise<void> {
  await ctx.answerCallbackQuery();
  const userId = getUserId(ctx);
  const projectDir = getProjectDir(userId, projectId);

  try {
    const config = await readConfig(projectDir);
    const chapter = config.chapters.find((c) => c.number === num);
    if (!chapter) {
      await ctx.answerCallbackQuery({ text: 'Главу не знайдено' });
      return;
    }
    ctx.session.currentChapterNumber = num;
    await ctx.editMessageText(MSG.chapterMenu(chapter.number, chapter.title, chapter.status), {
      reply_markup: await chapterMenuKeyboard(projectId, chapter, projectDir),
    });
  } catch {
    await ctx.editMessageText(MSG.unknownError);
  }
}

export async function handleChapterAdd(ctx: BotContext, projectId: string): Promise<void> {
  await ctx.answerCallbackQuery();
  ctx.session.step = 'chapter_wait_title';
  ctx.session.currentProjectId = projectId;
  ctx.session.currentChapterNumber = null;

  const kb = new InlineKeyboard().text(BTN.cancel, `chapters:${projectId}`);
  await ctx.editMessageText(MSG.chapterWaitTitle, { reply_markup: kb });
}

export async function handleChapterTranslate(
  ctx: BotContext,
  projectId: string,
  num: string,
): Promise<void> {
  await ctx.answerCallbackQuery();
  const userId = getUserId(ctx);
  const projectDir = getProjectDir(userId, projectId);

  // Check credits
  const user = await getUser(userId);
  if (!user || user.credits <= 0) {
    await ctx.reply(MSG.noCredits);
    return;
  }

  try {
    const config = await readConfig(projectDir);
    const chapter = config.chapters.find((c) => c.number === num);
    if (!chapter) return;

    const chapterPath = getChapterPath(projectDir, num);
    const originPath = getOriginPath(projectDir, num);
    const hasOriginDocx = await hasOrigin(projectDir, num);

    let sourceText: string;
    let originBuffer: Buffer | undefined;

    if (hasOriginDocx) {
      originBuffer = await fs.readFile(originPath);
      sourceText = await extractText(originPath, getMimeType(path.basename(originPath)));
    } else {
      sourceText = await extractText(chapterPath, getMimeType(path.basename(chapterPath)));
    }

    await updateCredits(userId, user.credits - 1);

    const progressMsg = await ctx.reply(MSG.chapterTranslating(num, chapter.title));

    const translated = await translateChapter(sourceText, config, projectDir);

    const docxBuffer = originBuffer
      ? await applyTranslationToDocx(originBuffer, translated)
      : await createDocxFromText(translated);
    await fs.writeFile(chapterPath, docxBuffer);

    // Update chapter status
    chapter.status = 'translated';
    await saveConfig(projectDir, config);

    // Delete progress message
    try {
      await ctx.api.deleteMessage(ctx.chat!.id, progressMsg.message_id);
    } catch {
      // ignore
    }

    await ctx.reply(MSG.chapterTranslated(num, chapter.title), {
      reply_markup: await chapterMenuKeyboard(projectId, chapter, projectDir),
    });

    updateContext(projectDir, sourceText, translated, config).catch((err) => console.error('[context_update]', err));
  } catch (err) {
    console.error('[chapter_translate]', err);
    await ctx.reply(MSG.chapterTranslationError);
  }
}

export async function handleChapterRegen(
  ctx: BotContext,
  projectId: string,
  num: string,
): Promise<void> {
  await ctx.answerCallbackQuery();
  const userId = getUserId(ctx);
  const projectDir = getProjectDir(userId, projectId);

  const user = await getUser(userId);
  if (!user || user.regens <= 0) {
    await ctx.reply(MSG.noRegens);
    return;
  }

  try {
    const config = await readConfig(projectDir);
    const chapter = config.chapters.find((c) => c.number === num);
    if (!chapter) return;

    // Show confirm keyboard
    const kb = new InlineKeyboard()
      .text(BTN.confirm, `chapter_regen_execute:${projectId}:${num}`)
      .text(BTN.cancel, `chapter:${projectId}:${num}`);
    await ctx.editMessageText(MSG.chapterRegenConfirm(num, chapter.title), { reply_markup: kb });
  } catch {
    await ctx.editMessageText(MSG.unknownError);
  }
}

export async function handleChapterRegenExecute(
  ctx: BotContext,
  projectId: string,
  num: string,
): Promise<void> {
  await ctx.answerCallbackQuery();
  const userId = getUserId(ctx);
  const projectDir = getProjectDir(userId, projectId);

  const user = await getUser(userId);
  if (!user || user.regens <= 0) {
    await ctx.reply(MSG.noRegens);
    return;
  }

  try {
    const config = await readConfig(projectDir);
    const chapter = config.chapters.find((c) => c.number === num);
    if (!chapter) return;

    const originPath = getOriginPath(projectDir, num);
    const originBuffer = await fs.readFile(originPath);
    const text = await extractText(originPath, getMimeType(path.basename(originPath)));

    await updateRegens(userId, user.regens - 1);

    const progressMsg = await ctx.reply(MSG.chapterTranslating(num, chapter.title));

    const translated = await regenerateChapter(text, config, projectDir);
    const regenDocx = await applyTranslationToDocx(originBuffer, translated);
    await fs.writeFile(getChapterPath(projectDir, num), regenDocx);
    chapter.status = 'translated';
    await saveConfig(projectDir, config);

    try {
      await ctx.api.deleteMessage(ctx.chat!.id, progressMsg.message_id);
    } catch {
      // ignore
    }

    await ctx.reply(MSG.chapterTranslated(num, chapter.title), {
      reply_markup: await chapterMenuKeyboard(projectId, chapter, projectDir),
    });

    updateContext(projectDir, text, translated, config).catch((err) => console.error('[context_update]', err));
  } catch (err) {
    console.error('[chapter_regen]', err);
    await ctx.reply(MSG.chapterTranslationError);
  }
}

export async function handleChapterDownload(
  ctx: BotContext,
  projectId: string,
  num: string,
): Promise<void> {
  await ctx.answerCallbackQuery();
  const userId = getUserId(ctx);
  const projectDir = getProjectDir(userId, projectId);

  try {
    const config = await readConfig(projectDir);
    const chapter = config.chapters.find((c) => c.number === num);
    if (!chapter) return;

    const chapterPath = getChapterPath(projectDir, num);
    const content = await fs.readFile(chapterPath);
    const safeTitle = chapter.title ? chapter.title.replace(/[^a-zA-Z0-9а-яА-ЯіІїЇєЄ\s]/g, '').trim() : '';
    const filename = safeTitle ? `ch_${num}_${safeTitle}.docx` : `ch_${num}.docx`;

    await ctx.replyWithDocument(
      new InputFile(content, filename),
      { caption: `📄 ${chapterLabel(chapter)}` },
    );
  } catch {
    await ctx.reply(MSG.unknownError);
  }
}

export async function handleChapterDelete(
  ctx: BotContext,
  projectId: string,
  num: string,
): Promise<void> {
  await ctx.answerCallbackQuery();
  const userId = getUserId(ctx);
  const projectDir = getProjectDir(userId, projectId);

  try {
    const config = await readConfig(projectDir);
    config.chapters = config.chapters.filter((c) => c.number !== num);
    await saveConfig(projectDir, config);

    await fs.rm(getChapterPath(projectDir, num), { force: true });
    await fs.rm(getOriginPath(projectDir, num), { force: true });

    const kb = new InlineKeyboard().text(BTN.back, `chapters:${projectId}`);
    await ctx.editMessageText(MSG.chapterDeleted, { reply_markup: kb });
  } catch {
    await ctx.editMessageText(MSG.unknownError);
  }
}

export async function handleChapterRename(
  ctx: BotContext,
  projectId: string,
  num: string,
): Promise<void> {
  await ctx.answerCallbackQuery();
  ctx.session.step = 'chapter_wait_title';
  ctx.session.currentProjectId = projectId;
  ctx.session.currentChapterNumber = num;

  const kb = new InlineKeyboard().text(BTN.cancel, `chapter:${projectId}:${num}`);
  await ctx.editMessageText(MSG.chapterRenamePrompt, { reply_markup: kb });
}

// ─── Text step handlers ───────────────────────────────────────────────────────

export async function handleChapterTextStep(ctx: BotContext): Promise<boolean> {
  const step = ctx.session.step;
  const userId = getUserId(ctx);
  const text = ctx.message?.text ?? '';

  if (step === 'chapter_wait_title') {
    const projectId = ctx.session.currentProjectId;
    const num = ctx.session.currentChapterNumber;
    if (!projectId) return false;

    const projectDir = getProjectDir(userId, projectId);

    try {
      const config = await readConfig(projectDir);

      if (num) {
        // Renaming existing chapter
        const chapter = config.chapters.find((c) => c.number === num);
        if (chapter) {
          chapter.title = text;
          await saveConfig(projectDir, config);
          ctx.session.step = null;
          ctx.session.currentChapterNumber = null;
          await ctx.reply(MSG.chapterRenamed, {
            reply_markup: await chapterMenuKeyboard(projectId, chapter, projectDir),
          });
        }
      } else {
        // New chapter - save title (empty if skipped) and ask for number
        ctx.session.pendingChapterTitle = text === '-' ? '' : text;
        ctx.session.step = 'chapter_wait_number';
        const kb = new InlineKeyboard().text(BTN.cancel, `chapters:${projectId}`);
        await ctx.reply(MSG.chapterWaitNumber, { reply_markup: kb });
      }
    } catch {
      await ctx.reply(MSG.unknownError);
    }
    return true;
  }

  if (step === 'chapter_wait_number') {
    const projectId = ctx.session.currentProjectId;
    if (!projectId) return false;

    const parsed = parseInt(text.trim(), 10);
    if (isNaN(parsed) || parsed < 1) {
      await ctx.reply(MSG.chapterWaitNumber);
      return true;
    }

    ctx.session.pendingChapterNumber = String(parsed);
    ctx.session.step = 'chapter_wait_file';
    const kb = new InlineKeyboard().text(BTN.cancel, `chapters:${projectId}`);
    await ctx.reply(MSG.chapterWaitFile, { reply_markup: kb });
    return true;
  }

  return false;
}

// ─── Document/file handler ───────────────────────────────────────────────────

export async function handleChapterFile(ctx: BotContext): Promise<boolean> {
  const step = ctx.session.step;
  if (step !== 'chapter_wait_file') return false;

  const userId = getUserId(ctx);
  const projectId = ctx.session.currentProjectId;
  if (!projectId) return false;

  const doc = ctx.message?.document;
  if (!doc) return false;

  const filename = doc.file_name ?? 'file';
  if (!isSupportedFormat(filename)) {
    await ctx.reply(MSG.unsupportedFormat);
    return true;
  }

  const title = ctx.session.pendingChapterTitle ?? '';
  const chapterNum = ctx.session.pendingChapterNumber ?? '1';

  try {
    const projectDir = getProjectDir(userId, projectId);
    const config = await readConfig(projectDir);

    // Download and extract text first
    const progressMsg = await ctx.reply(MSG.chapterFileReceived);
    const file = await ctx.api.getFile(doc.file_id);
    const fileUrl = `https://api.telegram.org/file/bot${process.env.BOT_TOKEN}/${file.file_path}`;
    const response = await fetch(fileUrl);
    const buffer = Buffer.from(await response.arrayBuffer());

    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'book-'));
    const tmpFile = path.join(tmpDir, filename);
    await fs.writeFile(tmpFile, buffer);
    const mimeType = getMimeType(filename);
    const sourceText = await extractText(tmpFile, mimeType);
    await fs.rm(tmpDir, { recursive: true, force: true });

    // Check character limit before deducting credits
    const MAX_CHARS = 20_000;
    if (sourceText.length > MAX_CHARS) {
      try { await ctx.api.deleteMessage(ctx.chat!.id, progressMsg.message_id); } catch { /* ignore */ }
      ctx.session.step = null;
      ctx.session.pendingChapterTitle = null;
      ctx.session.pendingChapterNumber = null;
      await ctx.reply(MSG.fileTooLarge(sourceText.length));
      return true;
    }

    // Save extracted text to temp file for later use
    const tmpTextDir = await fs.mkdtemp(path.join(os.tmpdir(), 'chap-'));
    const tmpTextFile = path.join(tmpTextDir, 'chapter.txt');
    await fs.writeFile(tmpTextFile, sourceText, 'utf-8');

    // If docx, save original buffer for image extraction
    const isDocxInput = mimeType === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    if (isDocxInput) {
      const tmpDocxFile = path.join(tmpTextDir, 'original.docx');
      await fs.writeFile(tmpDocxFile, buffer);
      ctx.session.pendingDocxSourcePath = tmpDocxFile;
    }

    try { await ctx.api.deleteMessage(ctx.chat!.id, progressMsg.message_id); } catch { /* ignore */ }

    const existingChapter = config.chapters.find((c) => c.number === chapterNum);

    if (existingChapter) {
      // Chapter exists — ask what to do
      ctx.session.pendingIllustrationTarget = tmpTextFile;
      // keep pendingChapterTitle and pendingChapterNumber in session

      const kb = new InlineKeyboard()
        .text(BTN.translateAndReplace, `chapter_confirm_translate:${projectId}`)
        .row()
        .text(BTN.replaceOnly, `chapter_confirm_replace:${projectId}`)
        .row()
        .text(BTN.cancel, `chapters:${projectId}`);

      await ctx.reply(MSG.chapterExistsWarning(chapterNum), { reply_markup: kb });
    } else {
      // New chapter — check credits and translate
      const user = await getUser(userId);
      if (!user || user.credits <= 0) {
        await fs.rm(tmpTextDir, { recursive: true, force: true });
        ctx.session.step = null;
        ctx.session.pendingChapterTitle = null;
        ctx.session.pendingChapterNumber = null;
        ctx.session.pendingDocxSourcePath = null;
        await ctx.reply(MSG.noCredits);
        return true;
      }

      ctx.session.step = null;
      ctx.session.pendingChapterTitle = null;
      ctx.session.pendingChapterNumber = null;
      ctx.session.pendingDocxSourcePath = null;

      await fs.rm(tmpTextDir, { recursive: true, force: true }).catch(() => {});

      await translateAndSaveChapter(ctx, projectId, projectDir, config, chapterNum, title, sourceText, user.credits, isDocxInput ? buffer : undefined);
    }
  } catch (err) {
    console.error('[chapter_file]', err);
    ctx.session.step = null;
    ctx.session.pendingChapterTitle = null;
    ctx.session.pendingChapterNumber = null;
    await ctx.reply(MSG.chapterTranslationError);
  }

  return true;
}

async function translateAndSaveChapter(
  ctx: BotContext,
  projectId: string,
  projectDir: string,
  config: Awaited<ReturnType<typeof import('../../utils/project.js').readConfig>>,
  chapterNum: string,
  title: string,
  sourceText: string,
  userCredits: number,
  originalDocxBuffer?: Buffer,
): Promise<void> {
  const userId = String(ctx.from?.id ?? '');

  await updateCredits(userId, userCredits - 1);
  const progressMsg = await ctx.reply(MSG.chapterTranslating(chapterNum, title));

  const translated = await translateChapter(sourceText, config, projectDir);
  const chapterPath = getChapterPath(projectDir, chapterNum);
  const docxBuffer = originalDocxBuffer
    ? await applyTranslationToDocx(originalDocxBuffer, translated)
    : await createDocxFromText(translated);
  await fs.writeFile(chapterPath, docxBuffer);
  if (originalDocxBuffer) {
    await fs.writeFile(getOriginPath(projectDir, chapterNum), originalDocxBuffer);
  }

  const existingChapter = config.chapters.find((c) => c.number === chapterNum);
  if (existingChapter) {
    existingChapter.status = 'translated';
    existingChapter.title = title;
  } else {
    const chapter: ChapterMeta = {
      number: chapterNum,
      title,
      status: 'translated',
      hasImage: false,
      createdAt: new Date().toISOString(),
    };
    config.chapters.push(chapter);
    config.chapters.sort((a, b) => a.number.localeCompare(b.number));
  }
  await saveConfig(projectDir, config);

  try { await ctx.api.deleteMessage(ctx.chat!.id, progressMsg.message_id); } catch { /* ignore */ }

  const savedChapter = config.chapters.find((c) => c.number === chapterNum)!;
  await ctx.reply(MSG.chapterTranslated(chapterNum, title), {
    reply_markup: await chapterMenuKeyboard(projectId, savedChapter, projectDir),
  });

  updateContext(projectDir, sourceText, translated, config).catch((err) => console.error('[context_update]', err));
}

export async function handleChapterConfirmTranslate(ctx: BotContext, projectId: string): Promise<void> {
  await ctx.answerCallbackQuery();
  const userId = getUserId(ctx);
  const projectDir = getProjectDir(userId, projectId);

  const tmpTextFile = ctx.session.pendingIllustrationTarget;
  const docxSourcePath = ctx.session.pendingDocxSourcePath;
  const title = ctx.session.pendingChapterTitle ?? '';
  const chapterNum = ctx.session.pendingChapterNumber ?? '1';

  ctx.session.step = null;
  ctx.session.pendingChapterTitle = null;
  ctx.session.pendingChapterNumber = null;
  ctx.session.pendingIllustrationTarget = null;
  ctx.session.pendingDocxSourcePath = null;

  const user = await getUser(userId);
  if (!user || user.credits <= 0) {
    if (tmpTextFile) await fs.rm(tmpTextFile, { force: true }).catch(() => {});
    if (docxSourcePath) await fs.rm(docxSourcePath, { force: true }).catch(() => {});
    await ctx.editMessageText(MSG.noCredits);
    return;
  }

  let sourceText = '';
  if (tmpTextFile) {
    sourceText = await fs.readFile(tmpTextFile, 'utf-8');
    await fs.rm(tmpTextFile, { force: true }).catch(() => {});
  }

  let confirmDocxBuffer: Buffer | undefined;
  if (docxSourcePath) {
    try {
      confirmDocxBuffer = await fs.readFile(docxSourcePath);
    } catch { /* ignore */ }
    await fs.rm(docxSourcePath, { force: true }).catch(() => {});
  }

  await ctx.editMessageText(MSG.chapterTranslating(chapterNum, title));
  const config = await readConfig(projectDir);

  await translateAndSaveChapter(ctx, projectId, projectDir, config, chapterNum, title, sourceText, user.credits, confirmDocxBuffer);
}

export async function handleChapterConfirmReplace(ctx: BotContext, projectId: string): Promise<void> {
  await ctx.answerCallbackQuery();
  const userId = getUserId(ctx);
  const projectDir = getProjectDir(userId, projectId);

  const tmpTextFile = ctx.session.pendingIllustrationTarget;
  const title = ctx.session.pendingChapterTitle ?? '';
  const chapterNum = ctx.session.pendingChapterNumber ?? '1';

  ctx.session.step = null;
  ctx.session.pendingChapterTitle = null;
  ctx.session.pendingChapterNumber = null;
  ctx.session.pendingIllustrationTarget = null;

  const replaceDocxSourcePath = ctx.session.pendingDocxSourcePath;
  ctx.session.pendingDocxSourcePath = null;

  let sourceText = '';
  if (tmpTextFile) {
    sourceText = await fs.readFile(tmpTextFile, 'utf-8');
    await fs.rm(tmpTextFile, { force: true }).catch(() => {});
  }

  let replaceDocxBuffer: Buffer | undefined;
  if (replaceDocxSourcePath) {
    try {
      replaceDocxBuffer = await fs.readFile(replaceDocxSourcePath);
    } catch { /* ignore */ }
    await fs.rm(replaceDocxSourcePath, { force: true }).catch(() => {});
  }

  try {
    const config = await readConfig(projectDir);
    const chapterPath = getChapterPath(projectDir, chapterNum);
    const replaceDocx = replaceDocxBuffer ?? await createDocxFromText(sourceText);
    await fs.writeFile(chapterPath, replaceDocx);
    if (replaceDocxBuffer) {
      await fs.writeFile(getOriginPath(projectDir, chapterNum), replaceDocxBuffer);
    }

    const existing = config.chapters.find((c) => c.number === chapterNum);
    if (existing) {
      existing.status = 'translated';
      existing.title = title;
    } else {
      config.chapters.push({ number: chapterNum, title, status: 'translated', hasImage: false, createdAt: new Date().toISOString() });
      config.chapters.sort((a, b) => a.number.localeCompare(b.number));
    }
    await saveConfig(projectDir, config);

    const savedChapter = config.chapters.find((c) => c.number === chapterNum)!;
    await ctx.editMessageText(MSG.chapterReplaced(chapterNum), {
      reply_markup: await chapterMenuKeyboard(projectId, savedChapter, projectDir),
    });
  } catch (err) {
    console.error('[chapter_confirm_replace]', err);
    await ctx.editMessageText(MSG.unknownError);
  }
}

// ─── Change 4: Upload edited docx back ───────────────────────────────────────

export async function handleChapterUploadEdited(
  ctx: BotContext,
  projectId: string,
  num: string,
): Promise<void> {
  await ctx.answerCallbackQuery();
  ctx.session.step = 'chapter_wait_edited_file';
  ctx.session.currentProjectId = projectId;
  ctx.session.currentChapterNumber = num;

  const kb = new InlineKeyboard().text(BTN.cancel, `chapter:${projectId}:${num}`);
  await ctx.editMessageText(MSG.chapterWaitEditedFile, { reply_markup: kb });
}

export async function handleChapterUploadEditedFile(ctx: BotContext): Promise<boolean> {
  if (ctx.session.step !== 'chapter_wait_edited_file') return false;

  const userId = getUserId(ctx);
  const projectId = ctx.session.currentProjectId;
  const num = ctx.session.currentChapterNumber;
  if (!projectId || !num) return false;

  const doc = ctx.message?.document;
  if (!doc) return false;

  const filename = doc.file_name ?? '';
  if (!filename.toLowerCase().endsWith('.docx')) {
    await ctx.reply(MSG.onlyDocxAllowed);
    return true;
  }

  ctx.session.step = null;
  ctx.session.currentChapterNumber = null;

  try {
    const projectDir = getProjectDir(userId, projectId);
    const config = await readConfig(projectDir);
    const chapter = config.chapters.find((c) => c.number === num);
    if (!chapter) return true;

    const file = await ctx.api.getFile(doc.file_id);
    const fileUrl = `https://api.telegram.org/file/bot${process.env.BOT_TOKEN}/${file.file_path}`;
    const response = await fetch(fileUrl);
    const buffer = Buffer.from(await response.arrayBuffer());

    await fs.writeFile(getChapterPath(projectDir, num), buffer);

    await ctx.reply(MSG.chapterEditedUploaded(num), {
      reply_markup: await chapterMenuKeyboard(projectId, chapter, projectDir),
    });
  } catch (err) {
    console.error('[chapter_upload_edited]', err);
    await ctx.reply(MSG.unknownError);
  }

  return true;
}
