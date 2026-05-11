import { InlineKeyboard } from 'grammy';
import { randomUUID } from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import type { BotContext } from '../middlewares/session.js';
import { MSG } from '../../constants/messages.js';
import { BTN } from '../../constants/keyboards.js';

import { projectMenuKeyboard, projectSettingsKeyboard } from '../keyboards/project.js';
import {
  getProjectDir,
  readConfig,
  saveConfig,
  listProjects,
  ensureProjectDirs,
  type ProjectConfig,
} from '../../utils/project.js';
import { buildFullSystemPrompt } from '../../services/translation.js';

function getUserId(ctx: BotContext): string {
  return String(ctx.from?.id ?? '');
}

// ─── Callbacks ───────────────────────────────────────────────────────────────

export async function handleMainMenu(ctx: BotContext): Promise<void> {
  await ctx.answerCallbackQuery();
  ctx.session.step = null;
  await ctx.editMessageText(MSG.mainMenu);
}

const PROJECTS_PER_PAGE = 8;

export async function handleMyProjects(ctx: BotContext, page = 0): Promise<void> {
  await ctx.answerCallbackQuery();
  const userId = getUserId(ctx);
  const projects = await listProjects(userId);

  if (projects.length === 0) {
    const kb = new InlineKeyboard().text(BTN.newProject, 'new_project');
    await ctx.editMessageText(MSG.noProjects, { reply_markup: kb });
    return;
  }

  const totalPages = Math.ceil(projects.length / PROJECTS_PER_PAGE);
  const safePage = Math.max(0, Math.min(page, totalPages - 1));
  const slice = projects.slice(safePage * PROJECTS_PER_PAGE, (safePage + 1) * PROJECTS_PER_PAGE);

  const kb = new InlineKeyboard();
  for (const project of slice) {
    kb.text(`📖 ${project.title}`, `project:${project.id}`).row();
  }

  if (totalPages > 1) {
    const prevBtn = safePage > 0 ? `◀️` : '·';
    const nextBtn = safePage < totalPages - 1 ? `▶️` : '·';
    const pageLabel = `${safePage + 1}/${totalPages}`;
    kb.text(prevBtn, safePage > 0 ? `my_projects:page:${safePage - 1}` : 'noop')
      .text(pageLabel, 'noop')
      .text(nextBtn, safePage < totalPages - 1 ? `my_projects:page:${safePage + 1}` : 'noop')
      .row();
  }

  kb.text(BTN.newProject, 'new_project');

  await ctx.editMessageText(MSG.projectList(projects.length), { reply_markup: kb });
}

export async function handleNewProject(ctx: BotContext): Promise<void> {
  await ctx.answerCallbackQuery();
  ctx.session.step = 'project_wait_title';
  ctx.session.currentProjectId = null;

  const kb = new InlineKeyboard().text(BTN.cancel, 'main_menu');
  await ctx.editMessageText(MSG.enterTitle, { reply_markup: kb });
}

export async function handleProjectMenu(ctx: BotContext, projectId: string): Promise<void> {
  await ctx.answerCallbackQuery();
  const userId = getUserId(ctx);
  const projectDir = getProjectDir(userId, projectId);

  try {
    const config = await readConfig(projectDir);
    ctx.session.currentProjectId = projectId;
    await ctx.editMessageText(MSG.projectMenu(config.title), {
      reply_markup: projectMenuKeyboard(projectId),
    });
  } catch {
    await ctx.editMessageText(MSG.unknownError);
  }
}

export async function handleProjectSettings(ctx: BotContext, projectId: string): Promise<void> {
  await ctx.answerCallbackQuery();
  const userId = getUserId(ctx);
  const projectDir = getProjectDir(userId, projectId);

  try {
    const config = await readConfig(projectDir);
    ctx.session.currentProjectId = projectId;
    ctx.session.step = null;

    await ctx.editMessageText(MSG.projectSettings(config.title), {
      reply_markup: projectSettingsKeyboard(projectId),
    });
  } catch {
    await ctx.editMessageText(MSG.unknownError);
  }
}

