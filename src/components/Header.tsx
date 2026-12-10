import Link from 'next/link';
import { BarChart3, Menu, PlusCircle, Search, UserCog } from 'lucide-react';
import { getSessionUser } from '@/lib/auth_edge';
import { getDb } from '@/lib/db';
import { articles } from '@/lib/db/schema';
import { and, desc, eq, or } from 'drizzle-orm';
import { getNavCategories } from '@/lib/nav';

async function getLatestTickerArticles() {
  try {
    const db = getDb();
    const results = await db
      .select({
        title: articles.title,
        slug: articles.slug,
      })
      .from(articles)
      .where(
        and(
          eq(articles.status, 'published'),
          or(eq(articles.targetSites, 'times'), eq(articles.targetSites, 'both')),
        ),
      )
      .orderBy(desc(articles.publishedAt))
      .limit(5);
    return results;
  } catch (error) {
    console.error('Ticker Fetch Error:', error);
    return [];
  }
}

/** 3D프린팅타임즈(wow3dprinting.co.kr) 헤더 — .com은 Wow3dHeader를 쓴다 */
export default async function Header() {
  const [user, tickerArticles, navCategories] = await Promise.all([
    getSessionUser(),
    getLatestTickerArticles(),
    getNavCategories('times'),
  ]);
  const isAdmin = user?.role === 'admin' || user?.role === 'editor';

  const navLinks = [
    { href: '/', label: '전체기사' },
    ...navCategories.map((category) => ({
      href: `/category/${category.slug}`,
      label: category.name,
    })),
  ];

  const today = new Date().toLocaleDateString('ko-KR', {
    timeZone: 'Asia/Seoul',
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    weekday: 'short',
  });

  return (
    <header className="sticky top-0 z-50 w-full border-b bg-background/95 backdrop-blur-xl supports-[backdrop-filter]:bg-background/80">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-50 focus:rounded-lg focus:bg-foreground focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-background"
      >
        본문 바로가기
      </a>
      <div className="container mx-auto px-4 md:px-6">
        {/* 상단 바: 최신 기사 / 날짜 */}
        <div className="hidden border-b py-2.5 text-xs md:flex justify-between items-center text-muted-foreground overflow-hidden">
          <div className="flex items-center gap-4 overflow-hidden">
            <span className="shrink-0 font-bold text-foreground">최신 기사</span>
            <div className="flex gap-6 whitespace-nowrap overflow-hidden">
              {tickerArticles.map((art) => (
                <Link key={art.slug} href={`/articles/${art.slug}`} className="hover:text-foreground hover:underline transition-colors">
                  {art.title}
                </Link>
              ))}
            </div>
          </div>
          <time className="shrink-0 border-l pl-6 ml-6">{today}</time>
        </div>

        <div className="flex h-16 md:h-20 items-center justify-between gap-6">
          <div className="flex items-center gap-10 min-w-0">
            <Link href="/" className="flex items-center gap-2.5 shrink-0" aria-label="3D프린팅타임즈 홈">
              <span className="flex items-center justify-center w-10 h-10 rounded-xl bg-primary/10 text-lg font-black text-foreground">
                3D
              </span>
              <span className="flex flex-col leading-none">
                <span className="text-xl md:text-2xl font-black tracking-tighter text-foreground">프린팅타임즈</span>
                <span className="mt-1 text-[10px] tracking-[0.3em] font-medium text-muted-foreground">3D PRINTING TIMES</span>
              </span>
            </Link>

            <nav aria-label="주요 메뉴" className="hidden lg:flex items-center gap-8 text-[15px] font-bold text-foreground/80">
              {navLinks.map((link) => (
                <Link key={link.href} href={link.href} className="py-2 border-b-2 border-transparent hover:border-primary hover:text-foreground transition-colors">
                  {link.label}
                </Link>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-3">
            <form action="/search" method="get" role="search" className="hidden md:flex items-center h-10 rounded-xl border bg-background focus-within:border-foreground transition-colors">
              <label htmlFor="header-search" className="sr-only">기사 검색</label>
              <input
                id="header-search"
                type="search"
                name="q"
                maxLength={60}
                placeholder="기사 검색"
                className="h-full w-32 xl:w-44 min-w-0 bg-transparent pl-3.5 text-sm outline-none"
              />
              <button type="submit" aria-label="검색" className="flex h-full w-10 items-center justify-center text-muted-foreground hover:text-foreground">
                <Search className="w-4 h-4" />
              </button>
            </form>
            <Link href="/search" aria-label="기사 검색" className="md:hidden p-2.5 hover:bg-muted rounded-xl transition-colors">
              <Search className="w-6 h-6" />
            </Link>

            {isAdmin && (
              <Link href="/admin/stats" aria-label="방문 통계" title="방문 통계" className="hidden sm:block p-2.5 text-muted-foreground hover:bg-muted hover:text-foreground rounded-xl transition-colors">
                <BarChart3 className="w-6 h-6" />
              </Link>
            )}
            {isAdmin && (
              <Link href="/admin" className="hidden sm:flex items-center gap-2 text-sm font-bold text-foreground bg-primary/10 px-4 py-2 rounded-xl border border-primary/20 hover:bg-primary/20 transition-colors">
                <PlusCircle className="w-4 h-4" />
                기사 작성
              </Link>
            )}
            {isAdmin && (
              <Link href="/admin/account" aria-label="계정 설정" title="계정 설정 · 비밀번호 변경" className="p-2.5 text-muted-foreground hover:bg-muted hover:text-foreground rounded-xl transition-colors">
                <UserCog className="w-6 h-6" />
              </Link>
            )}
            {!isAdmin && (
              <Link href="/admin/login" rel="nofollow" aria-label="관리자 로그인" title="관리자 로그인" className="p-2.5 text-muted-foreground hover:bg-muted hover:text-foreground rounded-xl transition-colors">
                <UserCog className="w-6 h-6" />
              </Link>
            )}

            {/* 모바일 메뉴 (JS 없이 동작) */}
            <details className="lg:hidden group">
              <summary aria-label="메뉴 열기" className="list-none [&::-webkit-details-marker]:hidden p-2.5 hover:bg-muted rounded-xl transition-colors cursor-pointer">
                <Menu className="w-6 h-6" />
              </summary>
              <nav aria-label="모바일 메뉴" className="absolute left-0 right-0 top-full border-b bg-background shadow-lg">
                <ul className="container mx-auto px-4 py-2 flex flex-col divide-y">
                  {navLinks.map((link) => (
                    <li key={link.href}>
                      <Link href={link.href} className="block py-3.5 text-base font-bold text-foreground">
                        {link.label}
                      </Link>
                    </li>
                  ))}
                  {isAdmin && (
                    <li>
                      <Link href="/admin/stats" className="block py-3.5 text-base font-bold text-foreground">
                        방문 통계
                      </Link>
                    </li>
                  )}
                  {isAdmin && (
                    <li>
                      <Link href="/admin/account" className="block py-3.5 text-base font-bold text-foreground">
                        계정 설정 · 비밀번호 변경
                      </Link>
                    </li>
                  )}
                  <li>
                    <Link href={isAdmin ? '/admin' : '/admin/login'} rel="nofollow" className="block py-3.5 text-base font-bold text-foreground">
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
