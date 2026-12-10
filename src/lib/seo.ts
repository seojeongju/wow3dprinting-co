/**
 * SEO / AEO 공통 유틸
 * - 도메인별 사이트 컨텍스트
 * - 구조화 데이터(JSON-LD)
 * - URL / XML 헬퍼
 */

export type SiteId = "times" | "wow3d";

export function getSiteContext(host: string) {
  const domain = host.split(":")[0].toLowerCase();
  const isWow3d =
    domain === "wow3dprinting.com" || domain.endsWith(".wow3dprinting.com");

  return {
    isWow3d,
    siteId: (isWow3d ? "wow3d" : "times") as SiteId,
    siteTitle: isWow3d ? "와우3D프린팅타임즈" : "3D프린팅타임즈",
    siteDescription: isWow3d
      ? "국내 유일 프리미엄 3D 프린팅 전문 미디어. 최첨단 3D 프린팅 기술, 산업 동향, 장비 리뷰 및 제조 인텔리전스를 제공합니다."
      : "첨단 제조 기술, 머신러닝 혁신, AI·3D 프린팅·로보틱스 최신 트렌드를 가장 먼저 전달하는 국내 최고의 기술 미디어입니다.",
    baseUrl: isWow3d
      ? "https://wow3dprinting.com"
      : "https://wow3dprinting.co.kr",
    ogImage: isWow3d
      ? "https://wow3dprinting.com/og-image.png"
      : "https://wow3dprinting.co.kr/og-image-times.png",
    alternateBaseUrl: isWow3d
      ? "https://wow3dprinting.co.kr"
      : "https://wow3dprinting.com",
  };
}

/** 두 사이트에 함께 실리는 기사의 대표(canonical) 도메인 */
export const CANONICAL_SITE_ID: SiteId = "times";
export const CANONICAL_BASE_URL = "https://wow3dprinting.co.kr";

/** 동시 게시 기사는 .co.kr 주소를, 한 사이트 전용 기사는 자기 주소를 대표로 쓴다 */
export function buildCanonicalArticleUrl(
  baseUrl: string,
  slug: string,
  targetSites: SiteId | "both" | string | null | undefined,
) {
  return buildArticleUrl(targetSites === "both" ? CANONICAL_BASE_URL : baseUrl, slug);
}

export function isArticleVisibleOnSite(
  targetSites: SiteId | "both" | string | null | undefined,
  siteId: SiteId,
) {
  return targetSites === "both" || targetSites === siteId;
}

export function toValidDate(value: Date | string | number | null | undefined) {
  if (!value) return null;

  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function buildArticleUrl(baseUrl: string, slug: string) {
  return new URL(`/articles/${encodeURIComponent(slug)}`, baseUrl).toString();
}

export function buildCategoryUrl(baseUrl: string, slug: string, page?: number) {
  const url = new URL(`/category/${encodeURIComponent(slug)}`, baseUrl);
  if (page && page > 1) {
    url.searchParams.set("page", String(page));
  }
  return url.toString();
}

export function buildReporterUrl(baseUrl: string, name: string) {
  return new URL(`/reporter/${encodeURIComponent(name)}`, baseUrl).toString();
}

export function buildTagUrl(baseUrl: string, tag: string) {
  return new URL(`/tag/${encodeURIComponent(tag)}`, baseUrl).toString();
}

export function resolveAssetUrl(baseUrl: string, rawUrl?: string | null) {
  if (!rawUrl) return null;

  const normalized = rawUrl.trim();
  if (!normalized) return null;
  if (normalized.startsWith("//")) return `https:${normalized}`;
  if (/^https?:\/\//i.test(normalized)) return normalized;

  return new URL(`/api/assets/${encodeURI(normalized)}`, baseUrl).toString();
}

export function escapeXml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function serializeJsonLd(data: unknown) {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}

/** 인덱스에 부적합한 슬러그(테스트/쓰레기) 필터 */
export function isIndexableSlug(slug: string) {
  const value = (slug || "").trim();
  if (!value) return false;
  if (value.length < 2) return false;
  // 순수 숫자·타임스탬프형 슬러그는 유지(실제 기사일 수 있음)
  // 명백한 테스트성 단문만 제외
  const blocked = ["test", "테스트", "asdf", "sample", "demo"];
  return !blocked.includes(value.toLowerCase());
}

export function buildOrganizationJsonLd(opts: {
  siteTitle: string;
  baseUrl: string;
  description: string;
  logoUrl: string;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "NewsMediaOrganization",
    name: opts.siteTitle,
    url: opts.baseUrl,
    description: opts.description,
    logo: {
      "@type": "ImageObject",
      url: opts.logoUrl,
    },
    publishingPrinciples: `${opts.baseUrl}/policy/editorial`,
    sameAs: [
      "https://wow3dprinting.co.kr",
      "https://wow3dprinting.com",
    ],
  };
}

export function buildWebsiteJsonLd(opts: {
  siteTitle: string;
  baseUrl: string;
  description: string;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: opts.siteTitle,
    url: opts.baseUrl,
    description: opts.description,
    inLanguage: "ko-KR",
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${opts.baseUrl}/search?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };
}

/** 홈·목록 페이지용 기사 목록 (ItemList) */
export function buildItemListJsonLd(
  items: Array<{ name: string; url: string }>,
) {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      url: item.url,
    })),
  };
}

