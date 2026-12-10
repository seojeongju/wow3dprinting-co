import Link from 'next/link';
import ServerMarkdown from '@/components/ServerMarkdown';
import { toValidDate } from '@/lib/seo';
import type { Byline } from '@/lib/byline';
import type { Article, Category } from '@/lib/db/schema';
import NewsCard from '@/components/NewsCard';
import PopularArticles from '@/components/PopularArticles';

import InteractiveArticleImage from '@/components/InteractiveArticleImage';

interface ArticleViewProps {
  article: {
    title: string;
    content: string;
    thumbnailKey?: string | null;
    publishedAt?: Date | string | number | null;
    updatedAt?: Date | string | number | null;
    status?: string | null;
  };
  category?: { name: string; slug?: string } | null;
  byline: Byline;
  siteTitle: string;
  /** 공유 링크에 쓰는 기사 절대 주소 */
  articleUrl: string;
  related?: Array<{ article: Article; category: Category | null }>;
  tags?: string[];
  popular?: Array<{ article: Article }>;
}

function resolveImageSrc(key?: string | null) {
  if (!key) return null;
  const rawUrl = key.trim();
  if (!rawUrl) return null;
  if (rawUrl.startsWith('//')) return `https:${rawUrl}`;
  if (rawUrl.startsWith('http')) return rawUrl;
  return `/api/assets/${rawUrl}`;
}

// Edge 런타임은 UTC라 한국 시간으로 고정해 표기한다
function formatKst(date: Date) {
  const parts = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('year')}.${get('month')}.${get('day')} ${get('hour')}:${get('minute')}`;
}

/**
 * 검색엔진/AI 크롤러용 서버 렌더 기사 뷰.
 * 클라이언트 에디터와 분리해 SSR 실패·noindex를 방지합니다.
 */
export default function ArticleView({ article, category, byline, siteTitle, articleUrl, related = [], tags = [], popular = [] }: ArticleViewProps) {
  const published = toValidDate(article.publishedAt);
  const updated = toValidDate(article.updatedAt);
  const showUpdated =
    !!published && !!updated && updated.getTime() - published.getTime() > 60_000;

  const imageSrc = resolveImageSrc(article.thumbnailKey);
  const categoryHref = category?.slug ? `/category/${category.slug}` : null;
  const reporterHref = byline.isPerson
    ? `/reporter/${encodeURIComponent(byline.name.replace(/\s?기자$/, ''))}`
    : null;

  const shareUrl = encodeURIComponent(articleUrl);
  const shareTitle = encodeURIComponent(article.title);
  const shareLinks = [
    { label: '페이스북', href: `https://www.facebook.com/sharer/sharer.php?u=${shareUrl}` },
    { label: 'X', href: `https://twitter.com/intent/tweet?url=${shareUrl}&text=${shareTitle}` },
    { label: '네이버', href: `https://share.naver.com/web/shareView?url=${shareUrl}&title=${shareTitle}` },
  ];

  return (
    <article className="container mx-auto px-4 md:px-6 py-10 md:py-16 max-w-3xl">
      <header className="mb-10 flex flex-col gap-5">
        <nav aria-label="현재 위치" className="text-sm text-muted-foreground">
          <ol className="flex flex-wrap items-center gap-2">
            <li>
              <Link href="/" className="hover:text-foreground hover:underline">홈</Link>
            </li>
            {category?.name ? (
              <>
                <li aria-hidden="true">›</li>
                <li>
                  {categoryHref ? (
                    <Link href={categoryHref} className="font-bold text-foreground hover:underline">
                      {category.name}
                    </Link>
                  ) : (
                    <span className="font-bold text-foreground">{category.name}</span>
                  )}
                </li>
              </>
            ) : null}
          </ol>
        </nav>

        {article.status && article.status !== 'published' ? (
          <p className="w-fit rounded-full bg-muted px-3 py-1 text-xs font-bold text-muted-foreground">
            미발행 기사 (관리자에게만 보입니다)
          </p>
        ) : null}

        <h1 className="text-3xl md:text-[2.5rem] font-black tracking-tight leading-[1.3]">
          {article.title}
        </h1>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-y py-4 text-sm text-muted-foreground">
          {reporterHref ? (
            <Link href={reporterHref} rel="author" className="font-bold text-foreground hover:underline">
              {byline.name}
            </Link>
          ) : (
            <span className="font-bold text-foreground">{byline.name}</span>
          )}
          {published ? (
            <span>
              입력 <time dateTime={published.toISOString()}>{formatKst(published)}</time>
            </span>
          ) : null}
          {showUpdated && updated ? (
            <span>
              수정 <time dateTime={updated.toISOString()}>{formatKst(updated)}</time>
            </span>
          ) : null}
        </div>
      </header>

      {imageSrc ? (
        <div className="mb-10">
          <InteractiveArticleImage
            src={imageSrc}
            alt={article.title}
            priority
          />
        </div>
      ) : null}

      <ServerMarkdown content={article.content || ''} />

      <footer className="mt-16 border-t pt-6 text-sm text-muted-foreground">
        {tags.length > 0 ? (
          <ul aria-label="태그" className="mb-5 flex flex-wrap gap-2">
            {tags.map((tag) => (
              <li key={tag}>
                <Link
                  href={`/tag/${encodeURIComponent(tag)}`}
                  rel="tag"
                  className="block rounded-full bg-muted px-3.5 py-1.5 font-medium text-foreground hover:bg-muted/70 transition-colors"
                >
                  #{tag}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <span className="mr-1 font-bold text-foreground">공유</span>
          {shareLinks.map((link) => (
            <a
              key={link.label}
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full border px-3.5 py-1.5 font-bold text-foreground hover:bg-muted transition-colors"
            >
              {link.label}
            </a>
          ))}
        </div>
        <p>저작권자 © {siteTitle}. 무단 전재 및 재배포를 금합니다.</p>
      </footer>

      {related.length > 0 ? (
        <aside aria-labelledby="related-articles-heading" className="mt-14">
          <h2 id="related-articles-heading" className="mb-2 border-b border-foreground pb-3 text-lg font-bold">
            관련 기사
          </h2>
          <div className="flex flex-col">
            {related.map((item) => (
              <NewsCard key={item.article.id} article={{ ...item.article, category: item.category }} horizontal />
            ))}
          </div>
        </aside>
      ) : null}

      <PopularArticles items={popular} className="mt-14" />
    </article>
  );
}
