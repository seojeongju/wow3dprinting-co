import { NextResponse } from "next/server";
import { desc, eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { articles, categories } from "@/lib/db/schema";
import { publishedOnSite } from "@/lib/articles";
import { resolveByline } from "@/lib/byline";
import {
  buildArticleUrl,
  escapeXml,
  getSiteContext,
  isIndexableSlug,
  resolveAssetUrl,
  toValidDate,
} from "@/lib/seo";
import { getExcerpt } from "@/lib/text-utils";

export const runtime = "edge";

/** RSS 2.0 피드 — 네이버 서치어드바이저·뉴스 리더 제출용 */
export async function GET(request: Request) {
  const host = request.headers.get("host") || "";
  const { baseUrl, siteTitle, siteDescription, siteId } = getSiteContext(host);

  let items = "";
  let lastBuild = new Date();

  try {
    const db = getDb();
    const rows = await db
      .select({ article: articles, category: categories })
      .from(articles)
      .leftJoin(categories, eq(articles.categoryId, categories.id))
      .where(publishedOnSite(siteId))
      .orderBy(desc(articles.publishedAt))
      .limit(30);

    const visible = rows.filter((row) => isIndexableSlug(row.article.slug));
    lastBuild = toValidDate(visible[0]?.article.publishedAt) || lastBuild;

    items = visible
      .map(({ article, category }) => {
        const url = buildArticleUrl(baseUrl, article.slug);
        const published = toValidDate(article.publishedAt);
        const summary = article.excerpt?.trim() || getExcerpt(article.content, 200);
        const image = resolveAssetUrl(baseUrl, article.thumbnailKey);
        const byline = resolveByline(article.content, siteTitle);

        return `
    <item>
      <title>${escapeXml(article.title)}</title>
      <link>${escapeXml(url)}</link>
      <guid isPermaLink="true">${escapeXml(url)}</guid>
      <description>${escapeXml(summary)}</description>
      <dc:creator>${escapeXml(byline.name)}</dc:creator>${
        category ? `\n      <category>${escapeXml(category.name)}</category>` : ""
      }${published ? `\n      <pubDate>${published.toUTCString()}</pubDate>` : ""}${
        image ? `\n      <media:content url="${escapeXml(image)}" medium="image" />` : ""
      }
    </item>`;
      })
      .join("");
  } catch (error) {
    console.error("RSS route error:", error);
  }

  const feed = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"
     xmlns:atom="http://www.w3.org/2005/Atom"
     xmlns:dc="http://purl.org/dc/elements/1.1/"
     xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>${escapeXml(siteTitle)}</title>
    <link>${escapeXml(baseUrl)}</link>
    <description>${escapeXml(siteDescription)}</description>
    <language>ko</language>
    <lastBuildDate>${lastBuild.toUTCString()}</lastBuildDate>
    <atom:link href="${escapeXml(`${baseUrl}/rss.xml`)}" rel="self" type="application/rss+xml" />${items}
  </channel>
</rss>
`;

  return new NextResponse(feed, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, s-maxage=900, stale-while-revalidate=86400",
    },
  });
}
