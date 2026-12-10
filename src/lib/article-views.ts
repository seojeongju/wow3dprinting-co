import { and, desc, eq, gte, ne, sql } from 'drizzle-orm';
import { getRequestContext } from '@cloudflare/next-on-pages';
import { getDb } from '@/lib/db';
import { articles, articleViews, categories } from '@/lib/db/schema';
import { publishedOnSite } from '@/lib/articles';
import type { SiteId } from '@/lib/seo';

const BOT_UA = /bot|crawl|spider|slurp|yeti|daum|preview|fetch|monitor|headless|lighthouse|curl|wget|python|scrapy|httpclient/i;

/** 많이 본 기사 집계 대상 기간 */
const POPULAR_WINDOW_DAYS = 90;

/** 사람이 연 조회로 볼 수 있는 요청인지 (크롤러·프리페치 제외) */
export function isCountableView(requestHeaders: Headers) {
  const userAgent = requestHeaders.get('user-agent') || '';
  if (!userAgent || BOT_UA.test(userAgent)) return false;
  if (requestHeaders.get('next-router-prefetch') || requestHeaders.get('purpose') === 'prefetch') {
    return false;
  }
  return true;
}

async function increment(articleId: number) {
  const db = getDb();
  const upsert = () =>
    db
      .insert(articleViews)
      .values({ articleId, views: 1 })
      .onConflictDoUpdate({
        target: articleViews.articleId,
        set: { views: sql`${articleViews.views} + 1` },
      })
      .run();

  try {
    await upsert();
  } catch {
    // 테이블이 아직 없으면 한 번 만들고 다시 시도한다 (0006_article_views.sql과 동일)
    await db.run(sql`CREATE TABLE IF NOT EXISTS article_views (
      article_id integer PRIMARY KEY NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
      views integer NOT NULL DEFAULT 0
    )`);
    await upsert();
  }
}

/** 조회수 +1. 페이지 응답을 늦추지 않도록 백그라운드로 기록한다. */
export function recordArticleView(articleId: number) {
  const work = increment(articleId).catch((error) => {
    console.error('Article view record failed:', error);
  });
  try {
    getRequestContext().ctx.waitUntil(work);
  } catch {
    void work;
  }
}

/** 최근 공개 기사 중 조회수 상위. 집계가 없거나 실패하면 빈 배열. */
export async function getPopularArticles(siteId: SiteId, limit = 5, excludeId?: number) {
  try {
    const since = new Date(Date.now() - POPULAR_WINDOW_DAYS * 24 * 60 * 60 * 1000);
    return await getDb()
      .select({ article: articles, category: categories, views: articleViews.views })
      .from(articleViews)
      .innerJoin(articles, eq(articleViews.articleId, articles.id))
      .leftJoin(categories, eq(articles.categoryId, categories.id))
      .where(
        and(
          publishedOnSite(siteId),
          gte(articles.publishedAt, since),
          excludeId ? ne(articles.id, excludeId) : undefined,
        ),
      )
      .orderBy(desc(articleViews.views), desc(articles.publishedAt))
      .limit(limit);
  } catch {
    return [];
  }
}