export function buildBreadcrumbJsonLd(
  items: Array<{ name: string; url: string }>,
) {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, index) => ({
      "@type": "ListItem",
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  };
}

export function buildNewsArticleJsonLd(opts: {
  title: string;
  description: string;
  articleUrl: string;
  imageUrl: string;
  siteTitle: string;
  baseUrl: string;
  logoUrl: string;
  categoryName?: string | null;
  publishedAt?: string | null;
  modifiedAt?: string | null;
  articleBody?: string | null;
  keywords?: string[];
  /** 실명 기자 바이라인. 없으면 매체(Organization)를 저자로 둔다 */
  authorName?: string | null;
}) {
  return {
    "@context": "https://schema.org",
    "@type": "NewsArticle",
    headline: opts.title,
    description: opts.description,
    datePublished: opts.publishedAt ?? undefined,
    dateModified: opts.modifiedAt ?? opts.publishedAt ?? undefined,
    mainEntityOfPage: {
      "@type": "WebPage",
      "@id": opts.articleUrl,
    },
    url: opts.articleUrl,
    image: [opts.imageUrl],
    articleSection: opts.categoryName ?? undefined,
    keywords: opts.keywords?.length ? opts.keywords.join(", ") : undefined,
    inLanguage: "ko-KR",
    isAccessibleForFree: true,
    articleBody: opts.articleBody
      ? opts.articleBody.slice(0, 5000)
      : undefined,
    speakable: {
      "@type": "SpeakableSpecification",
      cssSelector: ["h1", "article p"],
    },
    author: opts.authorName
      ? {
          "@type": "Person",
          name: opts.authorName,
          url: buildReporterUrl(opts.baseUrl, opts.authorName),
          jobTitle: "기자",
          worksFor: {
            "@type": "NewsMediaOrganization",
            name: opts.siteTitle,
            url: opts.baseUrl,
          },
        }
      : {
          "@type": "Organization",
          name: opts.siteTitle,
          url: opts.baseUrl,
        },
    publisher: {
      "@type": "NewsMediaOrganization",
      name: opts.siteTitle,
      url: opts.baseUrl,
      logo: {
        "@type": "ImageObject",
        url: opts.logoUrl,
      },
    },
  };
}

