import { NextRequest, NextResponse } from 'next/server';
import { getRequestContext } from '@cloudflare/next-on-pages';
import { getDb } from '@/lib/db';
import { articleVersions, articles } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';
import { getSessionUser } from '@/lib/auth_edge';
import {
  extractAssetKeysFromHtml,
  saveArticleVersion,
} from '@/lib/article-lifecycle';
import {
  formatChecklistBlockMessage,
  getBlockingChecklistFailures,
} from '@/lib/article-checklist';
import { assertPublishPermission, parseArticleStatus } from '@/lib/article-status';
import { notifyArticlePublished } from '@/lib/indexnow';

export const runtime = 'edge';

/**
 * 단건 조회 (수정 폼 로드용 — 본문 포함)
 */
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await params;
    const articleId = parseInt(id, 10);
    if (!Number.isFinite(articleId)) {
      return NextResponse.json({ success: false, message: '잘못된 ID' }, { status: 400 });
    }

    const password = request.nextUrl.searchParams.get('password');
    const { assertAdminOrPassword } = await import('@/lib/admin-auth');
    const auth = await assertAdminOrPassword(password);
    if (!auth.ok) {
      // 세션 폴백: 편집자 이상
      const user = await getSessionUser();
      if (!user || (user.role !== 'admin' && user.role !== 'editor')) {
        return NextResponse.json({ success: false, message: auth.message }, { status: 401 });
      }
    }

    const db = getDb();
    const article = await db.select().from(articles).where(eq(articles.id, articleId)).get();
    if (!article) {
      return NextResponse.json({ success: false, message: '기사 없음' }, { status: 404 });
    }

    return NextResponse.json({ success: true, article });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : '조회 오류';
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

/**
 * 기사 수정 (PATCH)
 */
export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const articleId = parseInt(id, 10);
    const user = await getSessionUser();

    if (!user || (user.role !== 'admin' && user.role !== 'editor')) {
      return NextResponse.json({ message: '권한이 없습니다.' }, { status: 403 });
    }

    const body = await request.json() as {
      title?: string;
      content?: string;
      status?: string;
      slug?: string;
      thumbnailKey?: string | null;
      excerpt?: string | null;
      seoKeywords?: string | null;
      categoryId?: number | null;
      targetSites?: string;
      scheduledAt?: string | null;
      reviewNote?: string | null;
    };
    const db = getDb();
    const context = getRequestContext() as { env: { MEDIA: R2Bucket } };
    const env = context.env;

    const oldArticle = await db.select().from(articles).where(eq(articles.id, articleId)).get();
    if (!oldArticle) {
      return NextResponse.json({ message: '기사를 찾을 수 없습니다.' }, { status: 404 });
    }

    const nextStatus = body.status
      ? parseArticleStatus(body.status)
      : parseArticleStatus(oldArticle.status);
    const publishGate = assertPublishPermission(
      user.role === 'admin' ? 'admin' : 'editor',
      nextStatus,
      oldArticle.status,
    );
    if (!publishGate.ok) {
      return NextResponse.json({ message: publishGate.message }, { status: 403 });
    }

    if (nextStatus === 'published' || nextStatus === 'scheduled') {
      const failures = getBlockingChecklistFailures({
        title: body.title ?? oldArticle.title,
        excerpt: body.excerpt ?? oldArticle.excerpt ?? '',
        keywords: body.seoKeywords ?? oldArticle.seoKeywords ?? '',
        content: body.content ?? oldArticle.content,
      });
      if (failures.length > 0) {
        return NextResponse.json(
          { message: formatChecklistBlockMessage(failures) },
          { status: 400 },
        );
      }
    }

    await saveArticleVersion(db, oldArticle, '인라인 수정 전 스냅샷');

    const updateData: Record<string, unknown> = {
      title: body.title,
      content: body.content,
      slug: body.slug,
      thumbnailKey: body.thumbnailKey,
      updatedAt: new Date(),
    };
    if (body.status !== undefined) {
      updateData.status = nextStatus;
    }
    if (body.excerpt !== undefined) updateData.excerpt = body.excerpt;
    if (body.seoKeywords !== undefined) updateData.seoKeywords = body.seoKeywords;
    if (body.categoryId !== undefined) updateData.categoryId = body.categoryId;
    if (body.targetSites && ['times', 'wow3d', 'both'].includes(body.targetSites)) {
      updateData.targetSites = body.targetSites;
    }
    if (body.status === 'scheduled' && body.scheduledAt) {
      const d = new Date(body.scheduledAt);
      if (!Number.isNaN(d.getTime())) updateData.scheduledAt = d;
    } else if (body.status && body.status !== 'scheduled') {
      updateData.scheduledAt = null;
    }

    if (body.reviewNote !== undefined) {
      updateData.reviewNote = body.reviewNote?.trim() || null;
    } else if (
      body.status === 'published' ||
      body.status === 'scheduled' ||
      body.status === 'pending_review'
    ) {
      updateData.reviewNote = null;
    }

    // 초판 publishedAt만 설정
    if (body.status === 'published' && !oldArticle.publishedAt) {
      updateData.publishedAt = new Date();
    }

    if (oldArticle?.thumbnailKey && oldArticle.thumbnailKey !== body.thumbnailKey) {
      if (!oldArticle.thumbnailKey.startsWith('http')) {
        try {
          await env.MEDIA.delete(oldArticle.thumbnailKey);
        } catch (r2Error) {
          console.error('Old Thumbnail Delete Error:', r2Error);
        }
      }
    }

    await db.update(articles)
      .set(updateData)
      .where(eq(articles.id, articleId))
      .run();
    notifyArticlePublished({
      slug: body.slug ?? oldArticle.slug,
      status: body.status !== undefined ? nextStatus : oldArticle.status,
      targetSites: (updateData.targetSites as string | undefined) ?? oldArticle.targetSites,
    });

    return NextResponse.json({ success: true, message: '기사가 수정되었습니다.' });
  } catch (error: unknown) {
    console.error('Update Error:', error);
    return NextResponse.json({ message: '수정 중 서버 오류가 발생했습니다.' }, { status: 500 });
  }
}

/**
 * 기사 삭제 (DELETE)
 */
export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const articleId = parseInt(id, 10);
    const user = await getSessionUser();

    if (!user || user.role !== 'admin') {
      return NextResponse.json({ message: '관리자만 삭제할 수 있습니다.' }, { status: 403 });
    }

    const db = getDb();
    const context = getRequestContext() as { env: { MEDIA: R2Bucket } };
    const env = context.env;

    const article = await db.select().from(articles).where(eq(articles.id, articleId)).get();
    if (!article) {
      return NextResponse.json({ message: '기사를 찾을 수 없습니다.' }, { status: 404 });
    }

    const assetKeys = extractAssetKeysFromHtml(article.content || '', article.thumbnailKey);
    for (const key of assetKeys) {
      try {
        await env.MEDIA.delete(key);
      } catch (r2Error) {
        console.error('R2 Delete Error:', r2Error);
      }
    }

    await db.delete(articleVersions).where(eq(articleVersions.articleId, articleId)).run();
    await db.delete(articles).where(eq(articles.id, articleId)).run();

    return NextResponse.json({ success: true, message: '기사가 삭제되었습니다.', deletedAssets: assetKeys.length });
  } catch (error: unknown) {
    console.error('Delete Error:', error);
    return NextResponse.json({ message: '삭제 중 서버 오류가 발생했습니다.' }, { status: 500 });
  }
}
