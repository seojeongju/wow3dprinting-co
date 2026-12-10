/** 줄 단위 간단 diff (외부 의존성 없음) */

export type DiffLine = {
  type: 'same' | 'add' | 'del';
  text: string;
};

function tokenizeHtmlToLines(html: string) {
  return (html || '')
    .replace(/\r\n/g, '\n')
    .replace(/></g, '>\n<')
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
}

/**
 * LCS 기반 줄 diff — 기사 본문 HTML 비교용 (수천 줄 이하)
 */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = tokenizeHtmlToLines(before);
  const b = tokenizeHtmlToLines(after);
  const n = a.length;
  const m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => Array(m + 1).fill(0));

  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }

  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ type: 'same', text: a[i] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ type: 'del', text: a[i] });
      i += 1;
    } else {
      out.push({ type: 'add', text: b[j] });
      j += 1;
    }
  }
  while (i < n) {
    out.push({ type: 'del', text: a[i] });
    i += 1;
  }
  while (j < m) {
    out.push({ type: 'add', text: b[j] });
    j += 1;
  }
  return out;
}

export function diffSummary(lines: DiffLine[]) {
  return {
    added: lines.filter((l) => l.type === 'add').length,
    removed: lines.filter((l) => l.type === 'del').length,
    same: lines.filter((l) => l.type === 'same').length,
  };
}
