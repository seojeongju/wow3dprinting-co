import { NextRequest, NextResponse } from 'next/server';
import { getDb } from '@/lib/db';
import { users } from '@/lib/db/schema';
import { eq } from 'drizzle-orm';
import { cookies } from 'next/headers';
import { AUTH_COOKIE_NAME, getSessionSecret, getSessionUser } from '@/lib/auth_edge';
import {
  SESSION_MAX_AGE_SECONDS,
  createSessionToken,
  hashPassword,
  isHashedPassword,
  verifyPassword,
} from '@/lib/session';

export const runtime = 'edge';

const LOGIN_FAILED = '이메일 또는 비밀번호가 일치하지 않습니다.';
const MIN_PASSWORD_LENGTH = 8;
const MAX_PASSWORD_LENGTH = 200;

async function setSessionCookie(userId: string, passwordHash: string) {
  const token = await createSessionToken(userId, passwordHash, getSessionSecret());
  (await cookies()).set(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    maxAge: SESSION_MAX_AGE_SECONDS,
    path: '/',
  });
}

/** 현재 세션 스태프 정보 */
export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user || (user.role !== 'admin' && user.role !== 'editor')) {
      return NextResponse.json({ success: false, authenticated: false }, { status: 401 });
    }
    return NextResponse.json({
      success: true,
      authenticated: true,
      user: { id: user.id, name: user.name, email: user.email, role: user.role },
    });
  } catch (error) {
    console.error('Session me error:', error);
    return NextResponse.json({ success: false, message: '세션 조회 오류' }, { status: 500 });
  }
}

/**
 * 로그인 로직 (POST)
 */
export async function POST(request: NextRequest) {
  try {
    const { email, password } = await request.json() as any;
    if (typeof email !== 'string' || typeof password !== 'string' || !email || !password) {
      return NextResponse.json({ message: LOGIN_FAILED }, { status: 401 });
    }

    const db = getDb();

    // 1. 사용자 조회 + 비밀번호 검증 (계정 존재 여부는 응답으로 구분하지 않는다)
    const user = await db.select().from(users).where(eq(users.email, email)).get();
    if (!user || !(await verifyPassword(password, user.passwordHash))) {
      return NextResponse.json({ message: LOGIN_FAILED }, { status: 401 });
    }

    // 2. 평문으로 저장돼 있던 비밀번호는 로그인 성공 시 해시로 교체
    let passwordHash = user.passwordHash;
    if (!isHashedPassword(passwordHash)) {
      passwordHash = await hashPassword(password);
      await db.update(users).set({ passwordHash }).where(eq(users.id, user.id));
    }

    // 3. 서명된 세션 쿠키 발급 (HttpOnly, Secure, SameSite)
    const response = NextResponse.json({
      message: '로그인 성공!',
      user: { id: user.id, name: user.name, role: user.role }
    });

    await setSessionCookie(user.id, passwordHash);

    return response;
  } catch (error) {
    console.error('Login Error:', error);
    return NextResponse.json({ message: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}

/**
 * 비밀번호 변경 (PATCH) — 로그인한 본인만, 현재 비밀번호 확인 후 변경한다.
 * 세션 서명에 비밀번호 해시가 들어가므로 다른 기기의 세션은 모두 끊기고,
 * 이 브라우저에는 새 세션 쿠키를 다시 내려 준다.
 */
export async function PATCH(request: NextRequest) {
  try {
    const user = await getSessionUser();
    if (!user || (user.role !== 'admin' && user.role !== 'editor')) {
      return NextResponse.json({ message: '로그인이 필요합니다.' }, { status: 401 });
    }

    const { currentPassword, newPassword } = (await request.json()) as {
      currentPassword?: unknown;
      newPassword?: unknown;
    };
    if (typeof currentPassword !== 'string' || typeof newPassword !== 'string') {
      return NextResponse.json({ message: '현재 비밀번호와 새 비밀번호를 입력하세요.' }, { status: 400 });
    }
    if (!(await verifyPassword(currentPassword, user.passwordHash))) {
      return NextResponse.json({ message: '현재 비밀번호가 일치하지 않습니다.' }, { status: 400 });
    }
    if (newPassword.length < MIN_PASSWORD_LENGTH || newPassword.length > MAX_PASSWORD_LENGTH) {
      return NextResponse.json(
        { message: `새 비밀번호는 ${MIN_PASSWORD_LENGTH}자 이상이어야 합니다.` },
        { status: 400 },
      );
    }
    if (newPassword === currentPassword) {
      return NextResponse.json({ message: '현재 비밀번호와 다른 비밀번호를 입력하세요.' }, { status: 400 });
    }

    const passwordHash = await hashPassword(newPassword);
    await getDb().update(users).set({ passwordHash }).where(eq(users.id, user.id));
    await setSessionCookie(user.id, passwordHash);

    return NextResponse.json({ message: '비밀번호를 변경했습니다.' });
  } catch (error) {
    console.error('Password change error:', error);
    return NextResponse.json({ message: '서버 오류가 발생했습니다.' }, { status: 500 });
  }
}

/**
 * 로그아웃 로직 (DELETE)
 */
export async function DELETE() {
  const response = NextResponse.json({ message: '로그아웃 성공!' });
  (await cookies()).delete(AUTH_COOKIE_NAME);
  return response;
}
