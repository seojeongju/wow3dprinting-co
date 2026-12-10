import type { Metadata } from 'next';
import Link from 'next/link';
import { getSessionUser } from '@/lib/auth_edge';
import AccountForm from '@/components/AccountForm';

export const runtime = 'edge';

export const metadata: Metadata = {
  title: '계정 설정',
  robots: { index: false, follow: false },
};

export default async function AdminAccountPage() {
  // 비로그인 접근은 admin 레이아웃이 로그인 화면으로 돌려보낸다
  const user = await getSessionUser();

  return (
    <div className="container mx-auto max-w-xl px-4 py-10 md:px-6 md:py-14">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black tracking-tight">계정 설정</h1>
          {user ? (
            <p className="mt-2 text-sm text-muted-foreground">
              {user.name} · {user.email} · {user.role === 'admin' ? '관리자' : '편집자'}
            </p>
          ) : null}
        </div>
        <div className="flex gap-2">
          <Link href="/admin" className="rounded-lg border px-4 py-2 text-sm font-bold hover:bg-muted transition-colors">
            기사 작성
          </Link>
          <Link href="/admin/stats" className="rounded-lg border px-4 py-2 text-sm font-bold hover:bg-muted transition-colors">
            방문 통계
          </Link>
        </div>
      </header>

      <AccountForm />
    </div>
  );
}
