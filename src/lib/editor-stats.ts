/** TipTap HTML/텍스트 통계 — 상태바·SEO 힌트용 */

export function plainTextFromHtml(html: string) {
  return (html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function countH2(html: string) {
  return (html.match(/<h2\b/gi) || []).length;
}

export function countImagesMissingAlt(html: string) {
  const imgs = html.match(/<img\b[^>]*>/gi) || [];
  return imgs.filter((tag) => {
    const alt = tag.match(/\balt=["']([^"']*)["']/i);
    return !alt || !alt[1].trim();
  }).length;
}

export function estimateReadingMinutes(charCount: number) {
  // 한국어 기준 약 500자/분
  return Math.max(1, Math.ceil(charCount / 500));
}

export function buildEditorStats(html: string, selectedText = '') {
  const plain = plainTextFromHtml(html);
  const chars = plain.length;
  const selected = selectedText.trim().length;
  return {
    chars,
    selected,
    h2: countH2(html),
    imagesMissingAlt: countImagesMissingAlt(html),
    readingMinutes: estimateReadingMinutes(chars),
    words: plain ? plain.split(/\s+/).filter(Boolean).length : 0,
  };
}
