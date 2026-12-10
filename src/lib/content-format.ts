/**
 * 본문 포맷 통일 유틸 (SEO/AEO/GEO)
 * - TipTap 저장: HTML
 * - AI 생성: Markdown → HTML 변환 후 주입
 */

export function looksLikeHtml(content: string) {
  return /<\/?(p|div|h[1-6]|ul|ol|li|table|img|figure|section|article|span|br)\b/i.test(
    content || "",
  );
}

function escapeHtml(text: string) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Edge 안전한 경량 Markdown → HTML */
export function markdownToHtml(markdown: string) {
  const lines = (markdown || "").replace(/\r\n/g, "\n").split("\n");
  const html: string[] = [];
  let inList: "ul" | "ol" | null = null;
  let inQuote = false;

  const flushList = () => {
    if (inList) {
      html.push(`</${inList}>`);
      inList = null;
    }
  };

  const flushQuote = () => {
    if (inQuote) {
      html.push("</blockquote>");
      inQuote = false;
    }
  };

  const inline = (text: string) => {
    let out = escapeHtml(text);
    out = out.replace(
      /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g,
      '<img src="$2" alt="$1" loading="lazy" />',
    );
    out = out.replace(
      /\[([^\]]+)\]\(([^)\s]+)\)/g,
      '<a href="$2" rel="noopener noreferrer">$1</a>',
    );
    out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    out = out.replace(/\*([^*]+)\*/g, "<em>$1</em>");
    out = out.replace(/`([^`]+)`/g, "<code>$1</code>");
    return out;
  };

  for (const raw of lines) {
    const line = raw.trimEnd();
    const trimmed = line.trim();

    if (!trimmed) {
      flushList();
      flushQuote();
      continue;
    }

    const heading = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      flushList();
      flushQuote();
      const level = heading[1].length;
      html.push(`<h${level}>${inline(heading[2])}</h${level}>`);
      continue;
    }

    if (/^>\s?/.test(trimmed)) {
      flushList();
      if (!inQuote) {
        html.push("<blockquote>");
        inQuote = true;
      }
      html.push(`<p>${inline(trimmed.replace(/^>\s?/, ""))}</p>`);
      continue;
    }

    if (/^[-*]\s+/.test(trimmed)) {
      flushQuote();
      if (inList !== "ul") {
        flushList();
        html.push("<ul>");
        inList = "ul";
      }
      html.push(`<li>${inline(trimmed.replace(/^[-*]\s+/, ""))}</li>`);
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      flushQuote();
      if (inList !== "ol") {
        flushList();
        html.push("<ol>");
        inList = "ol";
      }
      html.push(`<li>${inline(trimmed.replace(/^\d+\.\s+/, ""))}</li>`);
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flushList();
      flushQuote();
      html.push("<hr />");
      continue;
    }

    flushList();
    flushQuote();
    html.push(`<p>${inline(trimmed)}</p>`);
  }

  flushList();
  flushQuote();
  return html.join("\n");
}

/** AI/문서 추출물을 TipTap용 HTML로 정규화 */
export function ensureHtmlContent(content: string) {
  const value = (content || "").trim();
  if (!value) return "";
  if (looksLikeHtml(value)) return value;
  return markdownToHtml(value);
}

/** 본문에서 SEO용 excerpt 자동 생성 (160자) */
export function autoExcerptFromContent(content: string, maxLen = 160) {
  const plain = (content || "")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/!\[[^\]]*\]\([^)]+\)/g, " ")
    .replace(/\[[^\]]*\]\([^)]+\)/g, "$1")
    .replace(/[#*`>_~]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (plain.length <= maxLen) return plain;
  return `${plain.slice(0, maxLen - 1).trim()}…`;
}

/** 쉼표 구분 키워드 정규화 */
export function normalizeKeywords(raw: string | string[] | null | undefined) {
  if (!raw) return [];
  const list = Array.isArray(raw) ? raw : raw.split(/[,，、]/);
  return list
    .map((k) => k.trim())
    .filter(Boolean)
    .slice(0, 12);
}

/** SEO 친화 영문 슬러그 (한글은 제거하고 영문·숫자만) */
export function toSeoSlug(input: string) {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9가-힣\s-]/g, "")
    .replace(/[가-힣]+/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 80);
}
