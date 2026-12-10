import { NextResponse } from 'next/server';
import { getRequestContext } from '@cloudflare/next-on-pages';
import { getDb } from '@/lib/db';
import { articleVersions, articles } from '@/lib/db/schema';
import { and, desc, eq, like, or, sql } from 'drizzle-orm';
import { assertAdminOrPassword } from '@/lib/admin-auth';
import { autoExcerptFromContent, ensureHtmlContent, normalizeKeywords } from '@/lib/content-format';
import {
  extractAssetKeysFromHtml,
  promoteDueScheduledArticles,
  saveArticleVersion,
} from '@/lib/article-lifecycle';
import {
  formatChecklistBlockMessage,
  getBlockingChecklistFailures,
} from '@/lib/article-checklist';
import { assertPublishPermission, parseArticleStatus } from '@/lib/article-status';
import { notifyArticlePublished } from '@/lib/indexnow';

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

function parseScheduledAt(raw: FormDataEntryValue | null, status: string) {
  if (status !== 'scheduled') return null;
  const value = String(raw || '').trim();
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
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
    await promoteDueScheduledArticles(db);

    const q = (searchParams.get('q') || '').trim();
    const status = (searchParams.get('status') || 'all').toLowerCase();
    const page = Math.max(1, parseInt(searchParams.get('page') || '1', 10) || 1);
    const limitRaw = parseInt(searchParams.get('limit') || '20', 10) || 20;
    const limit = Math.min(50, Math.max(5, limitRaw));
    const includeContent = searchParams.get('includeContent') === '1';
    const startDate = (searchParams.get('startDate') || '').trim();
    const endDate = (searchParams.get('endDate') || '').trim();

    const filters = [];
    if (
      status === 'draft' ||
      status === 'scheduled' ||
      status === 'published' ||
      status === 'pending_review'
    ) {
      filters.push(eq(articles.status, status));
    } else if (status === 'queue') {
      // 임시·검토·예약
      filters.push(
        or(
          eq(articles.status, 'draft'),
          eq(articles.status, 'pending_review'),
          eq(articles.status, 'scheduled'),
        ),
      );
    } else if (status === 'review') {
      filters.push(eq(articles.status, 'pending_review'));
    }

    if (q) {
      const pattern = `%${q.replace(/[%_]/g, '')}%`;
      filters.push(
        or(
          like(articles.title, pattern),
          like(articles.slug, pattern),
          like(articles.excerpt, pattern),
          like(articles.seoKeywords, pattern),
        ),
      );
    }

    // publishedAt 기반 날짜 필터 (unix seconds / Date mode)
    if (startDate) {
      const start = new Date(`${startDate}T00:00:00`);
      if (!Number.isNaN(start.getTime())) {
        filters.push(sql`${articles.publishedAt} >= ${Math.floor(start.getTime() / 1000)}`);
      }
    }
    if (endDate) {
      const end = new Date(`${endDate}T23:59:59`);
      if (!Number.isNaN(end.getTime())) {
        filters.push(sql`${articles.publishedAt} <= ${Math.floor(end.getTime() / 1000)}`);
      }
    }

    const whereExpr = filters.length > 0 ? and(...filters) : undefined;

    const countBase = db.select({ value: sql<number>`count(*)` }).from(articles);
    const countRow = whereExpr ? await countBase.where(whereExpr).get() : await countBase.get();
    const total = Number(countRow?.value || 0);
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const offset = (page - 1) * limit;

    // 목록 기본: 본문 제외(클라이언트 전체 로드 중단). includeContent=1 시 본문 포함.
    const selectFields = {
      id: articles.id,
      title: articles.title,
      slug: articles.slug,
      excerpt: articles.excerpt,
      seoKeywords: articles.seoKeywords,
      categoryId: articles.categoryId,
      thumbnailKey: articles.thumbnailKey,
      status: articles.status,
      targetSites: articles.targetSites,
      scheduledAt: articles.scheduledAt,
      publishedAt: articles.publishedAt,
      reviewNote: articles.reviewNote,
      updatedAt: articles.updatedAt,
      ...(includeContent ? { content: articles.content } : { content: sql<string>`''`.as('content') }),
    };

    const listBase = db.select(selectFields).from(articles);
    const rows = whereExpr
      ? await listBase.where(whereExpr).orderBy(desc(articles.id)).limit(limit).offset(offset).all()
      : await listBase.orderBy(desc(articles.id)).limit(limit).offset(offset).all();

    return NextResponse.json({
      success: true,
      articles: rows,
      pagination: {
        page,
        limit,
        total,
        totalPages,
        q,
        status,
      },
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
    if (!article) {
      return NextResponse.json({ success: false, message: '기사를 찾을 수 없습니다.' }, { status: 404 });
    }

    const assetKeys = extractAssetKeysFromHtml(article.content || '', article.thumbnailKey);
    for (const key of assetKeys) {
      try {
        await env.MEDIA.delete(key);
      } catch {
        /* ignore */
      }
    }

    await db.delete(articleVersions).where(eq(articleVersions.articleId, id)).run();
    await db.delete(articles).where(eq(articles.id, id)).run();

    return NextResponse.json({
      success: true,
      message: '기사가 삭제되었습니다.',
      deletedAssets: assetKeys.length,
    });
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
    const status = parseArticleStatus(formData.get('status') as string);
    const slug = formData.get('slug') as string;
    const targetSites = parseTargetSites(formData.get('targetSites') as string | null);
    const thumbnail = formData.get('thumbnail') as File | null;
    const clearThumbnail = formData.get('clearThumbnail') === '1';
    const categoryId = parseCategoryId(formData.get('categoryId'));
    const excerptRaw = (formData.get('excerpt') as string) || '';
    const seoKeywordsRaw = (formData.get('seoKeywords') as string) || '';
    const reviewNoteRaw = ((formData.get('reviewNote') as string) || '').trim();
    const scheduledAt = parseScheduledAt(formData.get('scheduledAt'), status);
    const skipVersion = formData.get('skipVersion') === '1';
    const autosave = formData.get('autosave') === '1';

    if (!id) return NextResponse.json({ success: false, message: 'ID가 필요합니다.' }, { status: 400 });

    if (status === 'scheduled' && !scheduledAt && !autosave) {
      return NextResponse.json(
        { success: false, message: '예약 발행을 선택하면 예약 시각이 필요합니다.' },
        { status: 400 },
      );
    }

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

    const publishGate = assertPublishPermission(auth.role, status, oldArticle.status);
    if (!publishGate.ok) {
      return NextResponse.json({ success: false, message: publishGate.message }, { status: 403 });
    }

    if (!skipVersion && !autosave) {
      await saveArticleVersion(db, oldArticle, '수정 전 자동 스냅샷');
    }

    const content = ensureHtmlContent(contentRaw || '');
    const excerpt = excerptRaw.trim() || autoExcerptFromContent(content) || null;
    const seoKeywords = normalizeKeywords(seoKeywordsRaw).join(', ') || null;

    if (!autosave && (status === 'published' || status === 'scheduled')) {
      const failures = getBlockingChecklistFailures({
        title,
        excerpt: excerpt || '',
        keywords: seoKeywords || '',
        content,
      });
      if (failures.length > 0) {
        return NextResponse.json(
          { success: false, message: formatChecklistBlockMessage(failures) },
          { status: 400 },
        );
      }
    }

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
      scheduledAt: status === 'scheduled' ? scheduledAt : null,
      updatedAt: new Date(),
    };

    // 검토 메모: 반려(draft+메모) 시 저장, 승인·공개·예약·재제출 시 비움
    if (status === 'draft' && reviewNoteRaw) {
      updateData.reviewNote = reviewNoteRaw;
    } else if (status === 'published' || status === 'scheduled' || status === 'pending_review') {
      updateData.reviewNote = null;
    } else if (formData.has('reviewNote')) {
      updateData.reviewNote = reviewNoteRaw || null;
    }

    // 초판 publishedAt만 설정 — 이후 개정해도 유지
    if (status === 'published' && !oldArticle.publishedAt) {
      updateData.publishedAt = new Date();
    }

    await db.update(articles).set(updateData).where(eq(articles.id, articleId)).run();
    if (!autosave) notifyArticlePublished({ slug, status, targetSites });

    const message =
      status === 'pending_review'
        ? '검토 요청으로 저장되었습니다.'
        : status === 'draft' && reviewNoteRaw
          ? '반려되어 임시저장으로 돌아갔습니다.'
          : '기사가 수정되었습니다.';

    return NextResponse.json({ success: true, message });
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
    const status = parseArticleStatus((formData.get('status') as string) || 'draft');
    const authorId = (formData.get('authorId') as string) || 'admin';
    const password = formData.get('password') as string | null;
    const targetSites = parseTargetSites(formData.get('targetSites') as string | null);
    const thumbnail = formData.get('thumbnail') as Blob | null;
    const excerptRaw = (formData.get('excerpt') as string) || '';
    const seoKeywordsRaw = (formData.get('seoKeywords') as string) || '';
    const reviewNoteRaw = ((formData.get('reviewNote') as string) || '').trim();
    const scheduledAt = parseScheduledAt(formData.get('scheduledAt'), status);

    const auth = await assertAdminOrPassword(password);
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: 401 });
    }

    if (!title || !slug || !contentRaw) {
      return NextResponse.json({ success: false, message: '필수 필드가 누락되었습니다.' }, { status: 400 });
    }

    const publishGate = assertPublishPermission(auth.role, status, null);
    if (!publishGate.ok) {
      return NextResponse.json({ success: false, message: publishGate.message }, { status: 403 });
    }

    if (status === 'scheduled' && !scheduledAt) {
      return NextResponse.json(
        { success: false, message: '예약 발행을 선택하면 예약 시각이 필요합니다.' },
        { status: 400 },
      );
    }

    const content = ensureHtmlContent(contentRaw);
    const excerpt = excerptRaw.trim() || autoExcerptFromContent(content) || null;
    const seoKeywords = normalizeKeywords(seoKeywordsRaw).join(', ') || null;

    if (status === 'published' || status === 'scheduled') {
      const failures = getBlockingChecklistFailures({
        title,
        excerpt: excerpt || '',
        keywords: seoKeywords || '',
        content,
      });
      if (failures.length > 0) {
        return NextResponse.json(
          { success: false, message: formatChecklistBlockMessage(failures) },
          { status: 400 },
        );
      }
    }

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
      status,
      targetSites,
      thumbnailKey,
      scheduledAt: status === 'scheduled' ? scheduledAt : null,
      publishedAt: status === 'published' ? new Date() : null,
      reviewNote: status === 'draft' && reviewNoteRaw ? reviewNoteRaw : null,
    };

    const result = await db.insert(articles).values(newArticle).returning().get();
    notifyArticlePublished(result);

    return NextResponse.json({
      success: true,
      message:
        status === 'scheduled'
          ? '기사가 예약 발행으로 등록되었습니다.'
          : status === 'pending_review'
            ? '기사가 검토 요청으로 등록되었습니다.'
            : '기사가 성공적으로 등록되었습니다.',
      article: result,
    });
  } catch (error: unknown) {
    console.error('Article Upload Error:', error);
    const message = error instanceof Error ? error.message : '기사 등록 중 서버 오류가 발생했습니다.';
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
