'use client';

import { useCallback, useEffect, useState } from 'react';
import { Link2, Loader2, Search } from 'lucide-react';

interface RelatedHit {
  id: number;
  title: string;
  slug: string;
  status?: string | null;
}

interface RelatedArticlesPanelProps {
  adminPassword?: string;
  excludeId?: number | null;
  onInsert: (html: string) => void;
}

export default function RelatedArticlesPanel({
  adminPassword = '',
  excludeId = null,
  onInsert,
}: RelatedArticlesPanelProps) {
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  const [hits, setHits] = useState<RelatedHit[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const t = setTimeout(() => setDebounced(q.trim()), 280);
    return () => clearTimeout(t);
  }, [q]);

  const search = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (adminPassword) params.set('password', adminPassword);
      params.set('status', 'published');
      params.set('limit', '12');
      params.set('page', '1');
      if (debounced) params.set('q', debounced);
      const res = await fetch(`/api/admin/articles?${params.toString()}`);
      const data = (await res.json()) as {
        success?: boolean;
        articles?: RelatedHit[];
        message?: string;
      };
      if (!res.ok || !data.success) throw new Error(data.message || '검색 실패');
      setHits((data.articles || []).filter((a) => a.id !== excludeId));
    } catch (err) {
      setError(err instanceof Error ? err.message : '검색 오류');
    } finally {
      setLoading(false);
    }
  }, [adminPassword, debounced, excludeId]);

  useEffect(() => {
    void search();
  }, [search]);

  const insertOne = (item: RelatedHit) => {
    const href = `/articles/${item.slug}`;
    onInsert(`<p><a href="${href}" rel="noopener noreferrer">${item.title}</a></p>`);
  };

  const insertSection = (item: RelatedHit) => {
    const href = `/articles/${item.slug}`;
    onInsert(
      `<h2>관련 기사</h2><p>함께 읽어볼 만한 기사: <a href="${href}" rel="noopener noreferrer">${item.title}</a></p>`,
    );
  };

  return (
    <div className="rounded-2xl border bg-white p-4 space-y-3">
      <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-muted-foreground">
        <Link2 className="w-3.5 h-3.5" />
        Internal Links
      </div>
      <p className="text-[10px] text-muted-foreground leading-relaxed">
        공개 기사를 검색해 본문에 내부 링크를 넣습니다. SEO·체류에 도움이 됩니다.
      </p>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground/50" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="제목·슬러그 검색…"
            className="w-full pl-8 pr-3 py-2 rounded-xl bg-muted/40 text-[11px] font-bold outline-none focus:ring-2 focus:ring-primary"
          />
        </div>
      </div>
      {error ? <p className="text-[10px] font-bold text-destructive">{error}</p> : null}
      {loading ? (
        <div className="flex justify-center py-6 text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" />
        </div>
      ) : (
        <ul className="space-y-2 max-h-72 overflow-y-auto">
          {hits.map((item) => (
            <li key={item.id} className="rounded-xl border p-2.5 space-y-2">
              <p className="text-[11px] font-bold line-clamp-2 leading-snug">{item.title}</p>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => insertOne(item)}
                  className="flex-1 py-1.5 rounded-lg bg-muted text-[9px] font-black hover:bg-primary hover:text-white"
                >
                  링크 추가
                </button>
                <button
                  type="button"
                  onClick={() => insertSection(item)}
                  className="flex-1 py-1.5 rounded-lg border text-[9px] font-black hover:border-primary hover:text-primary"
                >
                  + 관련 섹션
                </button>
              </div>
            </li>
          ))}
          {hits.length === 0 && (
            <p className="text-[10px] text-muted-foreground text-center py-4">결과 없음</p>
          )}
        </ul>
      )}
    </div>
  );
}
