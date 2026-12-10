'use client';

import { useCallback, useEffect, useState } from 'react';
import { History, Loader2, RotateCcw } from 'lucide-react';

interface VersionRow {
  id: number;
  title: string;
  slug: string;
  excerpt?: string | null;
  status?: string | null;
  note?: string | null;
  createdAt?: string | Date | null;
}

interface ArticleVersionsPanelProps {
  articleId: number | null;
  adminPassword?: string;
  onRestored: (article: {
    title: string;
    slug: string;
    content: string;
    excerpt?: string | null;
    seoKeywords?: string | null;
    status?: string | null;
    thumbnailKey?: string | null;
    categoryId?: number | null;
  }) => void;
}

function formatWhen(value?: string | Date | null) {
  if (!value) return '-';
  const d = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleString('ko-KR');
}

export default function ArticleVersionsPanel({
  articleId,
  adminPassword = '',
  onRestored,
}: ArticleVersionsPanelProps) {
  const [versions, setVersions] = useState<VersionRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!articleId) {
      setVersions([]);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const q = adminPassword ? `?password=${encodeURIComponent(adminPassword)}` : '';
      const res = await fetch(`/api/admin/articles/${articleId}/versions${q}`);
      const data = (await res.json()) as { success?: boolean; versions?: VersionRow[]; message?: string };
      if (!res.ok || !data.success) throw new Error(data.message || '버전 목록 실패');
      setVersions(data.versions || []);
    } catch (err) {
      setError(err instanceof Error ? err.message : '버전 조회 오류');
    } finally {
      setLoading(false);
    }
  }, [adminPassword, articleId]);

  useEffect(() => {
    void load();
  }, [load]);

  const restore = async (versionId: number) => {
    if (!articleId) return;
    if (!confirm('이 버전으로 복원할까요? 현재 내용은 스냅샷으로 먼저 저장됩니다.')) return;
    setBusyId(versionId);
    setError('');
    try {
      const res = await fetch(`/api/admin/articles/${articleId}/versions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ versionId, password: adminPassword || undefined }),
      });
      const data = (await res.json()) as {
        success?: boolean;
        article?: ArticleVersionsPanelProps['onRestored'] extends (a: infer A) => void ? A : never;
        message?: string;
      };
      if (!res.ok || !data.success || !data.article) {
        throw new Error(data.message || '복원 실패');
      }
      onRestored(data.article);
      await load();
      alert('이전 버전으로 복원했습니다.');
    } catch (err) {
      setError(err instanceof Error ? err.message : '복원 오류');
    } finally {
      setBusyId(null);
    }
  };

  if (!articleId) {
    return (
      <div className="rounded-2xl border border-dashed p-4 text-[10px] text-muted-foreground font-bold text-center">
        저장된 기사를 열면 개정 이력이 표시됩니다.
      </div>
    );
  }

  return (
    <div className="rounded-2xl border bg-white p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-muted-foreground">
          <History className="w-3.5 h-3.5" />
          Versions
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="text-[9px] font-black text-primary hover:underline"
        >
          새로고침
        </button>
      </div>

      {error ? (
        <p className="text-[10px] font-bold text-destructive whitespace-pre-wrap">{error}</p>
      ) : null}

      {loading ? (
        <div className="flex items-center justify-center py-6 text-muted-foreground">
          <Loader2 className="w-4 h-4 animate-spin" />
        </div>
      ) : versions.length === 0 ? (
        <p className="text-[10px] text-muted-foreground text-center py-4">아직 스냅샷이 없습니다.</p>
      ) : (
        <ul className="space-y-2 max-h-64 overflow-y-auto">
          {versions.map((v) => (
            <li key={v.id} className="rounded-xl border p-3 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs font-bold line-clamp-1">{v.title}</p>
                  <p className="text-[9px] text-muted-foreground mt-0.5">
                    {formatWhen(v.createdAt)} · {v.note || '스냅샷'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyId === v.id}
                  onClick={() => void restore(v.id)}
                  className="shrink-0 flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-muted text-[9px] font-black hover:bg-primary hover:text-white disabled:opacity-50"
                >
                  {busyId === v.id ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <RotateCcw className="w-3 h-3" />
                  )}
                  복원
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