export async function handleProjectEditField(ctx: BotContext, field: string, projectId: string): Promise<void> {
  await ctx.answerCallbackQuery();
  ctx.session.currentProjectId = projectId;
  ctx.session.step = `project_edit_${field}`;

  const userId = getUserId(ctx);
  const projectDir = getProjectDir(userId, projectId);

  const promptMap: Record<string, string> = {
    title: MSG.editTitlePrompt,
    author: MSG.editAuthorPrompt,
    genre: MSG.editGenrePrompt,
    description: MSG.editDescriptionPrompt,
    glossary: MSG.editGlossaryPrompt,
    instructions: MSG.editInstructionsPrompt,
  };

  try {
    const config = await readConfig(projectDir);

    const currentValueMap: Record<string, string | undefined> = {
      title: config.title,
      author: config.author,
      genre: config.genre,
      description: config.description,
      glossary: config.glossary,
      instructions: config.instructions,
    };

    const current = currentValueMap[field];
    const prompt = promptMap[field] ?? MSG.unknownError;
    const text = current
      ? `${prompt}\n\n*Поточне значення:*\n${current}`
      : prompt;

    const kb = new InlineKeyboard().text(BTN.cancel, `project_settings:${projectId}`);
    await ctx.editMessageText(text, { reply_markup: kb, parse_mode: 'Markdown' });
  } catch {
    await ctx.editMessageText(MSG.unknownError);
  }
}

export async function handleProjectDeleteConfirm(ctx: BotContext, projectId: string): Promise<void> {
  await ctx.answerCallbackQuery();
  const userId = getUserId(ctx);
  const projectDir = getProjectDir(userId, projectId);

  try {
    const config = await readConfig(projectDir);
    const kb = new InlineKeyboard()
      .text(BTN.confirm, `project_delete_execute:${projectId}`)
      .text(BTN.cancel, `project:${projectId}`);
    await ctx.editMessageText(MSG.projectDeleteConfirm(config.title), { reply_markup: kb });
  } catch {
    await ctx.editMessageText(MSG.unknownError);
  }
}

export async function handleProjectDeleteExecute(ctx: BotContext, projectId: string): Promise<void> {
  await ctx.answerCallbackQuery();
  const userId = getUserId(ctx);
  const projectDir = getProjectDir(userId, projectId);

  try {
    await fs.rm(projectDir, { recursive: true, force: true });
    await ctx.editMessageText(MSG.projectDeleted);
  } catch {
    await ctx.editMessageText(MSG.unknownError);
  }
}

// ─── Text step handlers ───────────────────────────────────────────────────────

interface ProjectCreationState {
  title?: string;
  author?: string;
  genre?: string;
  description?: string;
  glossary?: string;
}

// Temporary in-memory state for multi-step project creation
const creationState = new Map<string, ProjectCreationState>();

