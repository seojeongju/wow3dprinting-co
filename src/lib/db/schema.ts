import { sqliteTable, text, integer, primaryKey } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: text('id').primaryKey(), // ULID or UUID as text
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  name: text('name').notNull(),
  role: text('role', { enum: ['admin', 'editor', 'user'] }).default('user').notNull(),
  createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(() => new Date()),
});

export const categories = sqliteTable('categories', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  description: text('description'),
});

export const articles = sqliteTable('articles', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  title: text('title').notNull(),
  slug: text('slug').notNull().unique(),
  /** TipTap HTML 본문 (레거시 Markdown도 렌더러에서 호환) */
  content: text('content').notNull(),
  /** SEO 메타 설명 (비우면 본문 앞부분 자동) */
  excerpt: text('excerpt'),
  /** SEO/AEO 키워드 (쉼표 구분) */
  seoKeywords: text('seo_keywords'),
  categoryId: integer('category_id').references(() => categories.id),
  authorId: text('author_id').notNull().references(() => users.id),
  thumbnailKey: text('thumbnail_key'), // R2 object key
  status: text('status', {
    enum: ['draft', 'pending_review', 'scheduled', 'published'],
  }).default('draft'),
  // 게시 대상 사이트: 'times'(3D프린팅타임즈), 'wow3d'(와우3D프린팅타임즈), 'both'(동시 게시)
  targetSites: text('target_sites', { enum: ['times', 'wow3d', 'both'] }).default('both').notNull(),
  /** 예약 발행 시각 (status=scheduled) */
  scheduledAt: integer('scheduled_at', { mode: 'timestamp' }),
  /** 초판 공개 시각 — 이후 개정해도 유지 */
  publishedAt: integer('published_at', { mode: 'timestamp' }),
  /** 반려·검토 피드백 (승인 시 비움) */
  reviewNote: text('review_note'),
  updatedAt: integer('updated_at', { mode: 'timestamp' }).$onUpdate(() => new Date()),
});

/** 기사 개정 스냅샷 (최대 N개/기사, 앱에서 정리) */
export const articleVersions = sqliteTable('article_versions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  articleId: integer('article_id')
    .notNull()
    .references(() => articles.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  slug: text('slug').notNull(),
  content: text('content').notNull(),
  excerpt: text('excerpt'),
  seoKeywords: text('seo_keywords'),
  status: text('status'),
  targetSites: text('target_sites'),
  thumbnailKey: text('thumbnail_key'),
  categoryId: integer('category_id'),
  note: text('note'),
  createdAt: integer('created_at', { mode: 'timestamp' }).$defaultFn(() => new Date()),
});

/** 기사 조회수 — articles와 분리해 기사 조회 쿼리에 영향을 주지 않는다 */
export const articleViews = sqliteTable('article_views', {
  articleId: integer('article_id')
    .primaryKey()
    .references(() => articles.id, { onDelete: 'cascade' }),
  views: integer('views').notNull().default(0),
});

/** 방문 통계 — 쿠키·개인정보 없이 날짜별 페이지뷰만 집계한다 */
export const pageViews = sqliteTable(
  'page_views',
  {
    day: text('day').notNull(), // KST 기준 YYYY-MM-DD
    site: text('site', { enum: ['times', 'wow3d'] }).notNull(),
    path: text('path').notNull(),
    referrer: text('referrer').notNull().default(''), // 유입 도메인, 직접·내부 이동은 ''
    device: text('device', { enum: ['mobile', 'desktop'] }).notNull(),
    views: integer('views').notNull().default(0),
  },
  (table) => [primaryKey({ columns: [table.day, table.site, table.path, table.referrer, table.device] })],
);

export type User = typeof users.$inferSelect;
export type NewUser = typeof users.$inferInsert;
export type Article = typeof articles.$inferSelect;
export type NewArticle = typeof articles.$inferInsert;
export type Category = typeof categories.$inferSelect;
export type NewCategory = typeof categories.$inferInsert;
export type ArticleVersion = typeof articleVersions.$inferSelect;
export type NewArticleVersion = typeof articleVersions.$inferInsert;
