import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import NewsCard from '@/components/NewsCard';
import { getArticlesByReporter } from '@/lib/articles';
import { buildReporterUrl, getSiteContext, serializeJsonLd } from '@/lib/seo';

export const runtime = 'edge';

interface PageProps {
  params: Promise<{ name: string }>;
}

// 바이라인에서 뽑는 이름과 같은 형식(한글 2~4자)만 허용
function parseReporterName(raw: string) {
  let name = raw;
  try {
    name = decodeURIComponent(raw);
  } catch {
    return null;
  }
  return /^[가-힣]{2,4}$/.test(name) ? name : null;
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const name = parseReporterName((await params).name);
  if (!name) return { title: '기자를 찾을 수 없습니다', robots: { index: false, follow: false } };

  const headersList = await headers();
  const { baseUrl, siteTitle } = getSiteContext(headersList.get('host') || '');
  const description = `${siteTitle} ${name} 기자가 작성한 기사 모음입니다.`;

  return {
    title: `${name} 기자`,
    description,
    alternates: { canonical: buildReporterUrl(baseUrl, name) },
    openGraph: {
      title: `${name} 기자 | ${siteTitle}`,
      description,
      url: buildReporterUrl(baseUrl, name),
      type: 'profile',
      siteName: siteTitle,
      locale: 'ko_KR',
    },
  };
}

export default async function ReporterPage({ params }: PageProps) {
  const name = parseReporterName((await params).name);
  if (!name) notFound();

  const headersList = await headers();
  const { baseUrl, siteTitle, siteId } = getSiteContext(headersList.get('host') || '');
  const reporterArticles = await getArticlesByReporter(siteId, name, siteTitle);
  if (reporterArticles.length === 0) notFound();

  const profileJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    url: buildReporterUrl(baseUrl, name),
    mainEntity: {
      '@type': 'Person',
      name,
      jobTitle: '기자',
      url: buildReporterUrl(baseUrl, name),
      worksFor: { '@type': 'NewsMediaOrganization', name: siteTitle, url: baseUrl },
    },
  };

  return (
    <div className="container mx-auto px-4 py-10 md:px-6 md:py-12 max-w-7xl min-h-screen">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(profileJsonLd) }}
      />

      <header className="mb-10 border-b border-foreground pb-6">
        <p className="text-sm font-bold text-muted-foreground">{siteTitle}</p>
        <h1 className="mt-1 text-3xl md:text-4xl font-black tracking-tight">{name} 기자</h1>
        <p className="mt-2 text-sm text-muted-foreground">작성 기사 {reporterArticles.length}건</p>
      </header>

      <div className="grid grid-cols-1 gap-x-8 gap-y-12 sm:grid-cols-2 lg:grid-cols-3">
        {reporterArticles.map((item) => (
          <NewsCard key={item.article.id} article={{ ...item.article, category: item.category }} />
        ))}
      </div>
    </div>
  );
}
