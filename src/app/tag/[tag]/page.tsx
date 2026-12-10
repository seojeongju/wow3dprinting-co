import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import NewsCard from '@/components/NewsCard';
import { getArticlesByTag } from '@/lib/articles';
import { buildArticleUrl, buildItemListJsonLd, buildTagUrl, getSiteContext, serializeJsonLd } from '@/lib/seo';

export const runtime = 'edge';

// 기사 수가 적은 태그 페이지는 검색엔진에 얇은 페이지로 보이므로 색인하지 않는다
const MIN_ARTICLES_TO_INDEX = 3;

interface PageProps {
  params: Promise<{ tag: string }>;
}

function parseTag(raw: string) {
  let tag = raw;
  try {
    tag = decodeURIComponent(raw);
  } catch {
    return null;
  }
  tag = tag.trim();
  return tag.length > 0 && tag.length <= 40 ? tag : null;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const tag = parseTag((await params).tag);
  if (!tag) return { title: '태그를 찾을 수 없습니다', robots: { index: false, follow: false } };

  const headersList = await headers();
  const { baseUrl, siteTitle, siteId } = getSiteContext(headersList.get('host') || '');
  const tagArticles = await getArticlesByTag(siteId, tag).catch(() => []);
  const description = `${siteTitle}의 '${tag}' 관련 기사 모음입니다.`;

  return {
    title: `#${tag} 관련 기사`,
    description,
    alternates: { canonical: buildTagUrl(baseUrl, tag) },
    robots: { index: tagArticles.length >= MIN_ARTICLES_TO_INDEX, follow: true },
    openGraph: {
      title: `#${tag} 관련 기사 | ${siteTitle}`,
      description,
      url: buildTagUrl(baseUrl, tag),
      type: 'website',
      siteName: siteTitle,
      locale: 'ko_KR',
    },
  };
}

export default async function TagPage({ params }: PageProps) {
  const tag = parseTag((await params).tag);
  if (!tag) notFound();

  const headersList = await headers();
  const { baseUrl, siteTitle, siteId } = getSiteContext(headersList.get('host') || '');
  const tagArticles = await getArticlesByTag(siteId, tag);
  if (tagArticles.length === 0) notFound();

  const itemListJsonLd = buildItemListJsonLd(
    tagArticles.map((item) => ({
      name: item.article.title,
      url: buildArticleUrl(baseUrl, item.article.slug),
    })),
  );

  return (
    <div className="container mx-auto px-4 py-10 md:px-6 md:py-12 max-w-7xl min-h-screen">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(itemListJsonLd) }}
      />

      <header className="mb-10 border-b border-foreground pb-6">
        <p className="text-sm font-bold text-muted-foreground">{siteTitle} 태그</p>
        <h1 className="mt-1 text-3xl md:text-4xl font-black tracking-tight">#{tag}</h1>
        <p className="mt-2 text-sm text-muted-foreground">관련 기사 {tagArticles.length}건</p>
      </header>

      <div className="grid grid-cols-1 gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
        {tagArticles.map((item) => (
          <NewsCard key={item.article.id} article={{ ...item.article, category: item.category }} />
        ))}
      </div>
    </div>
  );
}