export async function handleProjectTextStep(ctx: BotContext): Promise<boolean> {
  const step = ctx.session.step;
  const userId = getUserId(ctx);
  const text = ctx.message?.text ?? '';

  if (step === 'project_wait_title') {
    const state: ProjectCreationState = { title: text };
    creationState.set(userId, state);
    ctx.session.step = 'project_wait_author';

    const kb = new InlineKeyboard()
      .text(BTN.skip, 'skip_step')
      .text(BTN.cancel, 'main_menu');
    await ctx.reply(MSG.enterAuthor, { reply_markup: kb });
    return true;
  }

  if (step === 'project_wait_author') {
    const state = creationState.get(userId) ?? {};
    state.author = text === '-' ? '' : text;
    creationState.set(userId, state);
    ctx.session.step = 'project_wait_genre';

    const kb = new InlineKeyboard().text(BTN.cancel, 'main_menu');
    await ctx.reply(MSG.enterGenre, { reply_markup: kb });
    return true;
  }

  if (step === 'project_wait_genre') {
    const state = creationState.get(userId) ?? {};
    state.genre = text;
    creationState.set(userId, state);
    ctx.session.step = 'project_wait_description';

    const kb = new InlineKeyboard().text(BTN.cancel, 'main_menu');
    await ctx.reply(MSG.enterDescription, { reply_markup: kb, parse_mode: 'Markdown' });
    return true;
  }

  if (step === 'project_wait_description') {
    const state = creationState.get(userId) ?? {};
    state.description = text;
    creationState.set(userId, state);
    ctx.session.step = 'project_wait_glossary';

    const kb = new InlineKeyboard()
      .text(BTN.skip, 'skip_step')
      .text(BTN.cancel, 'main_menu');
    await ctx.reply(MSG.enterGlossary, { reply_markup: kb, parse_mode: 'Markdown' });
    return true;
  }

  if (step === 'project_wait_glossary') {
    const state = creationState.get(userId) ?? {};
    state.glossary = text === '-' ? '' : text;
    creationState.set(userId, state);
    ctx.session.step = 'project_wait_instructions';

    const kb = new InlineKeyboard()
      .text(BTN.skip, 'skip_step')
      .text(BTN.cancel, 'main_menu');
    await ctx.reply(MSG.enterInstructions, { reply_markup: kb, parse_mode: 'Markdown' });
    return true;
  }

  if (step === 'project_wait_instructions') {
    const state = creationState.get(userId) ?? {};
    const instructions = text === '-' ? '' : text;
    creationState.delete(userId);
    ctx.session.step = null;

    // Create project
    const projectId = randomUUID();
    const projectDir = getProjectDir(userId, projectId);
    await ensureProjectDirs(projectDir);

    const config: ProjectConfig = {
      id: projectId,
      title: state.title ?? 'Без назви',
      author: state.author || undefined,
      genre: state.genre ?? '',
      description: state.description ?? '',
      glossary: state.glossary ?? '',
      instructions,
      systemPrompt: '',
      chapters: [],
      createdAt: new Date().toISOString(),
    };

    // Pre-generate system prompt
    config.systemPrompt = await buildFullSystemPrompt(config);
    await saveConfig(projectDir, config);

    ctx.session.currentProjectId = projectId;

    await ctx.reply(MSG.projectCreated, {
      reply_markup: projectMenuKeyboard(projectId),
    });
    return true;
  }

  if (step?.startsWith('project_edit_')) {
    const projectId = ctx.session.currentProjectId;
    if (!projectId) return false;

    const field = step.replace('project_edit_', '');
    const projectDir = getProjectDir(userId, projectId);
    try {
      const config = await readConfig(projectDir);

      switch (field) {
        case 'title':
          config.title = text;
          break;
        case 'author':
          config.author = text === '-' ? undefined : text || undefined;
          break;
        case 'genre':
          config.genre = text;
          break;
        case 'description':
          config.description = text;
          break;
        case 'glossary':
          config.glossary = text === '-' ? '' : text;
          break;
        case 'instructions':
          config.instructions = text === '-' ? '' : text;
          break;
        default:
          return false;
      }

      config.systemPrompt = await buildFullSystemPrompt(config);
      await saveConfig(projectDir, config);
      ctx.session.step = null;

      await ctx.reply(MSG.projectSettingsSaved, {
        reply_markup: projectSettingsKeyboard(projectId),
      });
    } catch {
      await ctx.reply(MSG.unknownError);
    }
    return true;
  }

  return false;
}

export async function handleSkipStep(ctx: BotContext): Promise<void> {
  await ctx.answerCallbackQuery();
  const step = ctx.session.step;
  const userId = getUserId(ctx);

  if (step === 'project_wait_author') {
    const state = creationState.get(userId) ?? {};
    state.author = '';
    creationState.set(userId, state);
    ctx.session.step = 'project_wait_genre';

    const kb = new InlineKeyboard().text(BTN.cancel, 'main_menu');
    await ctx.reply(MSG.enterGenre, { reply_markup: kb });
    return;
  }

  if (step === 'project_wait_glossary') {
    const state = creationState.get(userId) ?? {};
    state.glossary = '';
    creationState.set(userId, state);
    ctx.session.step = 'project_wait_instructions';

    const kb = new InlineKeyboard()
      .text(BTN.skip, 'skip_step')
      .text(BTN.cancel, 'main_menu');
    await ctx.reply(MSG.enterInstructions, { reply_markup: kb, parse_mode: 'Markdown' });
    return;
  }

  if (step === 'project_wait_instructions') {
    const state = creationState.get(userId) ?? {};
    creationState.delete(userId);
    ctx.session.step = null;

    const projectId = randomUUID();
    const projectDir = getProjectDir(userId, projectId);
    await ensureProjectDirs(projectDir);

    const config: ProjectConfig = {
      id: projectId,
      title: state.title ?? 'Без назви',
      author: state.author || undefined,
      genre: state.genre ?? '',
      description: state.description ?? '',
      glossary: state.glossary ?? '',
      instructions: '',
      systemPrompt: '',
      chapters: [],
      createdAt: new Date().toISOString(),
    };

    config.systemPrompt = await buildFullSystemPrompt(config);
    await saveConfig(projectDir, config);
    ctx.session.currentProjectId = projectId;

    await ctx.reply(MSG.projectCreated, { reply_markup: projectMenuKeyboard(projectId) });
  }
}
