import { cache } from 'react';
import { cookies } from 'next/headers';
import { getRequestContext } from '@cloudflare/next-on-pages';
import { getDb } from './db';
import { users } from './db/schema';
import { eq } from 'drizzle-orm';
import { parseSessionToken, verifySessionToken } from './session';

export const AUTH_COOKIE_NAME = 'admin_session';

/** 선택 환경변수 SESSION_SECRET — 설정하면 세션 서명 키에 추가로 섞인다 */
export function getSessionSecret() {
  try {
    const env = (getRequestContext() as unknown as { env?: Record<string, string | undefined> })?.env;
    return env?.SESSION_SECRET || process.env.SESSION_SECRET || '';
  } catch {
    return process.env.SESSION_SECRET || '';
  }
}

/**
 * 서명된 세션 쿠키를 검증해 로그인 사용자를 돌려준다.
 * 헤더·푸터·페이지가 같은 요청에서 함께 호출하므로 cache()로 한 번만 조회한다.
 */
export const getSessionUser = cache(async () => {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;
    if (!token) return null;

    const parsed = parseSessionToken(token);
    if (!parsed) return null;

    const db = getDb();
    const user = await db.select().from(users).where(eq(users.id, parsed.userId)).get();
    if (!user) return null;

    const valid = await verifySessionToken(parsed, user.passwordHash, getSessionSecret());
    return valid ? user : null;
  } catch (error) {
    console.error('getSessionUser failed:', error);
    return null;
  }
});

/**
 * 관리자 권한 확인
 */
export async function isAdmin() {
  const user = await getSessionUser();
  return user?.role === 'admin';
}

/**
 * 편집자 이상 권한 확인 (Admin, Editor)
 */
export async function isEditor() {
  const user = await getSessionUser();
  return user?.role === 'admin' || user?.role === 'editor';
}
