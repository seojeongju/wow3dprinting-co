import { getRequestContext } from '@cloudflare/next-on-pages';
import { buildArticleUrl, CANONICAL_SITE_ID } from '@/lib/seo';

/**
 * IndexNow: 기사 공개·수정 즉시 검색엔진(네이버·Bing 등)에 URL을 알린다.
 * 키는 공개 값이며 public/<키>.txt 로 두 도메인 루트에서 제공된다.
 */
const INDEXNOW_KEY = '168ff4b9ded06824e165541c03eb076f';

const ENDPOINTS = [
  'https://api.indexnow.org/indexnow',
  'https://searchadvisor.naver.com/indexnow',
];

const SITE_HOSTS = {
  times: 'wow3dprinting.co.kr',
  wow3d: 'wow3dprinting.com',
} as const;

async function submit(host: string, urlList: string[]) {
  const body = JSON.stringify({
    host,
    key: INDEXNOW_KEY,
    keyLocation: `https://${host}/${INDEXNOW_KEY}.txt`,
    urlList,
  });
  await Promise.allSettled(
    ENDPOINTS.map((endpoint) =>
      fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json; charset=utf-8' },
        body,
        signal: AbortSignal.timeout(4000),
      }),
    ),
  );
}

/** 공개 상태 기사만 통보한다. 실패해도 발행 흐름에는 영향을 주지 않는다. */
export function notifyArticlePublished(article: {
  slug?: string | null;
  status?: string | null;
  targetSites?: string | null;
}) {
  if (article.status !== 'published' || !article.slug) return;
  const slug = article.slug;

  // 동시 게시 기사는 대표 도메인(.co.kr) 주소만 알린다
  const sites = (Object.keys(SITE_HOSTS) as Array<keyof typeof SITE_HOSTS>).filter((siteId) =>
    article.targetSites === 'both' ? siteId === CANONICAL_SITE_ID : article.targetSites === siteId,
  );
  const work = Promise.allSettled(
    sites.map((siteId) => {
      const host = SITE_HOSTS[siteId];
      return submit(host, [buildArticleUrl(`https://${host}`, slug)]);
    }),
  );

  // 응답을 기다리게 하지 않고 백그라운드로 보낸다
  try {
    getRequestContext().ctx.waitUntil(work);
  } catch {
    void work;
  }
}
