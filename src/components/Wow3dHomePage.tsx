import Link from 'next/link';
import Image from 'next/image';
import Pagination from '@/components/Pagination';
import type { Article, Category } from '@/lib/db/schema';
import { buildContactMailto, getSiteInfo } from '@/lib/site-info';
import { getExcerpt } from '@/lib/text-utils';

type ArticleWithCategory = {
  article: Article;
  category: Category | null;
};

interface Wow3dHomePageProps {
  latestData: ArticleWithCategory[];
  popular: Array<{ article: Article }>;
  totalPages: number;
  currentPage: number;
  dbError: string | null;
}

const THUMBNAIL_EXCLUDE = ['spacer', 'pixel', 'logo', 'icon', 'banner', 'invisible', 'dot.gif', 'loading'];

/** 대표 이미지가 없으면 본문 첫 이미지(마크다운·HTML)를 쓴다 */
function getThumbnailUrl(article: Article) {
  let rawUrl = article.thumbnailKey?.trim() || null;
  if (!rawUrl) {
    const matches = [
      ...Array.from(article.content.matchAll(/!\[.*?\]\(([^" \)]+).*?\)/g)),
      ...Array.from(article.content.matchAll(/<img\b[^>]*?\ssrc=["']([^"']+)["']/gi)),
    ];
    for (const match of matches) {
      const url = match[1]?.trim();
      if (url && !THUMBNAIL_EXCLUDE.some((keyword) => url.toLowerCase().includes(keyword))) {
        rawUrl = url;
        break;
      }
    }
  }
  if (!rawUrl) return null;
  if (rawUrl.startsWith('//')) return `https:${rawUrl}`;
  if (rawUrl.startsWith('http')) return rawUrl;
  return `/api/assets/${rawUrl}`;
}

// Edge 런타임은 UTC라 한국 시간으로 고정해 표기한다
function formatDate(date: Date) {
  const parts = new Intl.DateTimeFormat('ko-KR', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('year')}.${get('month')}.${get('day')}`;
}

function ArticleDate({ value, className = '' }: { value: Date | null; className?: string }) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return (
    <time dateTime={date.toISOString()} className={`text-sm text-muted-foreground ${className}`}>
      {formatDate(date)}
    </time>
  );
}

function CategoryLabel({ category }: { category: Category | null }) {
  if (!category?.name) return null;
  return category.slug ? (
    <Link href={`/category/${category.slug}`} className="w3-category w-fit hover:underline">
      {category.name}
    </Link>
  ) : (
    <span className="w3-category">{category.name}</span>
  );
}

function excerptOf(article: Article, maxLen: number) {
  return article.excerpt?.trim() || getExcerpt(article.content, maxLen);
}

/** 머리기사: 이미지가 아래층부터 출력되듯 나타난다 */
function LeadArticle({ item }: { item: ArticleWithCategory }) {
  const { article, category } = item;
  const href = `/articles/${article.slug}`;
  const imageUrl = getThumbnailUrl(article);

  return (
    <article className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:gap-10 lg:items-center">
      {imageUrl && (
        <Link href={href} tabIndex={-1} aria-hidden="true" className="w3-plate w3-print block aspect-[16/10] lg:col-span-7">
          <Image
            src={imageUrl}
            alt=""
            width={1280}
            height={800}
            sizes="(max-width: 1024px) 100vw, 58vw"
            priority
            unoptimized
          />
        </Link>
      )}
      <div className={`flex flex-col gap-4 ${imageUrl ? 'lg:col-span-5' : 'lg:col-span-9'}`}>
        <CategoryLabel category={category} />
        <h2 className="text-[1.75rem] md:text-4xl xl:text-[2.625rem] font-bold leading-[1.25] tracking-tight [word-break:keep-all]">
          <Link href={href} className="w3-link-title">
            {article.title}
          </Link>
        </h2>
        <p className="text-base md:text-[17px] leading-relaxed text-foreground/80 line-clamp-4">
          {excerptOf(article, 200)}
        </p>
        <ArticleDate value={article.publishedAt} />
      </div>
    </article>
  );
}

function HeadlineItem({ item }: { item: ArticleWithCategory }) {
  const { article, category } = item;
  return (
    <li className="flex flex-col gap-2 border-t-[3px] border-foreground pt-4">
      <CategoryLabel category={category} />
      <h3 className="text-lg font-bold leading-snug tracking-tight [word-break:keep-all]">
        <Link href={`/articles/${article.slug}`} className="w3-link-title">
          {article.title}
        </Link>
      </h3>
      <p className="text-[15px] leading-relaxed text-foreground/75 line-clamp-2">{excerptOf(article, 90)}</p>
      <ArticleDate value={article.publishedAt} />
    </li>
  );
}

function ArticleRow({ item }: { item: ArticleWithCategory }) {
  const { article, category } = item;
  const href = `/articles/${article.slug}`;
  const imageUrl = getThumbnailUrl(article);

  return (
    <li className="flex gap-4 border-b border-[var(--w3-line)] py-6 md:gap-6">
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <CategoryLabel category={category} />
        <h3 className="text-lg md:text-xl font-bold leading-snug tracking-tight [word-break:keep-all]">
          <Link href={href} className="w3-link-title">
            {article.title}
          </Link>
        </h3>
        <p className="hidden sm:block text-[15px] leading-relaxed text-foreground/75 line-clamp-2">
          {excerptOf(article, 130)}
        </p>
        <ArticleDate value={article.publishedAt} className="mt-auto" />
      </div>
      {imageUrl && (
        <Link href={href} tabIndex={-1} aria-hidden="true" className="w3-plate block h-[5.25rem] w-28 shrink-0 md:h-36 md:w-56">
          <Image src={imageUrl} alt="" width={448} height={288} sizes="(max-width: 768px) 112px, 224px" loading="lazy" unoptimized />
        </Link>
      )}
    </li>
  );
}

function PopularList({ items }: { items: Array<{ article: Article }> }) {
  if (items.length === 0) return null;
  return (
    <section aria-labelledby="wow3d-popular-heading">
      <h2 id="wow3d-popular-heading" className="w3-heading">많이 본 기사</h2>
      <ol className="flex flex-col divide-y divide-[var(--w3-line)]">
        {items.map((item, index) => (
          <li key={item.article.id}>
            <Link href={`/articles/${item.article.slug}`} className="flex items-baseline gap-4 py-4">
              <span aria-hidden="true" className="w3-display w-6 shrink-0 text-2xl leading-none text-primary">
                {index + 1}
              </span>
              <span className="w3-link-title font-semibold leading-snug [word-break:keep-all]">
                {item.article.title}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}

export default function Wow3dHomePage({
  latestData,
  popular,
  totalPages,
  currentPage,
  dbError,
}: Wow3dHomePageProps) {
  const siteInfo = getSiteInfo('wow3d');
  const isFirstPage = currentPage === 1;
  const lead = isFirstPage ? latestData[0] : undefined;
  const headlines = isFirstPage ? latestData.slice(1, 4) : [];
  const rest = isFirstPage ? latestData.slice(4) : latestData;

  return (
    <div className="container mx-auto min-h-screen px-4 py-8 md:px-6 md:py-12">
      <h1 className="sr-only">와우3D프린팅타임즈 — 3D 프린팅 · 적층 제조 전문 뉴스</h1>

      {dbError && (
        <div role="alert" className="mb-8 rounded-lg border border-destructive/30 bg-destructive/5 p-5 text-destructive">
          <p className="text-sm font-bold">기사를 불러오지 못했습니다.</p>
          <p className="text-sm">잠시 후 새로고침해 주세요.</p>
        </div>
      )}

      {lead && (
        <section aria-label="주요 기사" className="mb-14 md:mb-20">
          <LeadArticle item={lead} />
          {headlines.length > 0 && (
            <ul className="mt-10 grid grid-cols-1 gap-8 md:mt-14 md:grid-cols-3 md:gap-10">
              {headlines.map((item) => (
                <HeadlineItem key={item.article.id} item={item} />
              ))}
            </ul>
          )}
        </section>
      )}

      {rest.length > 0 && (
        <div className="grid grid-cols-1 gap-14 lg:grid-cols-12 lg:gap-12">
          <section aria-labelledby="wow3d-latest-heading" className="min-w-0 lg:col-span-8">
            <h2 id="wow3d-latest-heading" className="w3-heading">
              {isFirstPage ? '최신 기사' : `전체 기사 ${currentPage}페이지`}
            </h2>
            <ul>
              {rest.map((item) => (
                <ArticleRow key={item.article.id} item={item} />
              ))}
            </ul>
          </section>

          <aside className="flex min-w-0 flex-col gap-12 lg:col-span-4 lg:sticky lg:top-28 lg:self-start">
            <PopularList items={popular} />

            <section aria-labelledby="wow3d-contact-heading" className="rounded-lg bg-[var(--w3-plate)] p-6">
              <h2 id="wow3d-contact-heading" className="text-lg font-bold">기사제보 · 광고문의</h2>
              <p className="mt-2 text-[15px] leading-relaxed text-foreground/80">
                3D 프린팅 현장의 소식과 보도자료를 보내 주세요. 광고와 제휴 문의도 같은 주소로 받습니다.
              </p>
              <a href={buildContactMailto(siteInfo)} className="w3-button mt-5 w-full">
                이메일 보내기
              </a>
              <p className="mt-3 text-center text-sm text-muted-foreground">{siteInfo.email}</p>
            </section>
          </aside>
        </div>
      )}

      {latestData.length === 0 && !dbError && (
        <div className="rounded-lg border border-dashed border-[var(--w3-line)] py-28 text-center">
          <p className="font-semibold">
            {isFirstPage ? '아직 등록된 기사가 없습니다.' : '이 페이지에는 기사가 없습니다.'}
          </p>
          {!isFirstPage && (
            <Link href="/" className="mt-3 inline-block text-sm font-bold text-[var(--w3-ink-orange)] hover:underline">
              첫 페이지로 가기
            </Link>
          )}
        </div>
      )}

      {totalPages > 1 && (
        <div className="mt-14 flex flex-col items-center gap-4">
          <Pagination currentPage={currentPage} totalPages={totalPages} />
          <p className="text-sm text-muted-foreground">
            {currentPage} / {totalPages} 페이지
          </p>
        </div>
      )}

      {isFirstPage && (
        <section aria-labelledby="wow3d-about-heading" className="mt-20 grid grid-cols-1 overflow-hidden rounded-lg bg-foreground text-background md:grid-cols-12">
          <div className="relative min-h-52 md:col-span-5">
            <Image
              src="/images/wow3d-branding-hero.png"
              alt="레진 3D 프린터가 격자 구조물을 출력하는 모습"
              fill
              sizes="(max-width: 768px) 100vw, 40vw"
              loading="lazy"
              className="object-cover"
              unoptimized
            />
          </div>
          <div className="flex flex-col justify-center gap-4 p-8 md:col-span-7 md:p-12">
            <h2 id="wow3d-about-heading" className="w3-display text-2xl md:text-3xl leading-tight">
              한 층씩 쌓아 올리는 제조 현장의 기록
            </h2>
            <p className="max-w-xl text-[15px] md:text-base leading-relaxed text-background/80">
              {siteInfo.desc}
            </p>
            <Link href="/about" className="w-fit border-b-2 border-primary pb-0.5 text-[15px] font-bold hover:text-primary transition-colors">
              매체 소개 보기
            </Link>
          </div>
        </section>
      )}
    </div>
  );
}
