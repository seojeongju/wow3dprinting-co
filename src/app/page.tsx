import { getDb } from '@/lib/db';
import { articles, categories } from '@/lib/db/schema';
import { and, desc, eq, count, or } from 'drizzle-orm';
import { headers } from 'next/headers';
import NewsCard from '@/components/NewsCard';
import Pagination from '@/components/Pagination';
import PopularArticles from '@/components/PopularArticles';
import { getPopularArticles } from '@/lib/article-views';
import Wow3dHomePage from '@/components/Wow3dHomePage';
import { buildContactMailto, getSiteInfo } from '@/lib/site-info';
import { buildArticleUrl, buildItemListJsonLd, getSiteContext, serializeJsonLd } from '@/lib/seo';

export const runtime = 'edge';

const ARTICLES_PER_PAGE = 12; // 주요 1 + 최신 3 + 목록 8

export async function generateMetadata({
  searchParams,
}: {
  searchParams?: Promise<{ page?: string }>;
}) {
  const headersList = await headers();
  const host = headersList.get('host') || '';
  const { baseUrl, siteTitle, siteDescription, isWow3d, ogImage } = getSiteContext(host);
  const params = searchParams ? await searchParams : {};
  const page = Math.max(1, parseInt(params.page || '1', 10) || 1);
  const canonical = page > 1 ? `${baseUrl}/?page=${page}` : baseUrl;
  const title = page > 1
    ? `${siteTitle} - ${page}페이지`
    : (isWow3d
      ? '와우3D프린팅타임즈 | 3D 프린팅 기술 인텔리전스 미디어'
      : '3D프린팅타임즈 | AI · 3D 프린팅 · 로보틱스 인텔리전스');

  return {
    title,
    description: siteDescription,
    alternates: {
      canonical,
      types: { 'application/rss+xml': `${baseUrl}/rss.xml` },
    },
    openGraph: {
      title,
      description: siteDescription,
      url: canonical,
      siteName: siteTitle,
      locale: 'ko_KR',
      type: 'website',
      images: [{ url: ogImage, width: 1200, height: 630, alt: siteTitle }],
    },
    robots: page > 1
      ? { index: false, follow: true }
      : { index: true, follow: true },
  };
}

/**
 * 사이트별 기사 조회 필터
 * - 'times': target_sites가 'times' 또는 'both'인 기사
 * - 'wow3d': target_sites가 'wow3d' 또는 'both'인 기사
 */
async function getLatestArticles(page: number = 1, siteId: 'times' | 'wow3d' = 'times') {
  try {
    const db = getDb();
    const { promoteDueScheduledArticles } = await import('@/lib/article-lifecycle');
    await promoteDueScheduledArticles(db);
    const siteFilter = siteId === 'wow3d'
      ? or(eq(articles.targetSites, 'wow3d'), eq(articles.targetSites, 'both'))
      : or(eq(articles.targetSites, 'times'), eq(articles.targetSites, 'both'));

    const results = await db
      .select({
        article: articles,
        category: categories,
      })
      .from(articles)
      .leftJoin(categories, eq(articles.categoryId, categories.id))
      .where(and(eq(articles.status, 'published'), siteFilter))
      .orderBy(desc(articles.publishedAt))
      .limit(ARTICLES_PER_PAGE)
      .offset((page - 1) * ARTICLES_PER_PAGE);

    return results;
  } catch (error) {
    console.error('Fetch Articles Error:', error);
    return [];
  }
}

async function getTotalArticlesCount(siteId: 'times' | 'wow3d' = 'times') {
  try {
    const db = getDb();
    const siteFilter = siteId === 'wow3d'
      ? or(eq(articles.targetSites, 'wow3d'), eq(articles.targetSites, 'both'))
      : or(eq(articles.targetSites, 'times'), eq(articles.targetSites, 'both'));

    const result = await db
      .select({ value: count() })
      .from(articles)
      .where(and(eq(articles.status, 'published'), siteFilter))
      .get();

    return result?.value || 0;
  } catch (error) {
    console.error('Count Articles Error:', error);
    return 0;
  }
}

