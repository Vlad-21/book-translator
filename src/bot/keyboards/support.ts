import { InlineKeyboard } from 'grammy';
import { BTN } from '../../constants/keyboards.js';

export function supportKeyboard(): InlineKeyboard {
  return new InlineKeyboard().text(BTN.exitSupport, 'support_exit');
}

export function backToMainKeyboard(): InlineKeyboard {
  return new InlineKeyboard().text(BTN.back, 'main_menu');
}
