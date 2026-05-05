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
import { buildEpub } from '../../services/epub.js';

function getUserId(ctx: BotContext): string {
  return String(ctx.from?.id ?? '');
}

function padNumber(n: number): string {
  return String(n).padStart(3, '0');
}

function nextChapterNumber(chapters: ChapterMeta[]): string {
  if (chapters.length === 0) return '001';
  const max = Math.max(...chapters.map((ch) => parseInt(ch.number, 10)));
  return padNumber(max + 1);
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
      kb.text(`${statusIcon} ${ch.number}. ${ch.title}${volLabel}`, `chapter:${projectId}:${ch.number}`).row();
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
      .text(BTN.exportTxt, `export_txt:${projectId}`).row()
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

    // Read source (pending) text
    const chapterPath = getChapterPath(projectDir, num);
    const sourceText = await fs.readFile(chapterPath, 'utf-8');

    // Deduct credit
    await updateCredits(userId, user.credits - 1);

    // Send progress message
    const progressMsg = await ctx.reply(MSG.chapterTranslating(num, chapter.title));

    // Translate (Translator → Editor pipeline)
    const translated = await translateChapter(sourceText, config, projectDir);

    // Save translated text
    await fs.writeFile(chapterPath, translated, 'utf-8');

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
    const text = await fs.readFile(originPath, 'utf-8');

    await updateRegens(userId, user.regens - 1);

    const progressMsg = await ctx.reply(MSG.chapterTranslating(num, chapter.title));

    // Regenerate (Translator → Fact Checker → Editor pipeline)
    const translated = await regenerateChapter(text, config, projectDir);
    await fs.writeFile(getChapterPath(projectDir, num), translated, 'utf-8');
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
    buildEpub(projectDir, config).catch((err) => console.error('[epub_rebuild]', err));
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
    const safeTitle = chapter.title.replace(/[^a-zA-Z0-9а-яА-ЯіІїЇєЄ\s]/g, '').trim();
    const filename = `${num}_${safeTitle}.txt`;

    await ctx.replyWithDocument(
      new InputFile(content, filename),
      { caption: `📄 Глава ${num}: ${chapter.title}` },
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
          buildEpub(projectDir, config).catch((err) => console.error('[epub_rebuild]', err));
        }
      } else {
        // New chapter - save title and ask for number
        ctx.session.pendingChapterTitle = text;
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

    ctx.session.pendingChapterNumber = padNumber(parsed);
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

  const title = ctx.session.pendingChapterTitle ?? 'Без назви';
  const chapterNum = ctx.session.pendingChapterNumber ?? padNumber(1);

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
        await fs.rm(tmpTextFile, { force: true });
        ctx.session.step = null;
        ctx.session.pendingChapterTitle = null;
        ctx.session.pendingChapterNumber = null;
        await ctx.reply(MSG.noCredits);
        return true;
      }

      ctx.session.step = null;
      ctx.session.pendingChapterTitle = null;
      ctx.session.pendingChapterNumber = null;

      await translateAndSaveChapter(ctx, projectId, projectDir, config, chapterNum, title, sourceText, user.credits);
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
): Promise<void> {
  const userId = String(ctx.from?.id ?? '');

  await updateCredits(userId, userCredits - 1);
  const progressMsg = await ctx.reply(MSG.chapterTranslating(chapterNum, title));

  const translated = await translateChapter(sourceText, config, projectDir);
  const chapterPath = getChapterPath(projectDir, chapterNum);
  await fs.writeFile(chapterPath, translated, 'utf-8');
  await fs.writeFile(getOriginPath(projectDir, chapterNum), sourceText, 'utf-8');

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
  buildEpub(projectDir, config).catch((err) => console.error('[epub_rebuild]', err));
}

export async function handleChapterConfirmTranslate(ctx: BotContext, projectId: string): Promise<void> {
  await ctx.answerCallbackQuery();
  const userId = getUserId(ctx);
  const projectDir = getProjectDir(userId, projectId);

  const tmpTextFile = ctx.session.pendingIllustrationTarget;
  const title = ctx.session.pendingChapterTitle ?? 'Без назви';
  const chapterNum = ctx.session.pendingChapterNumber ?? '001';

  ctx.session.step = null;
  ctx.session.pendingChapterTitle = null;
  ctx.session.pendingChapterNumber = null;
  ctx.session.pendingIllustrationTarget = null;

  const user = await getUser(userId);
  if (!user || user.credits <= 0) {
    if (tmpTextFile) await fs.rm(tmpTextFile, { force: true }).catch(() => {});
    await ctx.editMessageText(MSG.noCredits);
    return;
  }

  let sourceText = '';
  if (tmpTextFile) {
    sourceText = await fs.readFile(tmpTextFile, 'utf-8');
    await fs.rm(tmpTextFile, { force: true }).catch(() => {});
  }

  await ctx.editMessageText(MSG.chapterTranslating(chapterNum, title));
  const config = await readConfig(projectDir);

  await translateAndSaveChapter(ctx, projectId, projectDir, config, chapterNum, title, sourceText, user.credits);
}

export async function handleChapterConfirmReplace(ctx: BotContext, projectId: string): Promise<void> {
  await ctx.answerCallbackQuery();
  const userId = getUserId(ctx);
  const projectDir = getProjectDir(userId, projectId);

  const tmpTextFile = ctx.session.pendingIllustrationTarget;
  const title = ctx.session.pendingChapterTitle ?? 'Без назви';
  const chapterNum = ctx.session.pendingChapterNumber ?? '001';

  ctx.session.step = null;
  ctx.session.pendingChapterTitle = null;
  ctx.session.pendingChapterNumber = null;
  ctx.session.pendingIllustrationTarget = null;

  let sourceText = '';
  if (tmpTextFile) {
    sourceText = await fs.readFile(tmpTextFile, 'utf-8');
    await fs.rm(tmpTextFile, { force: true }).catch(() => {});
  }

  try {
    const config = await readConfig(projectDir);
    const chapterPath = getChapterPath(projectDir, chapterNum);
    await fs.writeFile(chapterPath, sourceText, 'utf-8');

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

    buildEpub(projectDir, config).catch((err) => console.error('[epub_rebuild]', err));
  } catch (err) {
    console.error('[chapter_confirm_replace]', err);
    await ctx.editMessageText(MSG.unknownError);
  }
}
