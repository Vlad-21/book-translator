import { InlineKeyboard, Keyboard } from 'grammy';
import { BTN } from '../../constants/keyboards.js';

export function mainMenuKeyboard(): InlineKeyboard {
  return new InlineKeyboard()
    .text(BTN.myProjects, 'my_projects')
    .text(BTN.newProject, 'new_project')
    .row()
    .text(BTN.balance, 'balance')
    .text(BTN.support, 'support')
    .row()
    .text(BTN.topUp, 'price_menu');
}

export function replyMenuKeyboard(): Keyboard {
  return new Keyboard()
    .text(BTN.myProjects).text(BTN.newProject)
    .row()
    .text(BTN.balance).text(BTN.support)
    .row()
    .text(BTN.topUp).text(BTN.howItWorks)
    .resized()
    .persistent();
}

export function adminReplyKeyboard(): Keyboard {
  return new Keyboard()
    .text(BTN.adminUsersCount).row()
    .text(BTN.adminFindUser).text(BTN.adminBroadcast).row()
    .text(BTN.adminDeleteUser).text(BTN.adminBanUser).row()
    .text(BTN.adminLogs).text(BTN.adminPurchases)
    .resized()
    .persistent();
}
