'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { GitCompare, History, Loader2, RotateCcw, X } from 'lucide-react';
import { diffLines, diffSummary } from '@/lib/simple-diff';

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
  /** 현재 에디터 본문 — diff 기준 */
  currentContent?: string;
  currentTitle?: string;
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
  currentContent = '',
  currentTitle = '',
  onRestored,
}: ArticleVersionsPanelProps) {
  const [versions, setVersions] = useState<VersionRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [diffLoading, setDiffLoading] = useState(false);
  const [error, setError] = useState('');
  const [diffOpen, setDiffOpen] = useState<{
    versionId: number;
    title: string;
    content: string;
  } | null>(null);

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

  const openDiff = async (versionId: number) => {
    if (!articleId) return;
    setDiffLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      params.set('versionId', String(versionId));
      if (adminPassword) params.set('password', adminPassword);
      const res = await fetch(`/api/admin/articles/${articleId}/versions?${params.toString()}`);
      const data = (await res.json()) as {
        success?: boolean;
        version?: { id: number; title: string; content: string };
        message?: string;
      };
      if (!res.ok || !data.success || !data.version) {
        throw new Error(data.message || 'diff 로드 실패');
      }
      setDiffOpen({
        versionId: data.version.id,
        title: data.version.title,
        content: data.version.content,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'diff 오류');
    } finally {
      setDiffLoading(false);
    }
  };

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
      setDiffOpen(null);
      await load();
      alert('이전 버전으로 복원했습니다.');
    } catch (err) {
      setError(err instanceof Error ? err.message : '복원 오류');
    } finally {
      setBusyId(null);
    }
  };

  const diff = useMemo(() => {
    if (!diffOpen) return null;
    const lines = diffLines(diffOpen.content, currentContent || '');
    return { lines, summary: diffSummary(lines) };
  }, [diffOpen, currentContent]);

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
              <div className="min-w-0">
                <p className="text-xs font-bold line-clamp-1">{v.title}</p>
                <p className="text-[9px] text-muted-foreground mt-0.5">
                  {formatWhen(v.createdAt)} · {v.note || '스냅샷'}
                </p>
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  disabled={diffLoading}
                  onClick={() => void openDiff(v.id)}
                  className="flex-1 flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg border text-[9px] font-black hover:border-primary hover:text-primary disabled:opacity-50"
                >
                  {diffLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <GitCompare className="w-3 h-3" />}
                  Diff
                </button>
                <button
                  type="button"
                  disabled={busyId === v.id}
                  onClick={() => void restore(v.id)}
                  className="flex-1 flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-lg bg-muted text-[9px] font-black hover:bg-primary hover:text-white disabled:opacity-50"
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

      {diffOpen && diff && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-3xl max-h-[85vh] rounded-3xl bg-white border shadow-2xl flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-sm font-black tracking-tight">버전 Diff</h3>
                <p className="text-[10px] text-muted-foreground mt-1 line-clamp-2">
                  스냅샷: {diffOpen.title}
                  {currentTitle ? ` → 현재: ${currentTitle}` : ''}
                </p>
                <p className="text-[10px] font-bold mt-1">
                  <span className="text-red-600">-{diff.summary.removed}</span>
                  {' · '}
                  <span className="text-emerald-600">+{diff.summary.added}</span>
                  {' · '}
                  <span className="text-muted-foreground">={diff.summary.same}</span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDiffOpen(null)}
                className="p-2 rounded-xl hover:bg-muted"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 font-mono text-[10px] leading-relaxed space-y-0.5 bg-zinc-50">
              {diff.lines.slice(0, 400).map((line, i) => (
                <div
                  key={i}
                  className={`px-2 py-0.5 rounded ${
                    line.type === 'add'
                      ? 'bg-emerald-100 text-emerald-900'
                      : line.type === 'del'
                        ? 'bg-red-100 text-red-900'
                        : 'text-zinc-500'
                  }`}
                >
                  <span className="opacity-50 mr-2 select-none">
                    {line.type === 'add' ? '+' : line.type === 'del' ? '-' : ' '}
                  </span>
                  {line.text.slice(0, 240)}
                </div>
              ))}
              {diff.lines.length > 400 && (
                <p className="text-muted-foreground pt-2">… {diff.lines.length - 400}줄 더 있음</p>
              )}
            </div>
            <div className="px-5 py-3 border-t flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setDiffOpen(null)}
                className="px-4 py-2 rounded-xl border text-[10px] font-black"
              >
                닫기
              </button>
              <button
                type="button"
                disabled={busyId === diffOpen.versionId}
                onClick={() => void restore(diffOpen.versionId)}
                className="px-4 py-2 rounded-xl bg-primary text-white text-[10px] font-black disabled:opacity-50"
              >
                이 버전으로 복원
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
