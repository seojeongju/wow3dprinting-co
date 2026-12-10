// TipTap YouTube 확장이 만드는 임베드만 iframe 허용
const ALLOWED_IFRAME_SRC = /^https:\/\/(www\.)?(youtube\.com|youtube-nocookie\.com)\/embed\//i;

/**
 * 기사 본문 HTML의 실행 가능한 요소 제거 (Edge 런타임용, DOM 없이 동작).
 * 본문은 관리자만 작성하므로 저장형 XSS에 대한 2차 방어선이다.
 */
export function sanitizeArticleHtml(html: string): string {
  if (!html) return '';

  return html
    .replace(/<(script|style|object|embed|form|link|meta|base)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<\/?(script|style|object|embed|form|link|meta|base)\b[^>]*>/gi, '')
    .replace(/<iframe\b[^>]*>(?:[\s\S]*?<\/iframe\s*>)?/gi, (tag) => {
      const src = tag.match(/\ssrc\s*=\s*["']([^"']*)["']/i)?.[1] ?? '';
      return ALLOWED_IFRAME_SRC.test(src) ? tag : '';
    })
    .replace(/\s+on[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\s(href|src|xlink:href|formaction)\s*=\s*(["']?)\s*(?:javascript|vbscript|data:text\/html)[^"'\s>]*\2/gi, '');
}
