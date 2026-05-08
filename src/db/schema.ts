import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  telegramId: text('telegram_id').notNull().unique(),
  username: text('username'),
  credits: integer('credits').notNull().default(5),
  regens: integer('regens').notNull().default(2),
  banned: integer('banned', { mode: 'boolean' }).notNull().default(false),
  createdAt: text('created_at').notNull(),
});
