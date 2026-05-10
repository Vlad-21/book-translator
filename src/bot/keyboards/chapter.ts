import { InlineKeyboard } from 'grammy';
import { BTN } from '../../constants/keyboards.js';
import { hasOrigin } from '../../utils/project.js';
import type { ChapterMeta } from '../../utils/project.js';

export async function chapterMenuKeyboard(
  projectId: string,
  chapter: ChapterMeta,
  projectDir: string,
): Promise<InlineKeyboard> {
  const num = chapter.number;
  const kb = new InlineKeyboard();

  if (chapter.status === 'translated') {
    const canRegen = await hasOrigin(projectDir, num);

    kb.text(BTN.downloadTxt, `chapter_download:${projectId}:${num}`);
    if (canRegen) {
      kb.text(BTN.regenerate, `chapter_regen:${projectId}:${num}`);
    }
    kb.row()
      .text(BTN.uploadEdited, `chapter_upload_edited:${projectId}:${num}`)
      .row()
      .text(BTN.rename, `chapter_rename:${projectId}:${num}`)
      .row();
  } else {
    kb.text(BTN.rename, `chapter_rename:${projectId}:${num}`)
      .row();
  }

  kb.text(BTN.delete, `chapter_delete:${projectId}:${num}`)
    .row()
    .text(BTN.backToChapters, `chapters:${projectId}`);

  return kb;
}
