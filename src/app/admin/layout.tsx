import type { ReactNode } from 'react';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { getSessionUser } from '@/lib/auth_edge';

/** Cloudflare next-on-pages: 클라이언트 전용 /admin 페이지에도 Edge 런타임이 필요 */
export const runtime = 'edge';

export default async function AdminLayout({ children }: { children: ReactNode }) {
  // 로그인 화면을 뺀 /admin 전체는 운영자 세션이 없으면 로그인으로 돌려보낸다
  const pathname = (await headers()).get('x-pathname') || '';
  if (pathname.startsWith('/admin') && !pathname.startsWith('/admin/login')) {
    const user = await getSessionUser();
    if (user?.role !== 'admin' && user?.role !== 'editor') {
      redirect('/admin/login');
    }
  }
  return children;
}
