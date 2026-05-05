import { InlineKeyboard } from 'grammy';
import fs from 'fs/promises';
import path from 'path';
import type { BotContext } from '../middlewares/session.js';
import { MSG } from '../../constants/messages.js';
import { BTN } from '../../constants/keyboards.js';
import { getProjectDir, readConfig, saveConfig } from '../../utils/project.js';

function getUserId(ctx: BotContext): string {
  return String(ctx.from?.id ?? '');
}

// ─── Callbacks ───────────────────────────────────────────────────────────────

export async function handleIllustrationMenu(ctx: BotContext, projectId: string): Promise<void> {
  await ctx.answerCallbackQuery();
  const userId = getUserId(ctx);
  const projectDir = getProjectDir(userId, projectId);

  try {
    const config = await readConfig(projectDir);
    ctx.session.currentProjectId = projectId;

    const kb = new InlineKeyboard()
      .text(BTN.setCover, `illustration_cover:${projectId}`)
      .row();

    // Get unique volumes
    const volumes = [...new Set(config.chapters.filter((c) => c.volume).map((c) => c.volume!))];
    for (const vol of volumes) {
      kb.text(`📁 Ілюстрації тому ${vol}`, `illustration_vol:${projectId}:${vol}`).row();
    }

    // Chapters with no image
    for (const ch of config.chapters.filter((c) => c.status === 'translated')) {
      const icon = ch.hasImage ? '🖼' : '📄';
      kb.text(`${icon} Гл. ${ch.number}: ${ch.title}`, `illustration_ch:${projectId}:${ch.number}`).row();
    }

    kb.text(BTN.backToProject, `project:${projectId}`);

    await ctx.editMessageText(MSG.illustrationMenu(config.title), { reply_markup: kb });
  } catch {
    await ctx.editMessageText(MSG.unknownError);
  }
}

export async function handleIllustrationCover(ctx: BotContext, projectId: string): Promise<void> {
  await ctx.answerCallbackQuery();
  ctx.session.step = 'illustration_wait_cover';
  ctx.session.currentProjectId = projectId;
  ctx.session.pendingIllustrationTarget = 'cover';

  const kb = new InlineKeyboard().text(BTN.cancel, `illustrations:${projectId}`);
  await ctx.editMessageText(MSG.illustrationWaitCover, { reply_markup: kb });
}

export async function handleIllustrationVol(
  ctx: BotContext,
  projectId: string,
  n: string,
): Promise<void> {
  await ctx.answerCallbackQuery();
  ctx.session.step = 'illustration_wait_vol_image';
  ctx.session.currentProjectId = projectId;
  ctx.session.pendingIllustrationTarget = `vol:${n}`;

  const kb = new InlineKeyboard().text(BTN.cancel, `illustrations:${projectId}`);
  await ctx.editMessageText(MSG.illustrationWaitVolImage(n), { reply_markup: kb });
}

export async function handleIllustrationChapter(
  ctx: BotContext,
  projectId: string,
  num: string,
): Promise<void> {
  await ctx.answerCallbackQuery();
  ctx.session.step = 'illustration_wait_chapter_image';
  ctx.session.currentProjectId = projectId;
  ctx.session.pendingIllustrationTarget = `ch:${num}`;

  const kb = new InlineKeyboard().text(BTN.cancel, `illustrations:${projectId}`);
  await ctx.editMessageText(MSG.illustrationWaitChapterImage(num), { reply_markup: kb });
}

// ─── Photo handler ───────────────────────────────────────────────────────────

export async function handleIllustrationPhoto(ctx: BotContext): Promise<boolean> {
  const step = ctx.session.step;
  const isIllustrationStep =
    step === 'illustration_wait_cover' ||
    step === 'illustration_wait_vol_image' ||
    step === 'illustration_wait_chapter_image';

  if (!isIllustrationStep) return false;

  const userId = getUserId(ctx);
  const projectId = ctx.session.currentProjectId;
  const target = ctx.session.pendingIllustrationTarget;

  if (!projectId || !target) return false;

  const photos = ctx.message?.photo;
  const document = ctx.message?.document;

  let fileId: string | undefined;
  let isJpeg = true;

  if (photos && photos.length > 0) {
    // Get largest photo
    fileId = photos[photos.length - 1]!.file_id;
  } else if (document) {
    const mime = document.mime_type ?? '';
    if (mime.startsWith('image/')) {
      fileId = document.file_id;
      isJpeg = mime === 'image/jpeg' || document.file_name?.endsWith('.jpg') || false;
    }
  }

  if (!fileId) return false;

  try {
    const projectDir = getProjectDir(userId, projectId);
    const imagesDir = path.join(projectDir, 'images');

    // Download photo
    const file = await ctx.api.getFile(fileId);
    const fileUrl = `https://api.telegram.org/file/bot${process.env.BOT_TOKEN}/${file.file_path}`;
    const response = await fetch(fileUrl);
    const buffer = Buffer.from(await response.arrayBuffer());

    if (target === 'cover') {
      // Save as cover.jpg
      await fs.mkdir(imagesDir, { recursive: true });
      await fs.writeFile(path.join(imagesDir, 'cover.jpg'), buffer);
      ctx.session.step = null;
      ctx.session.pendingIllustrationTarget = null;

      const kb = new InlineKeyboard().text(BTN.backToProject, `project:${projectId}`);
      await ctx.reply(MSG.coverUploaded, { reply_markup: kb });
    } else if (target.startsWith('vol:')) {
      const volNum = target.slice(4);
      const volDir = path.join(imagesDir, `vol${volNum}`);
      await fs.mkdir(volDir, { recursive: true });

      const existingFiles = await fs.readdir(volDir).catch(() => []);
      const nextIndex = (existingFiles.length + 1).toString().padStart(3, '0');
      const ext = isJpeg ? 'jpg' : 'png';
      await fs.writeFile(path.join(volDir, `${nextIndex}.${ext}`), buffer);

      ctx.session.step = null;
      ctx.session.pendingIllustrationTarget = null;

      const kb = new InlineKeyboard().text(BTN.backToProject, `project:${projectId}`);
      await ctx.reply(MSG.volumeImageUploaded, { reply_markup: kb });
    } else if (target.startsWith('ch:')) {
      const chNum = target.slice(3);
      await fs.mkdir(imagesDir, { recursive: true });
      await fs.writeFile(path.join(imagesDir, `ch${chNum}_cover.jpg`), buffer);

      // Update chapter hasImage
      const config = await readConfig(projectDir);
      const chapter = config.chapters.find((c) => c.number === chNum);
      if (chapter) {
        chapter.hasImage = true;
        await saveConfig(projectDir, config);
      }

      ctx.session.step = null;
      ctx.session.pendingIllustrationTarget = null;

      const kb = new InlineKeyboard().text(BTN.backToChapters, `chapters:${projectId}`);
      await ctx.reply(MSG.chapterImageUploaded, { reply_markup: kb });
    }
  } catch (err) {
    console.error('[illustration_photo]', err);
    await ctx.reply(MSG.illustrationError);
    ctx.session.step = null;
    ctx.session.pendingIllustrationTarget = null;
  }

  return true;
}
