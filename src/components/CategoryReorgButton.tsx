'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';

/** 카테고리 정리안 적용 버튼 (/admin/categories) */
export default function CategoryReorgButton({ moveCount }: { moveCount: number }) {
  const router = useRouter();
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleApply = async () => {
    setError('');
    setSuccess('');
    setSubmitting(true);
    try {
      const res = await fetch('/api/admin/maintenance/categories', { method: 'POST' });
      const data = (await res.json().catch(() => ({}))) as { message?: string; moved?: number };
      if (!res.ok) {
        setError(data.message || '카테고리를 정리하지 못했습니다.');
        return;
      }
      setSuccess(`카테고리를 정리했습니다. 기사 ${data.moved ?? 0}건의 분류를 옮겼습니다.`);
      router.refresh();
    } catch {
      setError('네트워크 오류로 적용하지 못했습니다. 다시 시도해 주세요.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        onClick={handleApply}
        disabled={submitting}
        className="flex h-12 w-fit items-center justify-center gap-2 rounded-lg bg-foreground px-6 text-base font-bold text-background transition-opacity hover:opacity-90 disabled:opacity-60"
      >
        {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
        {moveCount > 0 ? `정리안 적용 (기사 ${moveCount}건 이동)` : '카테고리 이름만 적용'}
      </button>
      {error ? <p role="alert" className="text-sm font-bold text-destructive">{error}</p> : null}
      {success ? <p role="status" className="text-sm font-bold text-foreground">{success}</p> : null}
    </div>
  );
}
