/** 기사 발행·승인 상태 */
export const ARTICLE_STATUSES = ['draft', 'pending_review', 'scheduled', 'published'] as const;
export type ArticleStatus = (typeof ARTICLE_STATUSES)[number];

export function parseArticleStatus(raw: string | null | undefined): ArticleStatus {
  if (raw === 'published' || raw === 'scheduled' || raw === 'draft' || raw === 'pending_review') {
    return raw;
  }
  return 'draft';
}

export function articleStatusLabel(status: string | null | undefined): string {
  switch (status) {
    case 'published':
      return '공개';
    case 'scheduled':
      return '예약';
    case 'pending_review':
      return '검토중';
    case 'draft':
      return '임시';
    default:
      return status || '임시';
  }
}

export function articleStatusBadgeClass(status: string | null | undefined): string {
  switch (status) {
    case 'published':
      return 'bg-green-50 text-green-600';
    case 'scheduled':
      return 'bg-blue-50 text-blue-600';
    case 'pending_review':
      return 'bg-violet-50 text-violet-700';
    default:
      return 'bg-orange-50 text-orange-600';
  }
}

/** 목록 필터: 미공개 큐 (임시·검토·예약) */
export function isQueueStatus(status: string) {
  return status === 'draft' || status === 'pending_review' || status === 'scheduled';
}

/** 공개·예약 가능 여부 (admin / 마스터 비밀번호) */
export function canPublishRole(role: 'admin' | 'editor' | null | undefined) {
  return role === 'admin';
}

/**
 * 편집자는 공개·예약을 '새로' 걸 수 없다.
 * 이미 공개/예약인 기사의 상태 유지(핫픽스)는 허용한다.
 */
export function assertPublishPermission(
  role: 'admin' | 'editor',
  nextStatus: ArticleStatus,
  previousStatus?: string | null,
): { ok: true } | { ok: false; message: string } {
  if (role === 'admin') return { ok: true };
  if (nextStatus !== 'published' && nextStatus !== 'scheduled') return { ok: true };
  if (previousStatus === nextStatus) return { ok: true };
  return {
    ok: false,
    message: '편집자는 공개·예약을 할 수 없습니다. 「검토 요청」 후 관리자 승인을 받으세요.',
  };
}
