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

export function projectSettingsKeyboard(projectId: string): InlineKeyboard {
  return new InlineKeyboard()
    .text(BTN.editTitle, `project_edit_title:${projectId}`)
    .text(BTN.editAuthor, `project_edit_author:${projectId}`)
    .row()
    .text(BTN.editGenre, `project_edit_genre:${projectId}`)
    .text(BTN.editDescription, `project_edit_description:${projectId}`)
    .row()
    .text(BTN.editGlossary, `project_edit_glossary:${projectId}`)
    .text(BTN.editInstructions, `project_edit_instructions:${projectId}`)
    .row()
    .text(BTN.backToProject, `project:${projectId}`);
}
