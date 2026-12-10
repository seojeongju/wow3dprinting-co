import { NextResponse } from 'next/server';
import { getSessionUser } from '@/lib/auth_edge';
import { applyCategoryReorg, getCategoryReorgPreview } from '@/lib/category-reorg';

export const runtime = 'edge';

async function requireAdmin() {
  const user = await getSessionUser();
  return user?.role === 'admin';
}

/** 카테고리 정리안 미리 보기 */
export async function GET() {
  if (!(await requireAdmin())) {
    return NextResponse.json({ success: false, message: '관리자 로그인이 필요합니다.' }, { status: 401 });
  }
  try {
    return NextResponse.json({ success: true, preview: await getCategoryReorgPreview() });
  } catch (error) {
    console.error('Category reorg preview error:', error);
    return NextResponse.json({ success: false, message: '정리안을 불러오지 못했습니다.' }, { status: 500 });
  }
}

/** 카테고리 정리안 적용 */
export async function POST() {
  if (!(await requireAdmin())) {
    return NextResponse.json({ success: false, message: '관리자 로그인이 필요합니다.' }, { status: 401 });
  }
  try {
    const result = await applyCategoryReorg();
    return NextResponse.json({ success: true, ...result });
  } catch (error) {
    console.error('Category reorg apply error:', error);
    return NextResponse.json({ success: false, message: '카테고리를 정리하지 못했습니다.' }, { status: 500 });
  }
}
