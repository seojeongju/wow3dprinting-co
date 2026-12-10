import Link from 'next/link';

interface PopularArticlesProps {
  items: Array<{ article: { id: number; title: string; slug: string } }>;
  className?: string;
}

/** 많이 본 기사 순위 목록 */
export default function PopularArticles({ items, className = '' }: PopularArticlesProps) {
  if (items.length === 0) return null;

  return (
    <section aria-labelledby="popular-articles-heading" className={className}>
      <h2 id="popular-articles-heading" className="mb-2 border-b border-foreground pb-3 text-lg font-bold text-foreground">
        많이 본 기사
      </h2>
      <ol className="flex flex-col divide-y">
        {items.map((item, index) => (
          <li key={item.article.id}>
            <Link href={`/articles/${item.article.slug}`} className="group flex items-start gap-4 py-4">
              <span aria-hidden="true" className="w-6 shrink-0 text-xl font-black leading-snug text-primary">
                {index + 1}
              </span>
              <span className="font-bold leading-snug text-foreground group-hover:underline">
                {item.article.title}
              </span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
