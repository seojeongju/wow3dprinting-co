import { NextRequest, NextResponse } from 'next/server';
import { assertAdminOrPassword } from '@/lib/admin-auth';

export const runtime = 'edge';

const MAX_URLS = 4;
const MAX_CHARS_PER_URL = 3500;

function stripToText(html: string) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/(p|div|h[1-6]|li|br|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchArticleText(url: string) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        'User-Agent':
          'Mozilla/5.0 (compatible; Wow3DResearchBot/1.0; +https://wow3dprinting.co.kr)',
        Accept: 'text/html,application/xhtml+xml',
      },
      redirect: 'follow',
    });
    if (!res.ok) {
      return { url, ok: false as const, text: '', error: `HTTP ${res.status}` };
    }
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('text') && !contentType.includes('html')) {
      return { url, ok: false as const, text: '', error: 'HTML이 아님' };
    }
    const html = await res.text();
    const text = stripToText(html).slice(0, MAX_CHARS_PER_URL);
    if (text.length < 80) {
      return { url, ok: false as const, text: '', error: '본문 추출 실패' };
    }
    return { url, ok: true as const, text, error: '' };
  } catch (err) {
    const message = err instanceof Error ? err.message : 'fetch 실패';
    return { url, ok: false as const, text: '', error: message };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * GEO/AEO용 원문 리서치: 선택 URL에서 본문 텍스트 추출
 */
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      urls?: string[];
      password?: string;
    };

    const auth = await assertAdminOrPassword(body.password);
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: 401 });
    }

    const urls = (body.urls || [])
      .map((u) => String(u || '').trim())
      .filter((u) => /^https?:\/\//i.test(u))
      .slice(0, MAX_URLS);

    if (urls.length === 0) {
      return NextResponse.json(
        { success: false, message: '유효한 URL이 필요합니다.' },
        { status: 400 },
      );
    }

    const settled = await Promise.all(urls.map((url) => fetchArticleText(url)));
    const sources = settled.map((item) => ({
      url: item.url,
      ok: item.ok,
      text: item.text,
      error: item.error || undefined,
      chars: item.text.length,
    }));

    const context = sources
      .filter((s) => s.ok && s.text)
      .map(
        (s, i) =>
          `[원문 ${i + 1}] URL: ${s.url}\n${s.text}`,
      )
      .join('\n\n---\n\n');

    return NextResponse.json({
      success: true,
      sources,
      context,
      fetched: sources.filter((s) => s.ok).length,
      failed: sources.filter((s) => !s.ok).length,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : '리서치 중 오류';
    console.error('AI Research Error:', error);
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
