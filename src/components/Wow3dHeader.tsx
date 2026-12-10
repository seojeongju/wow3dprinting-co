import Link from 'next/link';
import { BarChart3, Menu, PlusCircle, Search, UserCog } from 'lucide-react';
import { getSessionUser } from '@/lib/auth_edge';
import { getNavCategories } from '@/lib/nav';
import { buildContactMailto, getSiteInfo } from '@/lib/site-info';

const MAX_NAV_CATEGORIES = 6;

/** 출력 중인 조형물과 빌드 플레이트를 본뜬 제호 심볼 */
function LayerMark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 28 28" aria-hidden="true" className={className}>
      <rect x="9" y="2" width="13" height="4.5" rx="2.25" fill="var(--primary)" />
      <rect x="4" y="8.5" width="20" height="4.5" rx="2.25" fill="var(--primary)" />
      <rect x="4" y="15" width="20" height="4.5" rx="2.25" fill="var(--primary)" />
      <rect x="1" y="22.5" width="26" height="3.5" rx="1.75" fill="var(--foreground)" />
    </svg>
  );
}

/** 와우3D프린팅타임즈(wow3dprinting.com) 헤더 — .co.kr은 Header를 쓴다 */
export default async function Wow3dHeader() {
  const [user, navCategories] = await Promise.all([
    getSessionUser(),
    getNavCategories('wow3d'),
  ]);
  const isAdmin = user?.role === 'admin' || user?.role === 'editor';
  const siteInfo = getSiteInfo('wow3d');
  const contactHref = buildContactMailto(siteInfo);

  const navLinks = [
    { href: '/', label: '전체기사' },
    ...navCategories.slice(0, MAX_NAV_CATEGORIES).map((category) => ({
      href: `/category/${category.slug}`,
      label: category.name,
    })),
    { href: '/about', label: '매체 소개' },
  ];

  const today = new Date().toLocaleDateString('ko-KR', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'long',
  });

  return (
    <header className="w3-header sticky top-0 z-50 w-full">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-foreground focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-background"
      >
        본문 바로가기
      </a>
      <div className="container mx-auto px-4 md:px-6">
        <div className="flex h-16 md:h-[4.5rem] items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-8 xl:gap-10">
            <Link href="/" aria-label="와우3D프린팅타임즈 홈" className="flex shrink-0 items-center gap-2.5">
              <LayerMark className="h-8 w-8 md:h-9 md:w-9" />
              <span className="w3-display text-[1.375rem] md:text-[1.625rem] leading-none text-foreground">
                와우3D프린팅타임즈
              </span>
            </Link>

            <nav aria-label="주요 메뉴" className="hidden lg:flex items-center gap-7 text-[15px] font-semibold text-foreground">
              {navLinks.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="border-b-[3px] border-transparent py-2 hover:border-primary transition-colors"
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-1 md:gap-2">
            <time className="hidden xl:block mr-3 text-sm text-muted-foreground">{today}</time>

            <form
              action="/search"
              method="get"
              role="search"
              className="hidden md:flex h-10 items-center rounded-lg border border-[var(--w3-line)] bg-background focus-within:border-foreground transition-colors"
            >
              <label htmlFor="wow3d-header-search" className="sr-only">기사 검색</label>
              <input
                id="wow3d-header-search"
                type="search"
                name="q"
                maxLength={60}
                placeholder="기사 검색"
                className="h-full w-36 xl:w-44 min-w-0 bg-transparent pl-3.5 text-sm outline-none placeholder:text-muted-foreground"
              />
              <button type="submit" aria-label="검색" className="flex h-full w-10 items-center justify-center text-muted-foreground hover:text-foreground">
                <Search className="h-4 w-4" />
              </button>
            </form>
            <Link href="/search" aria-label="기사 검색" className="md:hidden rounded-lg p-2.5 text-foreground hover:bg-muted transition-colors">
              <Search className="h-6 w-6" />
            </Link>

            {isAdmin && (
              <Link
                href="/admin/stats"
                aria-label="방문 통계"
                title="방문 통계"
                className="hidden sm:block rounded-lg p-2.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
              >
                <BarChart3 className="h-6 w-6" />
              </Link>
            )}
            {isAdmin ? (
              <>
                <Link
                  href="/admin/account"
                  aria-label="계정 설정"
                  title="계정 설정 · 비밀번호 변경"
                  className="rounded-lg p-2.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                >
                  <UserCog className="h-6 w-6" />
                </Link>
                <Link href="/admin" className="w3-button hidden sm:inline-flex gap-2 px-3.5 py-2 text-sm">
                  <PlusCircle className="h-4 w-4" />
                  기사 작성
                </Link>
              </>
            ) : (
              <Link
                href="/admin/login"
                rel="nofollow"
                aria-label="관리자 로그인"
                title="관리자 로그인"
                className="rounded-lg p-2.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
              >
                <UserCog className="h-6 w-6" />
              </Link>
            )}

            {/* 모바일 메뉴 (JS 없이 동작) */}
            <details className="lg:hidden">
              <summary aria-label="메뉴 열기" className="list-none [&::-webkit-details-marker]:hidden cursor-pointer rounded-lg p-2.5 text-foreground hover:bg-muted transition-colors">
                <Menu className="h-6 w-6" />
              </summary>
              <nav aria-label="모바일 메뉴" className="absolute left-0 right-0 top-full border-b border-[var(--w3-line)] bg-background shadow-lg">
                <ul className="container mx-auto flex flex-col divide-y divide-[var(--w3-line)] px-4 py-2">
                  {navLinks.map((link) => (
                    <li key={link.href}>
                      <Link href={link.href} className="block py-3.5 text-base font-semibold text-foreground">
                        {link.label}
                      </Link>
                    </li>
                  ))}
                  <li>
                    <a href={contactHref} className="block py-3.5 text-base font-semibold text-foreground">
                      기사제보 · 광고문의
                    </a>
                  </li>
                  {isAdmin && (
                    <li>
                      <Link href="/admin/stats" className="block py-3.5 text-base font-semibold text-foreground">
                        방문 통계
                      </Link>
                    </li>
                  )}
                  {isAdmin && (
                    <li>
                      <Link href="/admin/account" className="block py-3.5 text-base font-semibold text-foreground">
                        계정 설정 · 비밀번호 변경
                      </Link>
                    </li>
                  )}
                  <li>
                    <Link href={isAdmin ? '/admin' : '/admin/login'} rel="nofollow" className="block py-3.5 text-base font-semibold text-foreground">
                      {isAdmin ? '기사 작성' : '관리자 로그인'}
                    </Link>
                  </li>
                </ul>
              </nav>
            </details>
          </div>
        </div>
      </div>
    </header>
  );
}
