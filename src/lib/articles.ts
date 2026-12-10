import { and, desc, eq, ne, or, sql, type AnyColumn } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { articles, categories } from '@/lib/db/schema';
import { resolveByline } from '@/lib/byline';
import type { SiteId } from '@/lib/seo';

/** 해당 사이트에 공개된 기사 조건 */
export function publishedOnSite(siteId: SiteId) {
  return and(
    eq(articles.status, 'published'),
    or(eq(articles.targetSites, siteId), eq(articles.targetSites, 'both')),
  );
}

// LIKE 와일드카드(%, _)를 문자 그대로 검색하도록 이스케이프
function likePattern(term: string) {
  return `%${term.replace(/[\\%_]/g, (ch) => `\\${ch}`)}%`;
}

function likeEscaped(column: AnyColumn, term: string) {
  return sql`${column} LIKE ${likePattern(term)} ESCAPE '\\'`;
}

/** 제목·요약·본문 검색 (공백으로 구분한 모든 단어를 포함하는 기사) */
export async function searchArticles(siteId: SiteId, query: string, limit = 30) {
  const terms = query.split(/\s+/).filter(Boolean).slice(0, 5);
  if (terms.length === 0) return [];

  const db = getDb();
  return db
    .select({ article: articles, category: categories })
    .from(articles)
    .leftJoin(categories, eq(articles.categoryId, categories.id))
    .where(
      and(
        publishedOnSite(siteId),
        ...terms.map((term) =>
          or(
            likeEscaped(articles.title, term),
            likeEscaped(articles.excerpt, term),
            likeEscaped(articles.content, term),
          ),
        ),
      ),
    )
    .orderBy(desc(articles.publishedAt))
    .limit(limit);
}

/** 관련 기사: 같은 카테고리 최신순, 모자라면 전체 최신 기사로 채운다 */
export async function getRelatedArticles(
  siteId: SiteId,
  current: { id: number; categoryId: number | null },
  limit = 4,
) {
  const db = getDb();
  const base = () =>
    db
      .select({ article: articles, category: categories })
      .from(articles)
      .leftJoin(categories, eq(articles.categoryId, categories.id));

  const sameCategory = current.categoryId
    ? await base()
        .where(
          and(
            publishedOnSite(siteId),
            ne(articles.id, current.id),
            eq(articles.categoryId, current.categoryId),
          ),
        )
        .orderBy(desc(articles.publishedAt))
        .limit(limit)
    : [];

  if (sameCategory.length >= limit) return sameCategory;

  const latest = await base()
    .where(and(publishedOnSite(siteId), ne(articles.id, current.id)))
    .orderBy(desc(articles.publishedAt))
    .limit(limit * 2);

  const seen = new Set(sameCategory.map((row) => row.article.id));
  return [...sameCategory, ...latest.filter((row) => !seen.has(row.article.id))].slice(0, limit);
}

/** 기자 이름(본문 바이라인 기준)으로 기사 목록 조회 */
export async function getArticlesByReporter(siteId: SiteId, name: string, siteTitle: string) {
  const db = getDb();
  const rows = await db
    .select({ article: articles, category: categories })
    .from(articles)
    .leftJoin(categories, eq(articles.categoryId, categories.id))
    .where(and(publishedOnSite(siteId), likeEscaped(articles.content, `${name} 기자`)))
    .orderBy(desc(articles.publishedAt))
    .limit(200);

  // 본문에 이름이 언급만 된 기사는 제외하고 실제 바이라인만 남긴다
  return rows.filter((row) => resolveByline(row.article.content, siteTitle).name === `${name} 기자`);
}