export default async function Home({
  searchParams
}: {
  searchParams: Promise<{ page?: string }>
}) {
  const params = await searchParams;
  const currentPage = Math.max(1, parseInt(params.page || '1', 10) || 1);

  // host 헤더를 직접 읽어 사이트 분기 (미들웨어보다 안정적)
  const headersList = await headers();
  const host = headersList.get('host') || '';
  const siteId: 'times' | 'wow3d' =
    host.includes('wow3dprinting.com') && !host.includes('.co.kr') ? 'wow3d' : 'times';

  let latestData: Awaited<ReturnType<typeof getLatestArticles>> = [];
  let totalCount = 0;
  let dbError: string | null = null;

  try {
    [latestData, totalCount] = await Promise.all([
      getLatestArticles(currentPage, siteId),
      getTotalArticlesCount(siteId),
    ]);
  } catch (error: any) {
    console.error('Home Page Error:', error);
    dbError = error.message;
  }

  const totalPages = Math.ceil(totalCount / ARTICLES_PER_PAGE);

  const { baseUrl } = getSiteContext(host);
  const popular = currentPage === 1 ? await getPopularArticles(siteId, 5) : [];
  const itemListJsonLd = buildItemListJsonLd(
    latestData.map((item) => ({
      name: item.article.title,
      url: buildArticleUrl(baseUrl, item.article.slug),
    })),
  );

  // === 와우3D프린팅타임즈 (wow3dprinting.com) 렌더링 ===
  if (siteId === 'wow3d') {
    return (
      <>
        {latestData.length > 0 && (
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: serializeJsonLd(itemListJsonLd) }}
          />
        )}
        <Wow3dHomePage
          latestData={latestData}
          popular={popular}
          totalPages={totalPages}
          currentPage={currentPage}
          dbError={dbError}
        />
      </>
    );
  }

  // === 3D프린팅타임즈 (wow3dprinting.co.kr) 렌더링 ===
  const [heroArticle, ...remainingArticles] = latestData;
  const sideArticles = remainingArticles.slice(0, 3);
  const gridArticles = remainingArticles.slice(3);

  return (
    <div className="container mx-auto px-4 py-10 md:px-6 md:py-12 min-h-screen">
      <h1 className="sr-only">3D프린팅타임즈 — 3D 프린팅 · AI · 로보틱스 전문 뉴스</h1>
      {latestData.length > 0 && (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(itemListJsonLd) }}
        />
      )}

      {dbError && (
        <div role="alert" className="mb-8 p-5 bg-destructive/5 border border-destructive/20 text-destructive rounded-2xl">
          <p className="font-bold text-sm">기사를 불러오지 못했습니다.</p>
          <p className="text-sm opacity-80">잠시 후 다시 시도해 주세요.</p>
        </div>
      )}

      {/* 주요 기사 */}
      {heroArticle && currentPage === 1 ? (
        <section className="mb-20 grid grid-cols-1 gap-12 lg:grid-cols-12 items-start">
          <div className="lg:col-span-8 min-w-0 overflow-hidden">
            <h2 className="mb-6 border-l-4 border-primary pl-3 text-lg font-bold text-foreground">주요 기사</h2>
            <NewsCard article={{ ...heroArticle.article, category: heroArticle.category }} priority />
          </div>

          <div className="lg:col-span-4 min-w-0 lg:sticky lg:top-32">
            <h2 className="mb-2 border-b border-foreground pb-3 text-lg font-bold text-foreground">최신 기사</h2>
            <div className="flex flex-col">
              {sideArticles.map((item) => (
                <NewsCard key={item.article.id} article={{ ...item.article, category: item.category }} horizontal />
              ))}
            </div>
            <PopularArticles items={popular} className="mt-10" />
          </div>
        </section>
      ) : null}

      {/* 전체 기사 목록 */}
      {latestData.length > 0 && (
        <section className="mb-20">
          <h2 className="mb-8 border-b border-foreground pb-3 text-2xl font-bold text-foreground">
            전체 기사
            {currentPage > 1 && <span className="ml-2 text-base font-medium text-muted-foreground">{currentPage}페이지</span>}
          </h2>

          <div className="grid grid-cols-1 gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {(currentPage === 1 ? gridArticles : latestData).map((item) => (
              <NewsCard key={item.article.id} article={{ ...item.article, category: item.category }} />
            ))}
          </div>
        </section>
      )}

      {totalPages > 1 && (
        <div className="py-12 border-t flex flex-col items-center gap-5">
          <Pagination
            currentPage={currentPage}
            totalPages={totalPages}
          />
          <p className="text-sm text-muted-foreground">
            {currentPage} / {totalPages} 페이지
          </p>
        </div>
      )}

      {/* 광고·제휴 문의 */}
      <section className="my-12 rounded-2xl bg-[#0A0A0B] p-8 md:p-10 text-white flex flex-col md:flex-row gap-6 md:items-center md:justify-between">
        <div className="max-w-xl">
          <h2 className="text-xl md:text-2xl font-bold mb-2">광고 · 제휴 문의</h2>
          <p className="text-white/70 text-sm md:text-base leading-relaxed">
            3D 프린팅 · 첨단 제조 분야 독자에게 귀사의 제품과 소식을 알리세요. 보도자료와 기사 제보도 받습니다.
          </p>
        </div>
        <a href={buildContactMailto(getSiteInfo('times'))} className="shrink-0 w-fit bg-primary text-primary-foreground px-6 py-3 rounded-xl text-sm font-bold hover:opacity-90 transition-opacity">
          이메일로 문의하기
        </a>
      </section>

      {latestData.length === 0 && !dbError && (
        <div className="py-32 text-center border border-dashed rounded-2xl">
          <p className="text-muted-foreground font-medium">등록된 기사가 없습니다.</p>
        </div>
      )}
    </div>
  );
}
