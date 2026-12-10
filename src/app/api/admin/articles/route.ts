import { NextResponse } from 'next/server';
import { getRequestContext } from '@cloudflare/next-on-pages';
import { getDb } from '@/lib/db';
import { articles } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';
import { assertAdminOrPassword } from '@/lib/admin-auth';
import { autoExcerptFromContent, ensureHtmlContent, normalizeKeywords } from '@/lib/content-format';

export const runtime = 'edge';

function parseTargetSites(raw: string | null) {
  if (raw && ['times', 'wow3d', 'both'].includes(raw)) {
    return raw as 'times' | 'wow3d' | 'both';
  }
  return 'both' as const;
}

function parseCategoryId(raw: FormDataEntryValue | null) {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = parseInt(String(raw), 10);
  return Number.isFinite(n) ? n : null;
}

export async function GET(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const password = searchParams.get('password');
    const auth = await assertAdminOrPassword(password);
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: 401 });
    }

    const db = getDb();
    const allArticles = await db.select().from(articles).orderBy(articles.publishedAt).all();
    const sortedArticles = allArticles.sort((a, b) => (b.id || 0) - (a.id || 0));

    return NextResponse.json({
      success: true,
      articles: sortedArticles,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : '목록 조회 오류';
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  try {
    const { searchParams } = new URL(req.url);
    const password = searchParams.get('password');
    const articleId = searchParams.get('id');

    if (!articleId) {
      return NextResponse.json({ success: false, message: '기사 ID가 필요합니다.' }, { status: 400 });
    }

    const auth = await assertAdminOrPassword(password);
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: 401 });
    }

    const context = getRequestContext() as { env: { MEDIA: R2Bucket } };
    const env = context.env;
    const db = getDb();
    const id = parseInt(articleId, 10);

    const article = await db.select().from(articles).where(eq(articles.id, id)).get();
    if (article?.thumbnailKey && !article.thumbnailKey.startsWith('http')) {
      try {
        await env.MEDIA.delete(article.thumbnailKey);
      } catch {
        /* ignore */
      }
    }

    await db.delete(articles).where(eq(articles.id, id)).run();

    return NextResponse.json({ success: true, message: '기사가 삭제되었습니다.' });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : '삭제 중 오류';
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function PUT(req: Request) {
  try {
    const formData = await req.formData();
    const id = formData.get('id');
    const password = formData.get('password') as string | null;
    const title = formData.get('title') as string;
    const contentRaw = formData.get('content') as string;
    const status = formData.get('status') as string;
    const slug = formData.get('slug') as string;
    const targetSites = parseTargetSites(formData.get('targetSites') as string | null);
    const thumbnail = formData.get('thumbnail') as File | null;
    const clearThumbnail = formData.get('clearThumbnail') === '1';
    const categoryId = parseCategoryId(formData.get('categoryId'));
    const excerptRaw = (formData.get('excerpt') as string) || '';
    const seoKeywordsRaw = (formData.get('seoKeywords') as string) || '';

    if (!id) return NextResponse.json({ success: false, message: 'ID가 필요합니다.' }, { status: 400 });

    const auth = await assertAdminOrPassword(password);
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: 401 });
    }

    const context = getRequestContext() as { env: { MEDIA: R2Bucket } };
    const env = context.env;
    const db = getDb();
    const articleId = parseInt(id as string, 10);

    const oldArticle = await db.select().from(articles).where(eq(articles.id, articleId)).get();
    if (!oldArticle) {
      return NextResponse.json({ success: false, message: '기사를 찾을 수 없습니다.' }, { status: 404 });
    }

    const content = ensureHtmlContent(contentRaw || '');
    const excerpt =
      excerptRaw.trim() || autoExcerptFromContent(content) || null;
    const seoKeywords =
      normalizeKeywords(seoKeywordsRaw).join(', ') || null;

    let thumbnailKey = oldArticle.thumbnailKey;
    if (clearThumbnail) {
      if (oldArticle.thumbnailKey && !oldArticle.thumbnailKey.startsWith('http')) {
        try {
          await env.MEDIA.delete(oldArticle.thumbnailKey);
        } catch {
          /* ignore */
        }
      }
      thumbnailKey = null;
    } else if (thumbnail && thumbnail.size > 0) {
      if (oldArticle.thumbnailKey && !oldArticle.thumbnailKey.startsWith('http')) {
        try {
          await env.MEDIA.delete(oldArticle.thumbnailKey);
        } catch {
          /* ignore */
        }
      }
      const key = `articles/${Date.now()}-${thumbnail.name}`;
      await env.MEDIA.put(key, thumbnail.stream());
      thumbnailKey = key;
    }

    const updateData: Record<string, unknown> = {
      title,
      content,
      status,
      slug,
      targetSites,
      thumbnailKey,
      categoryId,
      excerpt,
      seoKeywords,
      updatedAt: new Date(),
    };

    if (status === 'published' && oldArticle.status !== 'published') {
      updateData.publishedAt = new Date();
    }

    await db.update(articles).set(updateData).where(eq(articles.id, articleId)).run();

    return NextResponse.json({ success: true, message: '기사가 수정되었습니다.' });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : '수정 오류';
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const formData = await req.formData();

    const title = formData.get('title') as string;
    const slug = formData.get('slug') as string;
    const contentRaw = formData.get('content') as string;
    const categoryId = parseCategoryId(formData.get('categoryId'));
    const status = (formData.get('status') as string) || 'draft';
    const authorId = (formData.get('authorId') as string) || 'admin';
    const password = formData.get('password') as string | null;
    const targetSites = parseTargetSites(formData.get('targetSites') as string | null);
    const thumbnail = formData.get('thumbnail') as Blob | null;
    const excerptRaw = (formData.get('excerpt') as string) || '';
    const seoKeywordsRaw = (formData.get('seoKeywords') as string) || '';

    const auth = await assertAdminOrPassword(password);
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: 401 });
    }

    if (!title || !slug || !contentRaw) {
      return NextResponse.json({ success: false, message: '필수 필드가 누락되었습니다.' }, { status: 400 });
    }

    const content = ensureHtmlContent(contentRaw);
    const excerpt = excerptRaw.trim() || autoExcerptFromContent(content) || null;
    const seoKeywords = normalizeKeywords(seoKeywordsRaw).join(', ') || null;

    const context = getRequestContext() as { env: { MEDIA: R2Bucket } };
    const env = context.env;
    const db = getDb();

    let finalSlug = slug;
    let suffix = 1;
    while (true) {
      const existingArticle = await db.select().from(articles).where(eq(articles.slug, finalSlug)).get();
      if (!existingArticle) break;
      finalSlug = `${slug}-${suffix}`;
      suffix++;
    }

    let thumbnailKey: string | null = null;
    if (thumbnail && thumbnail.size > 0) {
      const buffer = await thumbnail.arrayBuffer();
      const fileName = (thumbnail as File).name || 'thumbnail.png';
      const extension = fileName.split('.').pop() || 'png';
      thumbnailKey = `articles/${Date.now()}-${finalSlug}.${extension}`;
      await env.MEDIA.put(thumbnailKey, buffer, {
        httpMetadata: {
          contentType: thumbnail.type || 'application/octet-stream',
        },
      });
    }

    const newArticle = {
      title,
      slug: finalSlug,
      content,
      excerpt,
      seoKeywords,
      categoryId,
      authorId,
      status: status as 'draft' | 'published',
      targetSites,
      thumbnailKey,
      publishedAt: status === 'published' ? new Date() : null,
    };

    const result = await db.insert(articles).values(newArticle).returning().get();

    return NextResponse.json({
      success: true,
      message: '기사가 성공적으로 등록되었습니다.',
      article: result,
    });
  } catch (error: unknown) {
    console.error('Article Upload Error:', error);
    const message = error instanceof Error ? error.message : '기사 등록 중 서버 오류가 발생했습니다.';
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
