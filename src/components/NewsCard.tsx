import Link from 'next/link';
import Image from 'next/image';
import { format } from 'date-fns';
import { Article, Category } from '@/lib/db/schema';
import { Clock, ArrowRight } from 'lucide-react';
import { getExcerpt } from '@/lib/text-utils';

interface NewsCardProps {
  article: Article & { category: Category | null };
  priority?: boolean;
  compact?: boolean;
  horizontal?: boolean;
}

export default function NewsCard({ article, priority, compact, horizontal }: NewsCardProps) {
  const extractValidThumbnail = (content: string) => {
    // 본문 첫 이미지: 레거시 마크다운 ![]() 과 TipTap HTML <img src> 모두 지원
    const matches = [
      ...Array.from(content.matchAll(/!\[.*?\]\(([^" \)]+).*?\)/g)),
      ...Array.from(content.matchAll(/<img\b[^>]*?\ssrc=["']([^"']+)["']/gi)),
    ];
    const excludeKeywords = ['spacer', 'pixel', 'logo', 'icon', 'banner', 'invisible', 'dot.gif', 'loading'];

    for (const match of matches) {
      let url = match[1]?.trim();
      if (!url) continue;
      const isInvalid = excludeKeywords.some(kw => url.toLowerCase().includes(kw));
      if (!isInvalid) return url;
    }
    return null;
  };

  const fallbackImage = extractValidThumbnail(article.content);
  
  const getProcessedImageUrl = (key: string | null, fallback: string | null) => {
    let rawUrl = key || fallback;
    if (!rawUrl) return null;
    rawUrl = rawUrl.trim();
    if (rawUrl.startsWith('//')) return `https:${rawUrl}`;
    if (rawUrl.startsWith('http')) return rawUrl;
    return `/api/assets/${rawUrl}`;
  };

  const imageUrl = getProcessedImageUrl(article.thumbnailKey, fallbackImage);

  const excerpt = article.excerpt?.trim() || getExcerpt(article.content, 120);
  const dateLabel = article.publishedAt ? format(new Date(article.publishedAt), 'yyyy.MM.dd') : null;

  if (horizontal) {
    return (
      <div className="group flex gap-4 py-4 border-b border-muted transition-all min-w-0">
        {imageUrl && (
          <Link href={`/articles/${article.slug}`} className="block w-24 h-24 shrink-0 overflow-hidden rounded-xl bg-muted">
            <Image src={imageUrl} alt={article.title} width={96} height={96} className="w-full h-full object-contain transition-transform duration-500 group-hover:scale-105" unoptimized />
          </Link>
        )}
        <div className="flex flex-col justify-center gap-1.5 min-w-0 flex-1">
          {article.category?.name && (
            <span className="text-xs font-bold text-muted-foreground">{article.category.name}</span>
          )}
          <Link href={`/articles/${article.slug}`}>
            <h3 className="text-base font-bold leading-snug tracking-tight group-hover:underline line-clamp-2">
              {article.title}
            </h3>
          </Link>
          {dateLabel && (
            <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <Clock className="w-3 h-3" />
              <time dateTime={new Date(article.publishedAt!).toISOString()}>{dateLabel}</time>
            </div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className={`group relative flex flex-col gap-5 min-w-0 ${priority ? 'lg:gap-8' : 'gap-4'} transition-all`}>
      {imageUrl && (
        <Link href={`/articles/${article.slug}`} className="block w-full max-w-full overflow-hidden rounded-[2rem] shadow-2xl shadow-primary/5 bg-muted">
          {priority ? (
            <div className="relative w-full overflow-hidden">
              <Image
                src={imageUrl}
                alt={article.title}
                width={1600}
                height={900}
                sizes="(max-width: 1024px) 100vw, 66vw"
                className="w-full h-auto max-h-[min(70vh,720px)] object-contain"
                priority
                unoptimized
              />
            </div>
          ) : (
            <div className="aspect-video bg-muted relative overflow-hidden">
              <Image
                src={imageUrl}
                alt={article.title}
                fill
                sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 25vw"
                className="object-contain"
                unoptimized
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/40 to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-8">
                <span className="text-white text-sm font-bold flex items-center gap-2">
                  기사 보기 <ArrowRight className="w-4 h-4" />
                </span>
              </div>
            </div>
          )}
        </Link>
      )}
      
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          {article.category?.name && (
            <span className="px-2.5 py-1 bg-muted text-foreground font-bold rounded-full">
              {article.category.name}
            </span>
          )}
          {dateLabel && <time dateTime={new Date(article.publishedAt!).toISOString()}>{dateLabel}</time>}
        </div>

        <Link href={`/articles/${article.slug}`}>
          <h3 className={`${priority ? 'text-3xl md:text-4xl lg:text-5xl leading-[1.2]' : 'text-xl leading-snug'} font-black tracking-tight group-hover:underline decoration-2 underline-offset-4`}>
            {article.title}
          </h3>
        </Link>

        {!compact && (
          <p className={`text-foreground/80 leading-relaxed ${priority ? 'text-lg lg:max-w-3xl line-clamp-4' : 'text-[15px] line-clamp-3'}`}>
            {excerpt}
          </p>
        )}

        {priority && (
          <Link href={`/articles/${article.slug}`} className="mt-2 w-fit flex items-center gap-2 text-sm font-bold text-foreground hover:underline">
            기사 전문 보기
            <ArrowRight className="w-4 h-4" />
          </Link>
        )}
      </div>
    </div>
  );
}
