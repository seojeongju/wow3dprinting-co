import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { Search } from 'lucide-react';
import NewsCard from '@/components/NewsCard';
import { searchArticles } from '@/lib/articles';
import { getSiteContext } from '@/lib/seo';

export const runtime = 'edge';

const MAX_QUERY_LENGTH = 60;

interface PageProps {
  searchParams: Promise<{ q?: string | string[] }>;
}

function readQuery(raw: string | string[] | undefined) {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return (value || '').trim().slice(0, MAX_QUERY_LENGTH);
}

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const query = readQuery((await searchParams).q);
  return {
    title: query ? `'${query}' 검색 결과` : '기사 검색',
    alternates: { canonical: '/search' },
    // 검색 결과 페이지는 색인하지 않는다
    robots: { index: false, follow: true },
  };
}

export default async function SearchPage({ searchParams }: PageProps) {
  const query = readQuery((await searchParams).q);
  const headersList = await headers();
  const { siteId } = getSiteContext(headersList.get('host') || '');

  let results: Awaited<ReturnType<typeof searchArticles>> = [];
  let failed = false;
  if (query) {
    try {
      results = await searchArticles(siteId, query);
    } catch (error) {
      console.error('Search Error:', error);
      failed = true;
    }
  }

  return (
    <div className="container mx-auto px-4 py-10 md:px-6 md:py-12 max-w-7xl min-h-screen">
      <h1 className="mb-6 text-3xl font-black tracking-tight">기사 검색</h1>

      <form action="/search" method="get" role="search" className="mb-10 flex max-w-xl gap-2">
        <label htmlFor="search-page-input" className="sr-only">검색어</label>
        <input
          id="search-page-input"
          type="search"
          name="q"
          defaultValue={query}
          maxLength={MAX_QUERY_LENGTH}
          placeholder="검색어를 입력하세요"
          className="h-12 min-w-0 flex-1 rounded-xl border bg-background px-4 text-base outline-none focus:border-foreground"
        />
        <button type="submit" className="flex h-12 shrink-0 items-center gap-2 rounded-xl bg-foreground px-5 text-sm font-bold text-background hover:opacity-90">
          <Search className="h-4 w-4" />
          검색
        </button>
      </form>

      {failed ? (
        <p role="alert" className="text-destructive">검색 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.</p>
      ) : !query ? (
        <p className="text-muted-foreground">제목과 본문에서 기사를 찾습니다.</p>
      ) : results.length === 0 ? (
        <p className="text-muted-foreground">
          <strong className="text-foreground">&lsquo;{query}&rsquo;</strong>에 대한 검색 결과가 없습니다.
        </p>
      ) : (
        <>
          <p className="mb-8 text-sm text-muted-foreground">
            <strong className="text-foreground">&lsquo;{query}&rsquo;</strong> 검색 결과 {results.length}건
            {results.length >= 30 ? ' (최신 30건만 표시)' : ''}
          </p>
          <div className="grid grid-cols-1 gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
            {results.map((item) => (
              <NewsCard key={item.article.id} article={{ ...item.article, category: item.category }} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
