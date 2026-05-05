import { InlineKeyboard } from 'grammy';
import { BTN } from '../../constants/keyboards.js';

export function projectMenuKeyboard(projectId: string): InlineKeyboard {
  return new InlineKeyboard()
    .text(BTN.chapters, `chapters:${projectId}`)
    .text(BTN.illustrations, `illustrations:${projectId}`)
    .row()
    .text(BTN.exportEpub, `export_epub:${projectId}`)
    .text(BTN.settings, `project_settings:${projectId}`)
    .row()
    .text(BTN.deleteProject, `project_delete_confirm:${projectId}`)
    .row()
    .text(BTN.back, 'my_projects');
}
