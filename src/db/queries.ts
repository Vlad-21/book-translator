import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { eq } from 'drizzle-orm';
import { users } from './schema.js';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';

dotenv.config();

const databaseUrl = process.env.DATABASE_URL ?? './data/db.sqlite';

fs.mkdirSync(path.dirname(databaseUrl), { recursive: true });

const sqlite = new Database(databaseUrl);
export const db = drizzle(sqlite);

// Ensure table exists
sqlite.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    telegram_id TEXT NOT NULL UNIQUE,
    credits INTEGER NOT NULL DEFAULT 10,
    regens INTEGER NOT NULL DEFAULT 10,
    banned INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )
`);

export type User = typeof users.$inferSelect;

export async function getUser(telegramId: string): Promise<User | undefined> {
  const result = db.select().from(users).where(eq(users.telegramId, telegramId)).all();
  return result[0];
}

export async function createUser(telegramId: string): Promise<User> {
  const createdAt = new Date().toISOString();
  db.insert(users).values({
    telegramId,
    credits: 10,
    regens: 10,
    banned: false,
    createdAt,
  }).run();

  const user = await getUser(telegramId);
  if (!user) throw new Error('Failed to create user');
  return user;
}

export async function updateCredits(telegramId: string, credits: number): Promise<void> {
  db.update(users).set({ credits }).where(eq(users.telegramId, telegramId)).run();
}

export async function updateRegens(telegramId: string, regens: number): Promise<void> {
  db.update(users).set({ regens }).where(eq(users.telegramId, telegramId)).run();
}

export async function banUser(telegramId: string): Promise<void> {
  db.update(users).set({ banned: true }).where(eq(users.telegramId, telegramId)).run();
}

export async function isUserBanned(telegramId: string): Promise<boolean> {
  const user = await getUser(telegramId);
  return user?.banned ?? false;
}

export async function addCreditsPackage(telegramId: string, packages: number): Promise<User> {
  const user = await getUser(telegramId);
  if (!user) throw new Error('User not found');

  const newCredits = user.credits + packages * 60;
  const newRegens = user.regens + packages * 10;

  db.update(users)
    .set({ credits: newCredits, regens: newRegens })
    .where(eq(users.telegramId, telegramId))
    .run();

  const updated = await getUser(telegramId);
  if (!updated) throw new Error('Failed to update user');
  return updated;
}
