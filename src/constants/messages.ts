export const MSG = {
  // General
  welcome: '👋 Ласкаво просимо до Book Translator!\n\nПеркладайте новели та книги з англійської, японської, китайської та корейської на українську за допомогою AI.\n\nОберіть дію нижче:',
  mainMenu: '📚 Головне меню\n\nОберіть дію:',
  cancelText: 'Скасовано.',
  banned: '🚫 Ваш акаунт заблоковано. Зверніться до підтримки.',

  // Projects
  myProjects: '📚 Мої проєкти',
  newProject: '➕ Новий проєкт',
  noProjects: '📭 У вас ще немає проєктів.\n\nНатисніть «Новий проєкт», щоб розпочати!',
  projectList: (count: number) => `📚 Ваші проєкти (${count}):`,
  projectCreated: '✅ Проєкт створено успішно!',
  projectDeleted: '🗑 Проєкт видалено.',
  projectDeleteConfirm: (title: string) => `⚠️ Ви впевнені, що хочете видалити проєкт «${title}»?\n\nЦе незворотна дія — всі розділи та ілюстрації будуть втрачені.`,
  projectMenu: (title: string) => `📖 Проєкт: «${title}»\n\nОберіть дію:`,
  projectSettings: (title: string) => `⚙️ Налаштування проєкту «${title}»\n\nОберіть поле для редагування:`,

  // Project creation flow
  enterTitle: '📝 Введіть назву книги/ранобе:',
  enterAuthor: '✍️ Введіть ім\'я автора (або пропустіть):\n\nНадішліть `-` щоб пропустити.',
  enterGenre: '🎭 Введіть жанр (напр.: ранобе, фентезі, романтика):',
  enterDescription: '📋 Введіть короткий опис сюжету (1-3 речення):\n\n_Це допоможе AI краще зрозуміти контекст._',
  enterGlossary: '📖 Введіть глосарій власних назв (або пропустіть):\n\nФормат: `Оригінал → Переклад`\nПриклад: `Aldric → Алдрік, Thornwall → Торнвол, Elara → Елара`\n\nНадішліть `-` щоб пропустити.',
  enterInstructions: '✏️ Введіть додаткові інструкції для перекладача (або пропустіть):\n\nНапр.: назви розділів, особливі терміни, стиль мовлення.\n\nНадішліть `-` щоб пропустити.',

  // Project settings — individual field edit prompts
  editTitlePrompt: '📝 Введіть нову назву книги:',
  editAuthorPrompt: '✍️ Введіть нове ім\'я автора або `-` щоб очистити:',
  editGenrePrompt: '🎭 Введіть новий жанр:',
  editDescriptionPrompt: '📋 Введіть новий опис сюжету (1-3 речення):',
  editGlossaryPrompt: '📖 Введіть новий глосарій або `-` щоб очистити:\n\nФормат: `Оригінал → Переклад`\nПриклад: `Aldric → Алдрік, Thornwall → Торнвол`',
  editInstructionsPrompt: '⚙️ Введіть нові інструкції або `-` щоб очистити:',
  projectSettingsSaved: '✅ Збережено.',

  // How it works
  howItWorks: `❓ *Як це працює*

*1. Створіть проєкт*
Вкажіть назву книги, автора, жанр, опис і глосарій власних назв. Це допомагає AI перекладати точніше і консистентніше.

*2. Додайте розділи*
Завантажте файл розділу у форматі TXT, DOCX або PDF (до 20 000 символів). Бот автоматично перекладе його.

*3. Перегенерація*
Якщо результат не влаштовує — натисніть «🔄 Перегенерувати». Це запустить повторний переклад того ж розділу. Коштує 1 перегенерацію.

*4. Ілюстрації*
У меню проєкту відкрийте «🖼 Ілюстрації» щоб додати обкладинку книги — вона буде вбудована в EPUB.

*5. Експорт*
Готовий переклад можна скачати як:
— 📦 EPUB — з ілюстраціями, структурою томів і змістом
— 📦 DOCX архів — окремі файли для кожного розділу

*Баланс*
— 1 кредит = 1 розділ
— 1 перегенерація = повторний переклад розділу
— Поповнення через підтримку 💬`,

  // Balance
  balance: '💳 Мій баланс',
  balanceInfo: (credits: number, regens: number) =>
    `💳 *Ваш баланс:*\n\n📖 Кредити (розділи): *${credits}*\n🔄 Перегенерації: *${regens}*\n\nКожен новий розділ коштує 1 кредит.\nКожна перегенерація коштує 1 перегенерацію.`,
  noCredits: '❌ Недостатньо кредитів.\n\nЗверніться до підтримки для поповнення балансу.',
  noRegens: '❌ Недостатньо перегенерацій.\n\nЗверніться до підтримки для поповнення балансу.',

  // Support
  support: '💬 Підтримка / Оплата',
  supportWelcome: '💬 *Підтримка та оплата*\n\nНадішліть ваше повідомлення, і ми відповімо якнайшвидше.\n\nДля виходу натисніть кнопку нижче.',
  supportTopicCreated: '✅ Топік підтримки створено. Можете надсилати повідомлення.',
  supportMessageSent: '✅ Повідомлення надіслано адміну.',
  supportNewMessage: (username: string) => `💬 Повідомлення від @${username}:`,
  supportExit: 'Вихід з чату підтримки.',

  // Chapters
  chapterMenu: (num: string, title: string, status: string) =>
    `📄 ${title ? `Розділ ${num}: «${title}»` : `Розділ ${num}`}\n\nСтатус: ${status === 'translated' ? '✅ Перекладено' : '⏳ Очікує перекладу'}\n\nОберіть дію:`,
  chapterList: (title: string) => `📖 Розділи проєкту «${title}»:`,
  noChapters: '📭 Розділів ще немає.\n\nДодайте перший розділ за допомогою кнопки нижче.',
  chapterAdded: '✅ Розділ доданий.',
  chapterFileReceived: '📄 Файл отримано, починаємо переклад...',
  chapterTranslating: (num: string, title: string) =>
    title ? `⏳ Перекладаємо розділ ${num}: «${title}»...\n\nЦе може зайняти кілька хвилин.` : `⏳ Перекладаємо розділ ${num}...\n\nЦе може зайняти кілька хвилин.`,
  chapterTranslated: (num: string, title: string) =>
    title ? `✅ Розділ ${num}: «${title}» успішно перекладений!` : `✅ Розділ ${num} успішно перекладений!`,
  chapterTranslationError: '❌ Помилка при перекладі. Спробуйте ще раз.',
  chapterRegenConfirm: (num: string, title: string) =>
    title ? `🔄 Перегенерувати розділ ${num}: «${title}»?\n\nЦе коштуватиме 1 перегенерацію.` : `🔄 Перегенерувати розділ ${num}?\n\nЦе коштуватиме 1 перегенерацію.`,
  chapterDeleted: '🗑 Розділ видалений.',
  chapterDownload: '⬇️ Завантажуємо файл...',
  chapterWaitFile: '📄 Надішліть файл розділу у форматі DOCX:',
  chapterWaitTitle: '✏️ Введіть назву розділу або `-` щоб пропустити:',
  chapterWaitNumber: '🔢 Введіть номер розділу (наприклад: 4):',
  chapterWaitVolume: '📚 Введіть номер тому (або `-` якщо без тому):',
  chapterExistsWarning: (num: string) =>
    `⚠️ Розділ №${num} вже існує.\n\nЩо зробити з новим файлом?`,
  chapterReplaced: (num: string) => `✅ Розділ №${num} замінено.`,
  chapterRenamed: '✅ Назва розділу оновлена.',
  chapterRenamePrompt: '✏️ Введіть нову назву розділу:',
  chapterWaitEditedFile: '⬆️ Надішліть відредагований файл (.docx):',
  chapterEditedUploaded: (num: string) => `✅ Розділ №${num} оновлено.`,
  onlyDocxAllowed: '❌ Завантажте тільки .docx файл.',

  // Illustrations
  illustrationMenu: (title: string) => `🖼 Ілюстрації проєкту «${title}»\n\nОберіть тип ілюстрації:`,
  illustrationWaitCover: '🖼 Надішліть зображення обкладинки (JPG/PNG):',
  illustrationWaitVolImage: (n: string) => `🖼 Надішліть ілюстрацію для галереї тому ${n} (JPG/PNG):`,
  illustrationWaitChapterImage: (num: string) => `🖼 Надішліть ілюстрацію для розділу ${num} (JPG/PNG):`,
  coverUploaded: '✅ Обкладинку завантажено.',
  volumeImageUploaded: '✅ Ілюстрацію тому завантажено.',
  chapterImageUploaded: '✅ Ілюстрацію розділу завантажено.',
  illustrationError: '❌ Помилка при завантаженні ілюстрації.',

  // Export
  exportMenu: (title: string) => `📦 Експорт проєкту «${title}»\n\nОберіть формат:`,
  exportEpubBuilding: '⏳ Збираємо EPUB...',
  exportEpubReady: '✅ EPUB готовий!',
  exportEpubError: '❌ Помилка при створенні EPUB.',
  exportDocxBuilding: '⏳ Підготовка DOCX файлів...',
  exportDocxReady: '✅ Архів готовий!',
  exportNoChapters: '❌ Немає перекладених розділів для експорту.',

  // Admin
  adminUsersCount: (count: number) => `👥 Загальна кількість користувачів: *${count}*`,
  adminWaitDeleteId: '🗑 Введіть Telegram ID користувача для видалення:',
  adminWaitBanId: '🚫 Введіть Telegram ID користувача для блокування:',
  adminDeleted: (telegramId: string) => `✅ Користувача \`${telegramId}\` видалено.`,
  adminWaitFindId: '🔍 Введіть Telegram ID користувача:',
  adminUserInfo: (name: string, telegramId: string, credits: number, regens: number, projects: number, banned: boolean) =>
    `👤 *${name}*\nID: \`${telegramId}\`\n💳 Кредити: ${credits}\n🔄 Перегенерації: ${regens}\n📚 Проєктів: ${projects}\n🚫 Заблоковано: ${banned ? 'Так' : 'Ні'}`,
  adminWaitMessageTo: (name: string) => `✉️ Введіть повідомлення для ${name}:`,
  adminWaitBroadcast: '📢 Введіть повідомлення для розсилки всім користувачам:',
  adminMessageSent: (telegramId: string) => `✅ Повідомлення надіслано користувачу \`${telegramId}\`.`,
  adminMessageFailed: (telegramId: string) => `⚠️ Не вдалося надіслати \`${telegramId}\`.`,
  adminBroadcastDone: (sent: number, failed: number) => `✅ Розсилку завершено.\n\nНадіслано: ${sent}\nПомилок: ${failed}`,
  adminBroadcastHeader: '📢 *Повідомлення від адміністратора:*\n\n',
  adminCreditAdded: (productName: string, added_credits: number, added_regens: number, credits: number, regens: number) =>
    `✅ Нараховано «${productName}» (+${added_credits} кред., +${added_regens} реген.).\n\nПоточний баланс:\n📖 Кредити: ${credits}\n🔄 Перегенерації: ${regens}`,
  adminStatus: (telegramId: string, credits: number, regens: number, banned: boolean) =>
    `👤 Користувач: \`${telegramId}\`\n📖 Кредити: ${credits}\n🔄 Перегенерації: ${regens}\n🚫 Заблоковано: ${banned ? 'Так' : 'Ні'}`,
  adminBanned: (telegramId: string) => `🚫 Користувача \`${telegramId}\` заблоковано.`,
  adminNotFound: 'Користувача не знайдено.',
  creditsReceived: (productName: string, added_credits: number, added_regens: number, credits: number, regens: number) =>
    `✅ Вам нараховано «${productName}» (+${added_credits} кред., +${added_regens} реген.)!\n\n💳 Поточний баланс:\n📖 Кредити: ${credits}\n🔄 Перегенерації: ${regens}`,

  // Price / Payment
  purchasesDisabled: '🚫 Купівля наразі недоступна. Спробуйте пізніше.',
  adminPurchasesStatus: (enabled: boolean) =>
    enabled
      ? '✅ Покупки *увімкнені*\n\nКористувачі можуть купувати кредити.'
      : '🚫 Покупки *вимкнені*\n\nКористувачі не можуть купувати кредити.',
  priceMenu: '💰 *Оберіть пакет:*',
  invoiceCreating: '⏳ Створюємо рахунок...',
  invoiceError: '❌ Помилка при створенні рахунку. Спробуйте пізніше.',
  productInfo: (name: string, credits: number, regens: number, price: number) =>
    `📦 *${name}*\n\n📖 Кредити (розділи): *${credits}*\n🔄 Перегенерації: *${regens}*\n💵 Ціна: *${price} грн*\n\n⚠️ _Кошти поверненню не підлягають._`,
  addonCreditsPrompt: '📖 Введіть кількість кредитів для купівлі (наприклад: 10):',
  addonRegensPrompt: '🔄 Введіть кількість перегенерацій для купівлі (наприклад: 5):',
  addonQuantityInvalid: '❌ Введіть ціле число більше 0.',
  addonInfo: (type: 'credits' | 'regens', qty: number, pricePerUnit: number, totalPrice: number) =>
    `${type === 'credits' ? '📖 Кредити' : '🔄 Перегенерації'}: *${qty}*\n💵 Ціна: *${totalPrice} грн* (${pricePerUnit} грн/шт)\n\n⚠️ _Кошти поверненню не підлягають._`,
  adminNoAccess: '⛔ Немає доступу.',
  adminNotInTopic: '⚠️ Ця команда доступна лише в топіку підтримки.',

  // Progress
  progressMessage: (current: number, total: number) =>
    `⏳ Перекладаємо...\n\nПрогрес: ${current}/${total} частин`,

  // Errors
  unknownError: '❌ Сталася помилка. Спробуйте пізніше.',
  fileError: '❌ Помилка при обробці файлу. Перевірте формат і спробуйте ще раз.',
  unsupportedFormat: '❌ Непідтримуваний формат файлу. Надішліть файл у форматі DOCX.',
  fileTooLarge: (chars: number) =>
    `❌ Файл завеликий: ${chars.toLocaleString('uk-UA')} символів.\n\nМаксимальний розмір — 20 000 символів. Розбийте текст на менші частини.`,
};
