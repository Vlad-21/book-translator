import type { Context, SessionFlavor } from 'grammy';

export interface SessionData {
  step: string | null;
  currentProjectId: string | null;
  currentChapterNumber: string | null;
  pendingChapterTitle: string | null;
  pendingChapterNumber: string | null;
  pendingChapterVolume: string | null;
  pendingIllustrationTarget: string | null; // 'cover' | 'vol:{n}' | 'ch:{num}'
  pendingDocxSourcePath: string | null;     // tmp path to original docx for image extraction
}

export type BotContext = Context & SessionFlavor<SessionData>;

export function initialSession(): SessionData {
  return {
    step: null,
    currentProjectId: null,
    currentChapterNumber: null,
    pendingChapterTitle: null,
    pendingChapterNumber: null,
    pendingChapterVolume: null,
    pendingIllustrationTarget: null,
    pendingDocxSourcePath: null,
  };
}
