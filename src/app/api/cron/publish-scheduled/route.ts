import { NextRequest, NextResponse } from 'next/server';
import { getBindingsEnv } from '@/lib/admin-auth';
import { promoteDueScheduledArticles } from '@/lib/article-lifecycle';
import { getDb } from '@/lib/db';

export const runtime = 'edge';

/**
 * 예약 발행 승격.
 * Authorization: Bearer <CRON_SECRET> 또는 ?secret=
 * Cloudflare Cron Triggers / 외부 스케줄러에서 호출.
 */
export async function GET(req: NextRequest) {
  try {
    const env = getBindingsEnv() as Record<string, unknown>;
    const expected = typeof env.CRON_SECRET === 'string' ? env.CRON_SECRET : '';
    const header = req.headers.get('authorization') || '';
    const bearer = header.startsWith('Bearer ') ? header.slice(7) : '';
    const querySecret = req.nextUrl.searchParams.get('secret') || '';

    if (!expected) {
      return NextResponse.json(
        { success: false, message: 'CRON_SECRET이 설정되지 않았습니다.' },
        { status: 500 },
      );
    }

    if (bearer !== expected && querySecret !== expected) {
      return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
    }

    const db = getDb();
    const result = await promoteDueScheduledArticles(db);
    return NextResponse.json({ success: true, ...result, at: new Date().toISOString() });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'cron 오류';
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  return GET(req);
}
