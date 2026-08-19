import { sqliteTable, text, integer, primaryKey, index, uniqueIndex } from "drizzle-orm/sqlite-core";

// Kept Postgres-compatible: text ids, integer unix-ms timestamps, no sqlite-only types.

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  username: text("username").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const sessions = sqliteTable("sessions", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  expiresAt: integer("expires_at").notNull(),
}, (t) => [index("sessions_user_idx").on(t.userId)]);

export const bookmarks = sqliteTable("bookmarks", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  sourceId: text("source_id").notNull(),
  mangaId: text("manga_id").notNull(),
  title: text("title").notNull(),
  cover: text("cover"),
  createdAt: integer("created_at").notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.sourceId, t.mangaId] })]);

export const readingProgress = sqliteTable("reading_progress", {
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  sourceId: text("source_id").notNull(),
  mangaId: text("manga_id").notNull(),
  mangaTitle: text("manga_title").notNull(),
  cover: text("cover"),
  chapterId: text("chapter_id").notNull(),
  chapterLabel: text("chapter_label").notNull(),
  page: integer("page").notNull().default(0),
  pageCount: integer("page_count").notNull().default(0),
  updatedAt: integer("updated_at").notNull(),
}, (t) => [primaryKey({ columns: [t.userId, t.sourceId, t.mangaId] })]);

export const history = sqliteTable("history", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  sourceId: text("source_id").notNull(),
  mangaId: text("manga_id").notNull(),
  mangaTitle: text("manga_title").notNull(),
  cover: text("cover"),
  chapterId: text("chapter_id").notNull(),
  chapterLabel: text("chapter_label").notNull(),
  readAt: integer("read_at").notNull(),
  completed: integer("completed").notNull().default(0),
}, (t) => [
  uniqueIndex("history_user_chapter_uq").on(t.userId, t.sourceId, t.chapterId),
  index("history_user_time_idx").on(t.userId, t.readAt),
]);

export const lists = sqliteTable("lists", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  description: text("description").notNull().default(""),
  isPublic: integer("is_public").notNull().default(0),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
}, (t) => [index("lists_user_idx").on(t.userId)]);

export const listItems = sqliteTable("list_items", {
  listId: text("list_id").notNull().references(() => lists.id, { onDelete: "cascade" }),
  sourceId: text("source_id").notNull(),
  mangaId: text("manga_id").notNull(),
  title: text("title").notNull(),
  cover: text("cover"),
  addedAt: integer("added_at").notNull(),
}, (t) => [primaryKey({ columns: [t.listId, t.sourceId, t.mangaId] })]);

export const comments = sqliteTable("comments", {
  id: text("id").primaryKey(),
  userId: text("user_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  targetType: text("target_type").notNull(), // 'manga' | 'chapter'
  sourceId: text("source_id").notNull(),
  targetId: text("target_id").notNull(),
  body: text("body").notNull(),
  createdAt: integer("created_at").notNull(),
}, (t) => [index("comments_target_idx").on(t.targetType, t.sourceId, t.targetId, t.createdAt)]);

export const sourceCache = sqliteTable("source_cache", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  expiresAt: integer("expires_at").notNull(),
});

export const catalog = sqliteTable("catalog", {
  sourceId: text("source_id").notNull(),
  mangaId: text("manga_id").notNull(),
  title: text("title").notNull(),
  cover: text("cover"),
  year: integer("year"),
  status: text("status"),
  type: text("type"),
  authors: text("authors").notNull().default(""), // "|"-joined
  tags: text("tags").notNull().default(""),       // "|"-joined, leading+trailing "|"
  official: integer("official").notNull().default(0),
  popularityRank: integer("popularity_rank"),
  followersRank: integer("followers_rank"),
  crawledAt: integer("crawled_at").notNull(),
}, (t) => [
  primaryKey({ columns: [t.sourceId, t.mangaId] }),
  index("catalog_pop_idx").on(t.sourceId, t.popularityRank),
  index("catalog_followers_idx").on(t.sourceId, t.followersRank),
  index("catalog_title_idx").on(t.sourceId, t.title),
]);
