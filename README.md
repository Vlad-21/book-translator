# Book Translator Bot

Telegram-бот для перекладу ранобе та книг з англійської на українську за допомогою Claude AI. Орієнтований на фанатські спільноти перекладачів і читачів.

## Можливості

- Завантаження розділів у форматі TXT, DOCX або PDF (до 20 000 символів)
- Переклад через 2-агентний pipeline: Translator → Editor
- Перегенерація через 3-агентний pipeline: Translator → Fact Checker → Editor
- Накопичення глосарію термінів (`context.json`) після кожного перекладу
- Перекладений розділ зберігається як DOCX (зі збереженням ілюстрацій з оригінального docx)
- Завантаження відредагованого DOCX назад у бот для ручного виправлення
- Підтримка ілюстрацій: обкладинка, галерея тому, картинка для глави
- Експорт у EPUB по запиту (з ілюстраціями, структурою томів і docx-embedded картинками) або ZIP з TXT-файлами
- Система підтримки через топіки Telegram-групи
- Монетизація: кредити (розділи) і перегенерації

---

## Технічний стек

| Компонент | Технологія |
|-----------|-----------|
| Runtime | Node.js, TypeScript, ES modules |
| AI | `@anthropic-ai/sdk`, модель `claude-sonnet-4-6` |
| Bot | `grammy` |
| БД | SQLite + `drizzle-orm` |
| EPUB | `jszip` |
| DOCX читання | `mammoth` |
| DOCX створення | `docx` |
| PDF | `pdf-parse` |
| Deploy | pm2 на Hetzner VPS |

---

## Структура проєкту

```
book-translator/
├── src/
│   ├── bot/
│   │   ├── bot.ts                  # ініціалізація, session, всі handlers
│   │   ├── keyboards/
│   │   │   ├── main.ts             # головне меню
│   │   │   ├── project.ts          # меню проєкту
│   │   │   ├── chapter.ts          # меню глави
│   │   │   └── support.ts          # кнопка підтримки
│   │   ├── middlewares/
│   │   │   ├── auth.ts             # authMiddleware, isAdmin
│   │   │   └── session.ts          # session типи і початковий стан
│   │   └── handlers/
│   │       ├── start.ts            # /start
│   │       ├── project.ts          # створення і управління проєктами
│   │       ├── chapter.ts          # додавання, переклад, перегенерація
│   │       ├── illustrations.ts    # управління ілюстраціями
│   │       ├── export.ts           # експорт epub і txt
│   │       ├── support.ts          # топік-система підтримки
│   │       └── admin.ts            # /add_credits, /status, /ban
│   ├── services/
│   │   ├── translation.ts          # агентний pipeline, retry логіка
│   │   ├── epub.ts                 # збірка epub
│   │   ├── files.ts                # конвертація txt/docx/pdf → текст
│   │   └── support.ts              # створення топіків, пересилання
│   ├── db/
│   │   ├── schema.ts               # Drizzle схема
│   │   └── queries.ts              # запити до БД
│   ├── constants/
│   │   ├── messages.ts             # всі тексти інтерфейсу
│   │   └── keyboards.ts            # тексти кнопок
│   └── utils/
│       ├── project.ts              # getProjectDir, readConfig, saveConfig
│       ├── docx-helper.ts          # createDocxFromText — створення docx з тексту і зображень
│       └── progress.ts             # createProgressMessage
├── rules/
│   ├── translation.rules.md        # промпт Translator
│   ├── editor.rules.md             # промпт Editor
│   ├── fact-checker.rules.md       # промпт Fact Checker
│   └── context-extractor.rules.md  # промпт для витягу термінів
└── data/                           # не в git
    ├── db.sqlite
    └── projects/
        └── {userId}/{projectId}/
            ├── config.json
            ├── context.json
            ├── chapters/           # перекладені розділи (*.docx)
            ├── origin/             # оригінальні тексти (*.txt, для перегенерації)
            └── images/
```

---

## Як це працює

### Агентний pipeline перекладу

**Звичайний переклад** (1 кредит):

