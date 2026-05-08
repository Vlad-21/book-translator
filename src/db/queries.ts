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
    username TEXT,
    credits INTEGER NOT NULL DEFAULT 5,
    regens INTEGER NOT NULL DEFAULT 2,
    banned INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )
`);

// Migrate: add username column if missing (for existing DBs)
try {
  sqlite.exec(`ALTER TABLE users ADD COLUMN username TEXT`);
} catch {
  // Column already exists — ignore
}

sqlite.exec(`
  CREATE TABLE IF NOT EXISTS processed_payments (
    invoice_id TEXT NOT NULL PRIMARY KEY,
    created_at TEXT NOT NULL
  )
`);

export type User = typeof users.$inferSelect;

export async function getUser(telegramId: string): Promise<User | undefined> {
  const result = db.select().from(users).where(eq(users.telegramId, telegramId)).all();
  return result[0];
}

export async function createUser(telegramId: string, username?: string): Promise<User> {
  const createdAt = new Date().toISOString();
  db.insert(users).values({
    telegramId,
    username: username ?? null,
    credits: 5,
    regens: 2,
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

export async function deleteUser(telegramId: string): Promise<void> {
  db.delete(users).where(eq(users.telegramId, telegramId)).run();
}

export async function getAllUsers(): Promise<User[]> {
  return db.select().from(users).all();
}

export async function getUsersCount(): Promise<number> {
  return (await getAllUsers()).length;
}

export async function isUserBanned(telegramId: string): Promise<boolean> {
  const user = await getUser(telegramId);
  return user?.banned ?? false;
}

export function isPaymentProcessed(invoiceId: string): boolean {
  return !!sqlite.prepare('SELECT invoice_id FROM processed_payments WHERE invoice_id = ?').get(invoiceId);
}

export function markPaymentProcessed(invoiceId: string): void {
  sqlite.prepare('INSERT OR IGNORE INTO processed_payments (invoice_id, created_at) VALUES (?, ?)').run(invoiceId, new Date().toISOString());
}

export async function addCreditsPackage(telegramId: string, credits: number, regens: number): Promise<User> {
  const user = await getUser(telegramId);
  if (!user) throw new Error('User not found');

  db.update(users)
    .set({ credits: user.credits + credits, regens: user.regens + regens })
    .where(eq(users.telegramId, telegramId))
    .run();

  const updated = await getUser(telegramId);
  if (!updated) throw new Error('Failed to update user');
  return updated;
}
