import type { Metadata } from "next";
import { getDb } from "@/lib/db";
import { articles, categories } from "@/lib/db/schema";
import { and, eq, or } from "drizzle-orm";
import { notFound, permanentRedirect } from "next/navigation";
import { headers } from "next/headers";
import { isAdmin as checkIsAdmin } from "@/lib/auth_edge";
import ArticleEditor from "@/components/ArticleEditor";
import ArticleView from "@/components/ArticleView";
import { stripHtmlAndMarkdown } from "@/lib/text-utils";
import { normalizeKeywords } from "@/lib/content-format";
import { resolveByline } from "@/lib/byline";
import { findCurrentSlugForOldSlug, getRelatedArticles } from "@/lib/articles";
import {
  getPopularArticles,
  isCountableView,
  recordArticleView,
} from "@/lib/article-views";
import {
  buildArticleUrl,
  buildBreadcrumbJsonLd,
  buildFaqJsonLdFromContent,
  buildHowToJsonLdFromContent,
  buildNewsArticleJsonLd,
  extractCitationUrls,
  getSiteContext,
  isArticleVisibleOnSite,
  resolveAssetUrl,
  serializeJsonLd,
  toValidDate,
} from "@/lib/seo";

export const runtime = "edge";

function safeDecodeSlug(slug: string) {
  try {
    return decodeURIComponent(slug);
  } catch {
    return slug;
  }
}

async function getArticle(slug: string, siteId?: "times" | "wow3d") {
  const db = getDb();
  const decodedSlug = safeDecodeSlug(slug);
  const siteFilter = siteId
    ? or(eq(articles.targetSites, siteId), eq(articles.targetSites, "both"))
    : undefined;
  const results = await db
    .select({
      article: articles,
      category: categories,
    })
    .from(articles)
    .leftJoin(categories, eq(articles.categoryId, categories.id))
    .where(
      siteFilter
        ? and(eq(articles.slug, decodedSlug), siteFilter)
        : eq(articles.slug, decodedSlug),
    )
    .limit(1);

  return results[0] ?? null;
}

async function getArticleSafe(slug: string, siteId?: "times" | "wow3d") {
  try {
    return await getArticle(slug, siteId);
  } catch (error) {
    console.error("Article fetch failed:", error);
    return null;
  }
}

async function safeIsAdmin() {
  try {
    return await checkIsAdmin();
  } catch (error) {
    console.error("Admin check failed:", error);
    return false;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const headersList = await headers();
  const host = headersList.get("host") || "";
  const { baseUrl, siteTitle, isWow3d, siteId, alternateBaseUrl, ogImage } =
    getSiteContext(host);
  const data = await getArticleSafe(slug, siteId);
  if (!data || data.article.status !== "published") {
    return {
      title: "기사를 찾을 수 없습니다",
      robots: { index: false, follow: false },
    };
  }

  const rawContent =
    typeof data.article.content === "string" ? data.article.content : "";
  const cleanDescription =
    (data.article.excerpt && data.article.excerpt.trim()) ||
    stripHtmlAndMarkdown(rawContent).slice(0, 160);
  const articleUrl = buildArticleUrl(baseUrl, data.article.slug);
  const alternateUrl = buildArticleUrl(alternateBaseUrl, data.article.slug);
  const imageUrl =
    resolveAssetUrl(baseUrl, data.article.thumbnailKey) || ogImage;
  const publishedDate = toValidDate(data.article.publishedAt);
  const modifiedDate = toValidDate(data.article.updatedAt) || publishedDate;
  const customKeywords = normalizeKeywords(data.article.seoKeywords);
  const keywords = [
    ...customKeywords,
    siteTitle,
    data.category?.name,
    "3D 프린팅",
    "적층 제조",
  ].filter(Boolean) as string[];

  const byline = resolveByline(rawContent, siteTitle);

  const isOnBoth = data.article.targetSites === "both";

  return {
    title: data.article.title,
    description: cleanDescription || `${data.article.title} | ${siteTitle}`,
    keywords,
    authors: [
      byline.isPerson ? { name: byline.name } : { name: siteTitle, url: baseUrl },
    ],
    creator: siteTitle,
    publisher: siteTitle,
    category: data.category?.name,
    alternates: {
      canonical: articleUrl,
      ...(isOnBoth
        ? {
            languages: {
              "ko-KR": articleUrl,
              "x-default": articleUrl,
              ko: alternateUrl,
            },
          }
        : {
            languages: {
              "ko-KR": articleUrl,
              "x-default": articleUrl,
            },
          }),
    },
    openGraph: {
      title: data.article.title,
      description: cleanDescription,
      url: articleUrl,
      type: "article",
      siteName: siteTitle,
      locale: "ko_KR",
      images: [
        {
          url: imageUrl,
          width: 1200,
          height: 630,
          alt: data.article.title,
        },
      ],
      publishedTime: publishedDate?.toISOString(),
      modifiedTime: modifiedDate?.toISOString(),
      section: data.category?.name,
      tags: keywords,
    },
    twitter: {
      card: "summary_large_image",
      title: data.article.title,
      description: cleanDescription,
      images: [imageUrl],
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-image-preview": "large",
        "max-snippet": -1,
        "max-video-preview": -1,
      },
    },
    other: {
      "article:section": data.category?.name || (isWow3d ? "3D Printing" : "Tech"),
    },
  };
}

