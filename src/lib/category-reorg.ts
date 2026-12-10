import { inArray, sql } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { articles, categories } from '@/lib/db/schema';
import { ARTICLE_CATEGORY_PLAN, CATEGORY_PLAN } from '@/lib/category-plan';

export interface CategoryChange {
  slug: string;
  name: string;
  /** 현재 이름 (없으면 새로 만든다) */
  currentName: string | null;
  /** 정리 후 이 카테고리에 들어갈 기사 수 */
  articleCount: number;
}

export interface ArticleMove {
  id: number;
  slug: string;
  title: string;
  from: string | null;
  to: string | null;
}

export interface CategoryReorgPreview {
  categories: CategoryChange[];
  moves: ArticleMove[];
  /** 이미 정리안과 같은 기사 수 */
  unchanged: number;
  /** 정리안에 없어 그대로 두는 기사 수 */
  untouched: number;
}

// D1은 쿼리당 바인딩 변수가 100개로 제한된다
const UPDATE_CHUNK = 50;

const plannedSlugByArticle = new Map(
  Object.entries(ARTICLE_CATEGORY_PLAN).map(([slug, category]) => [slug.normalize('NFC'), category]),
);

/** 정리안을 적용하면 무엇이 바뀌는지 계산한다 (DB는 건드리지 않는다) */
export async function getCategoryReorgPreview(): Promise<CategoryReorgPreview> {
  const db = getDb();
  const [currentCategories, rows] = await Promise.all([
    db.select().from(categories),
    db
      .select({ id: articles.id, slug: articles.slug, title: articles.title, categoryId: articles.categoryId })
      .from(articles),
  ]);

  const slugById = new Map(currentCategories.map((category) => [category.id, category.slug]));
  const nameBySlug = new Map(currentCategories.map((category) => [category.slug, category.name]));
  const planName = new Map(CATEGORY_PLAN.map((category) => [category.slug, category.name]));
  const labelFor = (slug: string | null) => (slug ? planName.get(slug) ?? nameBySlug.get(slug) ?? slug : null);

  const counts = new Map<string, number>();
  const moves: ArticleMove[] = [];
  let unchanged = 0;
  let untouched = 0;

  for (const row of rows) {
    const currentSlug = row.categoryId == null ? null : slugById.get(row.categoryId) ?? null;
    const planned = plannedSlugByArticle.get(row.slug.normalize('NFC'));
    const finalSlug = planned === undefined ? currentSlug : planned;
    if (finalSlug) counts.set(finalSlug, (counts.get(finalSlug) ?? 0) + 1);

    if (planned === undefined) {
      untouched++;
    } else if (planned === currentSlug) {
      unchanged++;
    } else {
      moves.push({
        id: row.id,
        slug: row.slug,
        title: row.title,
        from: currentSlug ? nameBySlug.get(currentSlug) ?? currentSlug : null,
        to: labelFor(planned),
      });
    }
  }

  return {
    categories: CATEGORY_PLAN.map((category) => ({
      slug: category.slug,
      name: category.name,
      currentName: nameBySlug.get(category.slug) ?? null,
      articleCount: counts.get(category.slug) ?? 0,
    })),
    moves,
    unchanged,
    untouched,
  };
}

/** 정리안 적용 — 카테고리를 만들거나 이름을 고치고, 기사 분류를 옮긴다. 여러 번 실행해도 결과가 같다. */
export async function applyCategoryReorg(): Promise<{ categories: number; moved: number }> {
  const db = getDb();

  for (const category of CATEGORY_PLAN) {
    await db
      .insert(categories)
      .values(category)
      .onConflictDoUpdate({
        target: categories.slug,
        set: { name: category.name, description: category.description },
      });
  }

  const currentCategories = await db.select().from(categories);
  const idBySlug = new Map(currentCategories.map((category) => [category.slug, category.id]));
  const slugById = new Map(currentCategories.map((category) => [category.id, category.slug]));

  const rows = await db
    .select({ id: articles.id, slug: articles.slug, categoryId: articles.categoryId })
    .from(articles);

  // 목표 카테고리별로 옮길 기사 id를 모은다
  const idsByTarget = new Map<number | null, number[]>();
  for (const row of rows) {
    const planned = plannedSlugByArticle.get(row.slug.normalize('NFC'));
    if (planned === undefined) continue;
    const currentSlug = row.categoryId == null ? null : slugById.get(row.categoryId) ?? null;
    if (planned === currentSlug) continue;
    const targetId = planned === null ? null : idBySlug.get(planned);
    if (targetId === undefined) continue;
    idsByTarget.set(targetId, [...(idsByTarget.get(targetId) ?? []), row.id]);
  }

  let moved = 0;
  for (const [categoryId, ids] of idsByTarget) {
    for (let start = 0; start < ids.length; start += UPDATE_CHUNK) {
      const chunk = ids.slice(start, start + UPDATE_CHUNK);
      await db
        .update(articles)
        // 분류만 바꾸는 작업이라 수정 시각(dateModified·사이트맵 lastmod)은 그대로 둔다
        .set({ categoryId, updatedAt: sql`${articles.updatedAt}` })
        .where(inArray(articles.id, chunk));
      moved += chunk.length;
    }
  }

  return { categories: CATEGORY_PLAN.length, moved };
}
