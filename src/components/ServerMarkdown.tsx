import ArticleContentContainer from '@/components/ArticleContentContainer';
import { sanitizeArticleHtml } from '@/lib/sanitize-html';

interface ServerMarkdownProps {
  content: string;
}

function looksLikeHtml(content: string) {
  return /<\/?(p|div|h[1-6]|ul|ol|li|table|img|figure|section|article|span|br)\b/i.test(
    content,
  );
}

function escapeHtml(text: string) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Edge/SSR 안전한 경량 마크다운 → HTML (hooks/react-markdown 미사용) */
function markdownToHtml(markdown: string) {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const html: string[] = [];
  let inList = false;

  const flushList = () => {
    if (inList) {
      html.push("</ul>");
      inList = false;
    }
  };

  const inline = (text: string) => {
    let out = escapeHtml(text);
    out = out.replace(
      /!\[([^\]]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g,
      '<img src="$2" alt="$1" loading="lazy" style="max-width:100%;height:auto;display:block;margin:2rem auto" />',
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
    if (!line.trim()) {
      flushList();
      continue;
    }

    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      flushList();
      const level = heading[1].length;
      html.push(`<h${level}>${inline(heading[2])}</h${level}>`);
      continue;
    }

    if (/^[-*]\s+/.test(line)) {
      if (!inList) {
        html.push("<ul>");
        inList = true;
      }
      html.push(`<li>${inline(line.replace(/^[-*]\s+/, ""))}</li>`);
      continue;
    }

    flushList();
    html.push(`<p>${inline(line)}</p>`);
  }

  flushList();
  return html.join("\n");
}

/**
 * 서버 전용 본문 렌더러.
 * react-markdown(hooks)을 쓰지 않아 Edge 빌드/SSR이 안정적입니다.
 */
export default function ServerMarkdown({ content }: ServerMarkdownProps) {
  const value = content || "";
  const html = sanitizeArticleHtml(
    looksLikeHtml(value) ? value : markdownToHtml(value),
  );

  return (
    <ArticleContentContainer>
      <div
        className="prose prose-lg prose-zinc max-w-none w-full min-w-0 overflow-x-hidden prose-headings:font-bold prose-headings:tracking-tight prose-a:underline-offset-4 prose-img:rounded-xl [&_img]:max-w-full [&_img]:h-auto [&_img]:mx-auto [&_img]:my-8 [&_iframe]:max-w-full"
        dangerouslySetInnerHTML={{ __html: html }}
      />
    </ArticleContentContainer>
  );
}
