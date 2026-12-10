import { getRequestContext } from '@cloudflare/next-on-pages';
import { AUTH_COOKIE_NAME } from '@/lib/auth_edge';
import { isCountableView } from '@/lib/article-views';
import { normalizeReferrer, normalizeTrackedPath, recordPageView } from '@/lib/page-views';
import { getSiteContext } from '@/lib/seo';

export const runtime = 'edge';

const done = () => new Response(null, { status: 204 });

function isSameOrigin(origin: string | null, host: string) {
  if (!origin) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** 방문 통계 수집: 브라우저가 페이지를 열 때마다 한 번 호출한다 (쿠키·IP 저장 없음) */
export async function POST(request: Request) {
  const headers = request.headers;
  const host = headers.get('host') || '';

  // 다른 사이트에서 보낸 요청, 크롤러, 로그인한 운영자는 세지 않는다
  if (!isSameOrigin(headers.get('origin'), host)) return done();
  if (!isCountableView(headers)) return done();
  if ((headers.get('cookie') || '').includes(`${AUTH_COOKIE_NAME}=`)) return done();

  const body = (await request.json().catch(() => null)) as { path?: unknown; referrer?: unknown } | null;
  const path = normalizeTrackedPath(body?.path);
  if (!path) return done();

  const work = recordPageView({
    site: getSiteContext(host).siteId,
    path,
    referrer: normalizeReferrer(body?.referrer),
    device: /Mobi|Android|iPhone|iPad/i.test(headers.get('user-agent') || '') ? 'mobile' : 'desktop',
  }).catch((error) => {
    console.error('Page view record failed:', error);
  });

  try {
    getRequestContext().ctx.waitUntil(work);
  } catch {
    await work;
  }
  return done();
}
