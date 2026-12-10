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
