import { and, desc, eq, gte, inArray, ne, sql } from 'drizzle-orm';
import { getDb } from '@/lib/db';
import { articles, pageViews } from '@/lib/db/schema';
import type { SiteId } from '@/lib/seo';

const OWN_HOSTS = ['wow3dprinting.co.kr', 'wow3dprinting.com'];
const MAX_PATH_LENGTH = 200;

/** KST 기준 날짜(YYYY-MM-DD). offsetDays만큼 과거로 옮길 수 있다. */
export function kstDay(offsetDays = 0) {
  const kst = new Date(Date.now() + 9 * 60 * 60 * 1000 - offsetDays * 24 * 60 * 60 * 1000);
  return kst.toISOString().slice(0, 10);
}

/** 집계할 경로만 통과시킨다 (관리자·API·정적 파일 제외, 쿼리스트링 제거) */
export function normalizeTrackedPath(raw: unknown) {
  if (typeof raw !== 'string' || !raw.startsWith('/') || raw.startsWith('//')) return null;
  let path = raw.split(/[?#]/)[0];
  try {
    path = decodeURIComponent(path);
  } catch {
    return null;
  }
  if (path.length > MAX_PATH_LENGTH) return null;
  if (/^\/(admin|api|_next)(\/|$)/.test(path) || /\.[a-z0-9]{2,5}$/i.test(path)) return null;
  return path;
}

/** 유입 도메인만 남긴다. 직접 접속·사이트 내부 이동은 빈 문자열. */
export function normalizeReferrer(raw: unknown) {
  if (typeof raw !== 'string' || !raw) return '';
  try {
    const host = new URL(raw).hostname.toLowerCase().replace(/^www\./, '');
    if (!host || OWN_HOSTS.some((own) => host === own || host.endsWith(`.${own}`))) return '';
    return host.slice(0, 80);
  } catch {
    return '';
  }
}

export async function recordPageView(row: {
  site: SiteId;
  path: string;
  referrer: string;
  device: 'mobile' | 'desktop';
}) {
  const db = getDb();
  const upsert = () =>
    db
      .insert(pageViews)
      .values({ ...row, day: kstDay(), views: 1 })
      .onConflictDoUpdate({
        target: [pageViews.day, pageViews.site, pageViews.path, pageViews.referrer, pageViews.device],
        set: { views: sql`${pageViews.views} + 1` },
      })
      .run();

  try {
    await upsert();
  } catch {
    // 테이블이 아직 없으면 한 번 만들고 다시 시도한다 (0007_page_views.sql과 동일)
    await db.run(sql`CREATE TABLE IF NOT EXISTS page_views (
      day text NOT NULL,
      site text NOT NULL,
      path text NOT NULL,
      referrer text NOT NULL DEFAULT '',
      device text NOT NULL,
      views integer NOT NULL DEFAULT 0,
      PRIMARY KEY (day, site, path, referrer, device)
    )`);
    await upsert();
  }
}

export type PageViewStats = {
  daily: Array<{ day: string; views: number }>;
  topPages: Array<{ site: SiteId; path: string; views: number; title: string | null }>;
  referrers: Array<{ referrer: string; views: number }>;
  devices: Array<{ device: string; views: number }>;
};

/** 최근 days일(오늘 포함) 통계. 테이블이 없거나 실패하면 null. */
export async function getPageViewStats(days: number, site: SiteId | 'all'): Promise<PageViewStats | null> {
  try {
    const db = getDb();
    const total = sql<number>`sum(${pageViews.views})`;
    const scope = and(
      gte(pageViews.day, kstDay(days - 1)),
      site === 'all' ? undefined : eq(pageViews.site, site),
    );

    const [dailyRows, pageRows, referrers, devices] = await Promise.all([
      db.select({ day: pageViews.day, views: total }).from(pageViews).where(scope).groupBy(pageViews.day),
      db
        .select({ site: pageViews.site, path: pageViews.path, views: total })
        .from(pageViews)
        .where(scope)
        .groupBy(pageViews.site, pageViews.path)
        .orderBy(desc(total))
        .limit(15),
      db
        .select({ referrer: pageViews.referrer, views: total })
        .from(pageViews)
        .where(and(scope, ne(pageViews.referrer, '')))
        .groupBy(pageViews.referrer)
        .orderBy(desc(total))
        .limit(10),
      db.select({ device: pageViews.device, views: total }).from(pageViews).where(scope).groupBy(pageViews.device),
    ]);

    // 데이터가 없는 날도 0으로 채워 날짜 축을 고르게 만든다
    const byDay = new Map(dailyRows.map((row) => [row.day, Number(row.views)]));
    const daily = Array.from({ length: days }, (_, index) => {
      const day = kstDay(days - 1 - index);
      return { day, views: byDay.get(day) ?? 0 };
    });

    const slugs = pageRows
      .map((row) => row.path.match(/^\/articles\/(.+)$/)?.[1])
      .filter((slug): slug is string => !!slug);
    const titleRows = slugs.length
      ? await db.select({ slug: articles.slug, title: articles.title }).from(articles).where(inArray(articles.slug, slugs))
      : [];
    const titles = new Map(titleRows.map((row) => [row.slug, row.title]));

    return {
      daily,
      topPages: pageRows.map((row) => ({
        ...row,
        views: Number(row.views),
        title: titles.get(row.path.replace(/^\/articles\//, '')) ?? null,
      })),
      referrers: referrers.map((row) => ({ ...row, views: Number(row.views) })),
      devices: devices.map((row) => ({ ...row, views: Number(row.views) })),
    };
  } catch (error) {
    console.error('Page view stats failed:', error);
    return null;
  }
}
