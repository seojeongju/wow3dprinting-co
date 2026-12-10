import { looksLikeHtml } from '@/lib/content-format';

export type ChecklistSeverity = 'ok' | 'warn' | 'fail';

export interface ChecklistItem {
  id: string;
  label: string;
  severity: ChecklistSeverity;
  detail: string;
}

function stripHtml(html: string) {
  return (html || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function countH2(content: string) {
  if (looksLikeHtml(content)) {
    return (content.match(/<h2\b[^>]*>/gi) || []).length;
  }
  return (content.match(/^##\s+.+$/gm) || []).length;
}

function hasQuestionH2(content: string) {
  if (looksLikeHtml(content)) {
    return /<h2\b[^>]*>[^<]*\?[^<]*<\/h2>/i.test(content);
  }
  return /^##\s+.+\?/m.test(content);
}

function countInternalLinks(content: string) {
  const hrefs = content.match(/href=["']([^"']+)["']/gi) || [];
  const md = content.match(/\[[^\]]+\]\(([^)\s]+)\)/g) || [];
  const all = [...hrefs, ...md].join('\n');
  const internal = (all.match(/\/articles\/|wow3dprinting\.(co\.kr|com)/gi) || []).length;
  return internal;
}

function countCitationLinks(content: string) {
  if (looksLikeHtml(content)) {
    return (content.match(/<a\b[^>]*href=["']https?:\/\//gi) || []).length;
  }
  return (content.match(/\]\(https?:\/\//g) || []).length;
}

function hasReferencesSection(content: string) {
  if (looksLikeHtml(content)) {
    return /<h2\b[^>]*>[^<]*(참고|자료|출처|reference)[^<]*<\/h2>/i.test(content);
  }
  return /^##\s+.*(참고|자료|출처|reference)/im.test(content);
}

/** 작성/생성 직후 SEO·AEO·GEO 체크리스트 */
export function buildArticleChecklist(input: {
  title?: string;
  excerpt?: string;
  keywords?: string;
  content?: string;
}): ChecklistItem[] {
  const title = (input.title || '').trim();
  const excerpt = (input.excerpt || '').trim();
  const keywords = (input.keywords || '').trim();
  const content = input.content || '';
  const plain = looksLikeHtml(content) ? stripHtml(content) : content.replace(/[#>*`_\-\[\]]/g, ' ');
  const h2 = countH2(content);
  const items: ChecklistItem[] = [];

  // 제목
  if (!title) {
    items.push({ id: 'title', label: '제목', severity: 'fail', detail: '제목이 비어 있습니다.' });
  } else if (title.length < 12) {
    items.push({ id: 'title', label: '제목', severity: 'warn', detail: `너무 짧음 (${title.length}자). 정보 밀도를 높이세요.` });
  } else if (title.length > 48) {
    items.push({ id: 'title', label: '제목', severity: 'warn', detail: `다소 김 (${title.length}자). 검색 스니펫에서 잘릴 수 있습니다.` });
  } else {
    items.push({ id: 'title', label: '제목', severity: 'ok', detail: `${title.length}자 — 적정 범위` });
  }

  // excerpt
  if (!excerpt) {
    items.push({ id: 'excerpt', label: '메타 설명', severity: 'warn', detail: '비어 있으면 본문 앞부분으로 자동 생성됩니다.' });
  } else if (excerpt.length < 80) {
    items.push({ id: 'excerpt', label: '메타 설명', severity: 'warn', detail: `${excerpt.length}자 — 120~155자 권장` });
  } else if (excerpt.length > 160) {
    items.push({ id: 'excerpt', label: '메타 설명', severity: 'warn', detail: `${excerpt.length}자 — 검색에서 잘릴 수 있음` });
  } else {
    items.push({ id: 'excerpt', label: '메타 설명', severity: 'ok', detail: `${excerpt.length}자` });
  }

  // keywords
  const kwCount = keywords ? keywords.split(/[,，]/).map((k) => k.trim()).filter(Boolean).length : 0;
  if (kwCount === 0) {
    items.push({ id: 'keywords', label: '키워드', severity: 'warn', detail: 'SEO 키워드가 없습니다.' });
  } else if (kwCount < 3) {
    items.push({ id: 'keywords', label: '키워드', severity: 'warn', detail: `${kwCount}개 — 5~8개 권장` });
  } else {
    items.push({ id: 'keywords', label: '키워드', severity: 'ok', detail: `${kwCount}개` });
  }

  // H2
  if (h2 === 0) {
    items.push({ id: 'h2', label: 'H2 소제목', severity: 'fail', detail: '소제목이 없습니다. AEO/가독성에 불리합니다.' });
  } else if (h2 === 1) {
    items.push({ id: 'h2', label: 'H2 소제목', severity: 'warn', detail: '1개 — 2개 이상 권장' });
  } else {
    items.push({ id: 'h2', label: 'H2 소제목', severity: 'ok', detail: `${h2}개` });
  }

  // 질문형 H2 (FAQ)
  if (hasQuestionH2(content)) {
    items.push({ id: 'faq-h2', label: '질문형 H2 (FAQ)', severity: 'ok', detail: 'FAQ/AEO 추출 가능' });
  } else {
    items.push({
      id: 'faq-h2',
      label: '질문형 H2 (FAQ)',
      severity: 'warn',
      detail: '끝에 ?가 있는 H2를 1개 이상 두면 FAQ JSON-LD에 반영됩니다.',
    });
  }

  // 본문 길이
  const chars = plain.length;
  if (chars < 200) {
    items.push({ id: 'length', label: '본문 분량', severity: 'fail', detail: `${chars}자 — 너무 짧음` });
  } else if (chars < 400) {
    items.push({ id: 'length', label: '본문 분량', severity: 'warn', detail: `${chars}자 — 단신 수준` });
  } else {
    items.push({ id: 'length', label: '본문 분량', severity: 'ok', detail: `약 ${chars}자` });
  }

  // 인용/참고
  const cites = countCitationLinks(content);
  if (hasReferencesSection(content) || cites >= 2) {
    items.push({
      id: 'citations',
      label: '출처·참고 링크',
      severity: 'ok',
      detail: hasReferencesSection(content) ? `참고 섹션 + 외부링크 ${cites}` : `외부링크 ${cites}`,
    });
  } else if (cites === 1) {
    items.push({ id: 'citations', label: '출처·참고 링크', severity: 'warn', detail: '링크 1개 — 2개 이상 권장' });
  } else {
    items.push({ id: 'citations', label: '출처·참고 링크', severity: 'warn', detail: 'GEO용 출처 링크가 없습니다.' });
  }

  // 내부링크
  const internal = countInternalLinks(content);
  if (internal > 0) {
    items.push({ id: 'internal', label: '내부 링크', severity: 'ok', detail: `${internal}개` });
  } else {
    items.push({
      id: 'internal',
      label: '내부 링크',
      severity: 'warn',
      detail: '/articles/... 관련 기사 링크를 추가하면 체류·SEO에 도움이 됩니다.',
    });
  }

  // HowTo
  const hasHowTo =
    /방법|하는\s*법|절차|가이드/i.test(content) &&
    (/<ol[\s\S]*?<li/i.test(content) || /\n\s*1\.\s+/.test(content));
  if (hasHowTo) {
    items.push({ id: 'howto', label: 'HowTo 블록', severity: 'ok', detail: '단계형 가이드 감지' });
  } else {
    items.push({
      id: 'howto',
      label: 'HowTo 블록',
      severity: 'ok',
      detail: '선택 사항 — 에디터 HowTo 버튼으로 삽입 가능',
    });
  }

  // 이미지 alt / 캡션 (멀티모달·접근성)
  const imgTags = looksLikeHtml(content) ? content.match(/<img\b[^>]*>/gi) || [] : [];
  if (imgTags.length > 0) {
    const missingAlt = imgTags.filter((tag) => {
      const m = tag.match(/\balt\s*=\s*("([^"]*)"|'([^']*)')/i);
      const alt = m ? (m[2] ?? m[3] ?? '') : '';
      return !alt.trim();
    }).length;
    const captions = (content.match(/<figcaption\b[^>]*>[\s\S]*?<\/figcaption>/gi) || []).length;
    if (missingAlt > 0) {
      items.push({
        id: 'img-alt',
        label: '이미지 alt',
        severity: 'warn',
        detail: `${imgTags.length}장 중 alt 없음 ${missingAlt}장 — SEO·접근성에 불리합니다.`,
      });
    } else {
      items.push({
        id: 'img-alt',
        label: '이미지 alt',
        severity: 'ok',
        detail: `${imgTags.length}장 모두 alt 있음`,
      });
    }
    if (captions === 0 && imgTags.length >= 2) {
      items.push({
        id: 'img-caption',
        label: '이미지 캡션',
        severity: 'warn',
        detail: '증거·도표 이미지에는 figure 캡션을 권장합니다.',
      });
    } else if (captions > 0) {
      items.push({
        id: 'img-caption',
        label: '이미지 캡션',
        severity: 'ok',
        detail: `figcaption ${captions}개`,
      });
    }
  }

  // 숫자 과다 (환각 힌트)
  const numberHits = (plain.match(/\d[\d,.]*\s*(%|억|만|개|대|원|달러|mm|cm)?/g) || []).length;
  if (numberHits > 12) {
    items.push({
      id: 'numbers',
      label: '수치·고유명사',
      severity: 'warn',
      detail: `수치 패턴 ${numberHits}회 — 원문과 대조 검증을 권장합니다.`,
    });
  } else {
    items.push({
      id: 'numbers',
      label: '수치·고유명사',
      severity: 'ok',
      detail: numberHits === 0 ? '수치 적음' : `수치 패턴 ${numberHits}회`,
    });
  }

  return items;
}

export function checklistScore(items: ChecklistItem[]) {
  const fail = items.filter((i) => i.severity === 'fail').length;
  const warn = items.filter((i) => i.severity === 'warn').length;
  const ok = items.filter((i) => i.severity === 'ok').length;
  return { fail, warn, ok, total: items.length };
}

/** 공개·예약 전에 반드시 고쳐야 하는 fail 항목 */
export function getBlockingChecklistFailures(input: {
  title?: string;
  excerpt?: string;
  keywords?: string;
  content?: string;
}) {
  return buildArticleChecklist(input).filter((item) => item.severity === 'fail');
}

export function formatChecklistBlockMessage(failures: ChecklistItem[]) {
  if (failures.length === 0) return '';
  const lines = failures.map((f) => `· ${f.label}: ${f.detail}`).join('\n');
  return `발행 전 체크리스트 실패 ${failures.length}건\n${lines}`;
}