```
Translator  ← translation.rules.md + контекст проєкту + glossary + context.json
    ↓ чорновий переклад
Editor      ← editor.rules.md + glossary (read-only) + context.json
    ↓ фінальний переклад
```

**Перегенерація** (1 реген):

```
Translator  ← той самий промпт
    ↓ чорновий переклад
Fact Checker ← fact-checker.rules.md + glossary (read-only)
    ↓ список невідповідностей або "OK"
Editor      ← editor.rules.md + glossary + зауваження Fact Checker
    ↓ фінальний переклад
```

Кожен системний промпт кешується через **Anthropic Prompt Caching** (`cache_control: ephemeral`).

### context.json — накопичений глосарій

Після кожного перекладу окремий запит до Claude витягує нові власні назви і терміни та додає їх у `context.json`. З кожним розділом переклад стає консистентнішим.

```json
{
  "terms": {
    "Kirito": "Кіріто",
    "Aincrad": "Айнкрад",
    "Sword Skill": "Бойовий прийом"
  }
}
```

### Зберігання файлів

- `chapters/001.docx` — перекладений розділ у форматі DOCX (з embedded ілюстраціями якщо вхідний файл був docx)
- `origin/001.txt` — оригінальний текст (використовується при перегенерації)

Кнопка "Перегенерувати" відображається лише якщо є відповідний файл в `origin/`. При видаленні глави обидва файли видаляються.

Користувач може скачати перекладений DOCX, відредагувати локально і завантажити назад кнопкою "⬆️ Завантажити відредагований" — файл перезапише поточний `chapters/{num}.docx` без списання кредитів.

### Retry логіка

Кожен API-запит:

| Ситуація | Дія |
|----------|-----|
| Перший токен не прийшов за 60s | retry, затримка 2s |
| `stop_reason: max_tokens` | збільшення: 16k → 32k → 64k |
| HTTP 429 | exponential backoff: 5s → 10s → 20s |
| HTTP 5xx / overloaded | retry через 3s |
| Більше 3 retry | кидає помилку |

---

## Налаштування

### Змінні середовища (`.env`)

```env
ANTHROPIC_API_KEY=sk-ant-...
BOT_TOKEN=...
ADMIN_TELEGRAM_ID=...
SUPPORT_GROUP_ID=...
DATA_DIR=./data
DATABASE_URL=./data/db.sqlite
```

### Промпти

Всі системні промпти знаходяться в `rules/` — можна редагувати без зміни коду:

- `translation.rules.md` — основні правила перекладу, японські реалії, honorifics
- `editor.rules.md` — правила редагування, норми української мови
- `fact-checker.rules.md` — інструкції для перевірки точності перекладу
- `context-extractor.rules.md` — формат витягу нових термінів

---

## База даних

Одна таблиця `users`. Вся інша інформація (проєкти, глави, налаштування) — у файловій системі через `config.json`.

```sql
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  telegram_id TEXT NOT NULL UNIQUE,
  credits INTEGER NOT NULL DEFAULT 10,
  regens INTEGER NOT NULL DEFAULT 10,
  banned INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
```

---

## Монетизація

- **Trial**: 10 кредитів + 10 перегенерацій при реєстрації
- **Пакет**: 60 кредитів + 10 перегенерацій
- Оплата — ручний режим через чат з адміном
- Нарахування: `/add_credits N` в топіку підтримки

---

## Адмін команди

Виконуються в топіку підтримки в `SUPPORT_GROUP_ID`. `userId` визначається автоматично з маппінгу топік → користувач.

```
/add_credits {N}  — нарахувати N пакетів (60 кредитів + 10 регенерацій)
/status           — показати баланс користувача
/ban              — заблокувати користувача
```

---

## Запуск

```bash
# Встановити залежності
npm install

# Розробка з hot reload
npm run dev

# Збірка
npm run build

# Продакшн
npm run start
```

### Deploy (pm2)

```bash
npm run build
pm2 start dist/bot/bot.js --name book-translator
pm2 save
```
