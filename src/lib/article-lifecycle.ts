import { and, eq, lte, sql } from 'drizzle-orm';
import type { getDb } from '@/lib/db';
import { articleVersions, articles } from '@/lib/db/schema';
import { notifyArticlePublished } from '@/lib/indexnow';

type Db = ReturnType<typeof getDb>;

const MAX_VERSIONS_PER_ARTICLE = 20;

/**
 * 예약 시각이 지난 scheduled 기사를 published로 승격.
 * Pages에는 네이티브 cron이 없어 공개/관리 API 진입 시 + cron 엔드포인트에서 호출.
 */
export async function promoteDueScheduledArticles(db: Db, now = new Date()) {
  const due = await db
    .select({
      id: articles.id,
      scheduledAt: articles.scheduledAt,
      slug: articles.slug,
      targetSites: articles.targetSites,
    })
    .from(articles)
    .where(
      and(
        eq(articles.status, 'scheduled'),
        lte(articles.scheduledAt, now),
      ),
    )
    .all();

  if (due.length === 0) return { promoted: 0 };

  let promoted = 0;
  for (const row of due) {
    await db
      .update(articles)
      .set({
        status: 'published',
        publishedAt: row.scheduledAt || now,
        scheduledAt: null,
        updatedAt: now,
      })
      .where(eq(articles.id, row.id))
      .run();
    notifyArticlePublished({ slug: row.slug, status: 'published', targetSites: row.targetSites });
    promoted += 1;
  }
  return { promoted };
}

/** 수정 직전 스냅샷 저장 (개정 이력) */
export async function saveArticleVersion(
  db: Db,
  article: {
    id: number;
    title: string;
    slug: string;
    content: string;
    excerpt?: string | null;
    seoKeywords?: string | null;
    status?: string | null;
    targetSites?: string | null;
    thumbnailKey?: string | null;
    categoryId?: number | null;
  },
  note = '자동 스냅샷',
) {
  await db
    .insert(articleVersions)
    .values({
      articleId: article.id,
      title: article.title,
      slug: article.slug,
      content: article.content,
      excerpt: article.excerpt ?? null,
      seoKeywords: article.seoKeywords ?? null,
      status: article.status ?? null,
      targetSites: article.targetSites ?? null,
      thumbnailKey: article.thumbnailKey ?? null,
      categoryId: article.categoryId ?? null,
      note,
      createdAt: new Date(),
    })
    .run();

  // 오래된 버전 정리
  const versions = await db
    .select({ id: articleVersions.id })
    .from(articleVersions)
    .where(eq(articleVersions.articleId, article.id))
    .orderBy(sql`${articleVersions.id} DESC`)
    .all();

  if (versions.length > MAX_VERSIONS_PER_ARTICLE) {
    const dropIds = versions.slice(MAX_VERSIONS_PER_ARTICLE).map((v) => v.id);
    for (const id of dropIds) {
      await db.delete(articleVersions).where(eq(articleVersions.id, id)).run();
    }
  }
}

/** 본문 HTML에서 /api/assets/... 또는 R2 키 추출 */
export function extractAssetKeysFromHtml(html: string, currentThumbnailKey?: string | null) {
  const keys = new Set<string>();
  if (currentThumbnailKey && !currentThumbnailKey.startsWith('http')) {
    keys.add(currentThumbnailKey);
  }

  const patterns = [
    /\/api\/assets\/([^"'?\s>]+)/gi,
    /src=["']([^"']+)["']/gi,
  ];

  for (const re of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null) {
      let key = decodeURIComponent(m[1] || '');
      if (key.startsWith('/api/assets/')) {
        key = key.slice('/api/assets/'.length);
      }
      if (!key || key.startsWith('http') || key.startsWith('data:') || key.startsWith('blob:')) {
        continue;
      }
      // youtube 등 외부는 스킵
      if (key.includes('youtube') || key.includes('youtu.be')) continue;
      keys.add(key);
    }
  }

  return [...keys];
}
