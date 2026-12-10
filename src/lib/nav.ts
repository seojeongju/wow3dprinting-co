import { cache } from 'react';
import { and, count, desc, eq, or } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { articles, categories } from '@/lib/db/schema';
import type { SiteId } from '@/lib/seo';

export interface NavCategory {
  name: string;
  slug: string;
  articleCount: number;
}

/**
 * 해당 사이트에 공개 기사가 1건 이상 있는 카테고리 목록.
 * 헤더·푸터가 같은 요청에서 함께 쓰므로 cache()로 쿼리를 한 번만 실행한다.
 */
export const getNavCategories = cache(async (siteId: SiteId): Promise<NavCategory[]> => {
  try {
    const db = getDb();
    const siteFilter = or(eq(articles.targetSites, siteId), eq(articles.targetSites, 'both'));
    const articleCount = count(articles.id);
    return await db
      .select({ name: categories.name, slug: categories.slug, articleCount })
      .from(categories)
      .innerJoin(articles, eq(articles.categoryId, categories.id))
      .where(and(eq(articles.status, 'published'), siteFilter))
      .groupBy(categories.id)
      .orderBy(desc(articleCount));
  } catch (error) {
    console.error('Nav Categories Fetch Error:', error);
    return [];
  }
});
