import { randomBytes } from "node:crypto";
import { eq } from "drizzle-orm";
import type { Db } from "../db/client.js";
import { sessions, users } from "../db/schema.js";

export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const COOKIE = "sid";

export function createSession(db: Db, userId: string) {
  const id = randomBytes(32).toString("base64url");
  const expiresAt = Date.now() + SESSION_TTL_MS;
  db.insert(sessions).values({ id, userId, expiresAt }).run();
  return { id, expiresAt };
}

export function validateSession(db: Db, id: string) {
  const row = db.select({ session: sessions, user: users }).from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId)).where(eq(sessions.id, id)).get();
  if (!row) return null;
  if (row.session.expiresAt < Date.now()) { db.delete(sessions).where(eq(sessions.id, id)).run(); return null; }
  if (row.session.expiresAt - Date.now() < SESSION_TTL_MS / 2) {
    db.update(sessions).set({ expiresAt: Date.now() + SESSION_TTL_MS }).where(eq(sessions.id, id)).run();
  }
  return { id: row.user.id, email: row.user.email, username: row.user.username };
}

export function destroySession(db: Db, id: string) {
  db.delete(sessions).where(eq(sessions.id, id)).run();
}
