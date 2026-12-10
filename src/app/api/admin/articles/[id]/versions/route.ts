import { NextRequest, NextResponse } from 'next/server';
import { and, desc, eq } from 'drizzle-orm';
import { assertAdminOrPassword } from '@/lib/admin-auth';
import { getDb } from '@/lib/db';
import { articleVersions, articles } from '@/lib/db/schema';
import { saveArticleVersion } from '@/lib/article-lifecycle';

export const runtime = 'edge';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const articleId = parseInt(id, 10);
    if (!Number.isFinite(articleId)) {
      return NextResponse.json({ success: false, message: '잘못된 ID' }, { status: 400 });
    }

    const password = req.nextUrl.searchParams.get('password');
    const auth = await assertAdminOrPassword(password);
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: 401 });
    }

    const db = getDb();
    const versionIdRaw = req.nextUrl.searchParams.get('versionId');
    const versionId = versionIdRaw ? parseInt(versionIdRaw, 10) : NaN;

    // 단건(본문 포함) — diff용
    if (Number.isFinite(versionId)) {
      const one = await db
        .select()
        .from(articleVersions)
        .where(
          and(eq(articleVersions.articleId, articleId), eq(articleVersions.id, versionId)),
        )
        .get();
      if (!one) {
        return NextResponse.json({ success: false, message: '버전 없음' }, { status: 404 });
      }
      return NextResponse.json({ success: true, version: one });
    }

    const versions = await db
      .select({
        id: articleVersions.id,
        articleId: articleVersions.articleId,
        title: articleVersions.title,
        slug: articleVersions.slug,
        excerpt: articleVersions.excerpt,
        status: articleVersions.status,
        note: articleVersions.note,
        createdAt: articleVersions.createdAt,
      })
      .from(articleVersions)
      .where(eq(articleVersions.articleId, articleId))
      .orderBy(desc(articleVersions.id))
      .all();

    return NextResponse.json({ success: true, versions });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : '버전 목록 오류';
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

/** 특정 버전으로 복원 (현재 상태는 스냅샷 후 덮어씀) */
export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const { id } = await ctx.params;
    const articleId = parseInt(id, 10);
    if (!Number.isFinite(articleId)) {
      return NextResponse.json({ success: false, message: '잘못된 ID' }, { status: 400 });
    }

    const body = (await req.json()) as {
      versionId?: number;
      password?: string;
    };

    const auth = await assertAdminOrPassword(body.password);
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: 401 });
    }

    if (!body.versionId) {
      return NextResponse.json({ success: false, message: 'versionId 필요' }, { status: 400 });
    }

    const db = getDb();
    const current = await db.select().from(articles).where(eq(articles.id, articleId)).get();
    if (!current) {
      return NextResponse.json({ success: false, message: '기사 없음' }, { status: 404 });
    }

    const version = await db
      .select()
      .from(articleVersions)
      .where(
        and(eq(articleVersions.id, body.versionId), eq(articleVersions.articleId, articleId)),
      )
      .get();

    if (!version) {
      return NextResponse.json({ success: false, message: '버전 없음' }, { status: 404 });
    }

    await saveArticleVersion(db, current, '복원 전 자동 스냅샷');

    // 초판 publishedAt은 유지. status는 버전 값 복원하되 published면 초판일 유지.
    const nextStatus =
      (version.status as 'draft' | 'pending_review' | 'scheduled' | 'published' | null) ||
      current.status;
    await db
      .update(articles)
      .set({
        title: version.title,
        slug: version.slug,
        content: version.content,
        excerpt: version.excerpt,
        seoKeywords: version.seoKeywords,
        status: nextStatus || 'draft',
        targetSites: (version.targetSites as 'times' | 'wow3d' | 'both' | null) || current.targetSites,
        thumbnailKey: version.thumbnailKey,
        categoryId: version.categoryId,
        updatedAt: new Date(),
      })
      .where(eq(articles.id, articleId))
      .run();

    const restored = await db.select().from(articles).where(eq(articles.id, articleId)).get();

    return NextResponse.json({
      success: true,
      message: '이전 버전으로 복원했습니다.',
      article: restored,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : '버전 복원 오류';
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