export default async function ArticlePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const headersList = await headers();
  const host = headersList.get("host") || "";
  const { baseUrl, siteTitle, siteId, ogImage } = getSiteContext(host);

  const [data, isAdmin] = await Promise.all([
    getArticleSafe(slug, siteId),
    safeIsAdmin(),
  ]);

  if (!data) {
    // 슬러그가 바뀐 기사는 옛 주소를 새 주소로 영구 이동시킨다
    const currentSlug = await findCurrentSlugForOldSlug(
      siteId,
      safeDecodeSlug(slug),
    ).catch(() => null);
    if (currentSlug) {
      permanentRedirect(`/articles/${encodeURIComponent(currentSlug)}`);
    }
    notFound();
  }

  if (
    !isArticleVisibleOnSite(data.article.targetSites, siteId) ||
    (data.article.status !== "published" && !isAdmin)
  ) {
    notFound();
  }

  const { article, category } = data;
  // 관련 기사는 독자용 뷰에서만 쓰고, 실패해도 본문은 그대로 보여 준다
  const related = isAdmin
    ? []
    : await getRelatedArticles(siteId, article).catch((error) => {
        console.error("Related articles fetch failed:", error);
        return [];
      });
  const popular = isAdmin ? [] : await getPopularArticles(siteId, 5, article.id);
  if (!isAdmin && article.status === "published" && isCountableView(headersList)) {
    recordArticleView(article.id);
  }
  const articleUrl = buildArticleUrl(baseUrl, article.slug);
  const cleanDescription =
    (article.excerpt && article.excerpt.trim()) ||
    stripHtmlAndMarkdown(article.content).slice(0, 160);
  const plainBody = stripHtmlAndMarkdown(article.content);
  const imageUrl = resolveAssetUrl(baseUrl, article.thumbnailKey) || ogImage;
  const publishedDate = toValidDate(article.publishedAt);
  const modifiedDate = toValidDate(article.updatedAt) || publishedDate;
  const articleKeywords = [
    ...normalizeKeywords(article.seoKeywords),
    siteTitle,
    category?.name,
    "3D 프린팅",
  ].filter(Boolean) as string[];
  const citations = extractCitationUrls(article.content);
  const byline = resolveByline(article.content, siteTitle);

  const newsJsonLd = {
    ...buildNewsArticleJsonLd({
      title: article.title,
      description: cleanDescription,
      articleUrl,
      imageUrl,
      siteTitle,
      baseUrl,
      logoUrl: ogImage,
      categoryName: category?.name,
      publishedAt: publishedDate?.toISOString() ?? null,
      modifiedAt: modifiedDate?.toISOString() ?? null,
      articleBody: plainBody,
      keywords: articleKeywords,
      authorName: byline.isPerson ? byline.name.replace(/\s?기자$/, "") : null,
    }),
    ...(citations.length
      ? { citation: citations.map((url) => ({ "@type": "CreativeWork", url })) }
      : {}),
  };

  const breadcrumbJsonLd = buildBreadcrumbJsonLd([
    { name: siteTitle, url: baseUrl },
    ...(category
      ? [
          {
            name: category.name,
            url: `${baseUrl}/category/${encodeURIComponent(category.slug)}`,
          },
        ]
      : []),
    { name: article.title, url: articleUrl },
  ]);

  const faqJsonLd = buildFaqJsonLdFromContent(article.content, articleUrl);
  const howToJsonLd = buildHowToJsonLdFromContent(
    article.content,
    articleUrl,
    article.title,
  );

  const jsonLdGraph = {
    "@context": "https://schema.org",
    "@graph": [
      newsJsonLd,
      breadcrumbJsonLd,
      ...(faqJsonLd ? [faqJsonLd] : []),
      ...(howToJsonLd ? [howToJsonLd] : []),
    ],
  };

  return (
    <div className="min-h-screen bg-background">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLdGraph) }}
      />

      {/* 크롤러/일반 독자: 서버 렌더 뷰 (noindex 유발 SSR 오류 방지) */}
      {!isAdmin ? (
        <ArticleView
          article={article}
          category={category}
          byline={byline}
          siteTitle={siteTitle}
          articleUrl={articleUrl}
          related={related}
          popular={popular}
          tags={normalizeKeywords(article.seoKeywords)}
        />
      ) : (
        <ArticleEditor article={article} category={category} isAdmin={isAdmin} />
      )}
    </div>
  );
}