/** 본문(HTML 또는 Markdown)에서 FAQ 후보 추출 → AEO/GEO FAQPage */
export function buildFaqJsonLdFromContent(content: string, pageUrl: string) {
  if (!content) return null;

  const qaPairs: Array<{ q: string; a: string }> = [];

  // HTML: <h2>질문?</h2> 다음 단락
  const htmlQa = content.matchAll(
    /<h2[^>]*>\s*([^<]{6,140}\?)\s*<\/h2>\s*([\s\S]*?)(?=<h2\b|$)/gi,
  );
  for (const match of htmlQa) {
    const q = match[1]?.replace(/\s+/g, " ").trim();
    const a = match[2]
      ?.replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (q && a && a.length > 20) qaPairs.push({ q, a: a.slice(0, 500) });
    if (qaPairs.length >= 6) break;
  }

  // Markdown: ## 질문?
  if (qaPairs.length < 2) {
    const plain = content
      .replace(/```[\s\S]*?```/g, "")
      .replace(/!\[[^\]]*\]\([^)]+\)/g, "");
    const headingQa = plain.matchAll(
      /(?:^|\n)##\s*([^\n]{6,140}\?)\s*\n+([\s\S]*?)(?=\n##\s|$)/g,
    );
    for (const match of headingQa) {
      const q = match[1]?.trim();
      const a = match[2]?.replace(/[#>*_`]/g, " ").replace(/\s+/g, " ").trim();
      if (q && a && a.length > 20) qaPairs.push({ q, a: a.slice(0, 500) });
      if (qaPairs.length >= 6) break;
    }
  }

  if (qaPairs.length < 2) return null;

  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: qaPairs.map((pair) => ({
      "@type": "Question",
      name: pair.q,
      acceptedAnswer: {
        "@type": "Answer",
        text: pair.a,
      },
    })),
    url: pageUrl,
  };
}

/**
 * HowTo JSON-LD — data-howto 섹션 또는 「방법」H2 + ol/li 패턴
 */
export function buildHowToJsonLdFromContent(content: string, pageUrl: string, fallbackName?: string) {
  if (!content) return null;

  let name = fallbackName || "가이드";
  const steps: string[] = [];

  const section = content.match(
    /<(?:section|div)[^>]*data-howto=["']?true["']?[^>]*>([\s\S]*?)<\/(?:section|div)>/i,
  );

  // 「방법」류 H2 + 바로 뒤 목록을 우선 탐색
  const howtoHeading = content.match(
    /<h2[^>]*>\s*([^<]{4,140}(?:방법|하는\s*법|절차|가이드)[^<]*)\s*<\/h2>\s*(<ol[\s\S]*?<\/ol>)/i,
  );

  const block = section?.[1] || (howtoHeading ? `${howtoHeading[0]}` : "");
  if (!block && !section) {
    // 제목에 방법 키워드가 있고 ol이 본문에 있으면 전체에서 단계 추출
    if (!/방법|하는\s*법|절차|가이드|howto/i.test(fallbackName || "")) {
      return null;
    }
  }

  const scan = block || content;
  const titleMatch =
    howtoHeading?.[1] ||
    scan.match(/<h2[^>]*>\s*([^<]{4,140})\s*<\/h2>/i)?.[1] ||
    scan.match(/##\s*([^\n]{4,140})/)?.[1];
  if (titleMatch) {
    name = String(titleMatch).replace(/\s+/g, " ").trim();
  }

  for (const m of scan.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)) {
    const text = m[1]
      ?.replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (text && text.length > 3) steps.push(text.slice(0, 300));
    if (steps.length >= 12) break;
  }

  if (steps.length < 2) {
    for (const m of scan.matchAll(/(?:^|\n)\s*\d+\.\s+([^\n]{4,200})/g)) {
      const text = m[1]?.trim();
      if (text) steps.push(text.slice(0, 300));
      if (steps.length >= 12) break;
    }
  }

  const looksHowTo =
    /방법|하는\s*법|절차|가이드|howto/i.test(name) ||
    !!section ||
    !!howtoHeading;
  if (!looksHowTo || steps.length < 2) return null;

  return {
    "@context": "https://schema.org",
    "@type": "HowTo",
    name,
    url: pageUrl,
    step: steps.map((text, i) => ({
      "@type": "HowToStep",
      position: i + 1,
      name: `단계 ${i + 1}`,
      text,
    })),
  };
}

/** GEO: 인용·출처 힌트용 citation 목록 (본문 a[href] 추출) */
export function extractCitationUrls(content: string, limit = 8) {
  if (!content) return [] as string[];
  const urls = new Set<string>();
  for (const m of content.matchAll(/href=["'](https?:\/\/[^"']+)["']/gi)) {
    if (m[1]) urls.add(m[1]);
    if (urls.size >= limit) break;
  }
  for (const m of content.matchAll(/\((https?:\/\/[^\s)]+)\)/g)) {
    if (m[1]) urls.add(m[1]);
    if (urls.size >= limit) break;
  }
  return Array.from(urls);
}
