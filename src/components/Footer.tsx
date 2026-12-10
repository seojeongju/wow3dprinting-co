import Link from 'next/link';
import { getSessionUser } from '@/lib/auth_edge';
import LogoutButton from './LogoutButton';
import { headers } from 'next/headers';
import { getSiteContext } from '@/lib/seo';
import { getNavCategories } from '@/lib/nav';

export default async function Footer() {
  const headersList = await headers();
  const { isWow3d, siteId } = getSiteContext(headersList.get('host') || '');

  const [user, navCategories] = await Promise.all([
    getSessionUser(),
    getNavCategories(siteId),
  ]);
  const isAdmin = user?.role === 'admin' || user?.role === 'editor';

  // 사이트별 발행 정보 (신문법상 인터넷신문 필수 게재사항)
  const siteInfo = isWow3d
    ? {
        name: '와우3D프린팅타임즈',
        desc: '와우3D프린팅타임즈는 3D 프린팅 기술, 적층 제조 혁신, 미래 제조업의 흐름을 독자들에게 빠르고 정확하게 전달합니다.',
        address: '경북 구미시 산호대로 253 구미첨단의료기술타워 606호',
        regNumber: '경북,아00661',
        publisher: '김순희',
        youthManager: '김순희',
        regDate: '2021년 12월 15일',
        phone: '(+82) 54-464-3137',
        email: 'wow3d16@naver.com',
        copyright: '© 2021-2026 와우3D프린팅타임즈',
        primaryColor: '#FF5D00',
      }
    : {
        name: '3D프린팅타임즈',
        desc: '3D프린팅타임즈는 적층 제조, 인공지능, 로봇 자동화의 흐름을 독자들에게 빠르고 정확하게 전달합니다. 복잡한 기술을 알기 쉽게 풀어냅니다.',
        address: '서울특별시 마포구 독막로93, 4층',
        regNumber: '서울, 아03616',
        publisher: '김순희',
        youthManager: '김순희',
        regDate: '2015년 3월 05일',
        phone: '(+82) 2-3144-3137',
        email: '3dcookiehd@naver.com',
        copyright: '© 2015-2026 3D프린팅타임즈',
        primaryColor: '#00D1FF',
      };

  const linkClass = 'text-[#495057] hover:text-[#212529] hover:underline transition-colors';

  return (
    <footer className="w-full border-t border-[#F1F3F5] bg-white py-14 md:py-20 text-left">
      <div className="container mx-auto px-4 md:px-6">
        <div className="grid grid-cols-1 gap-10 md:grid-cols-4 mb-12">
          <div className="md:col-span-2 flex flex-col gap-4">
            <Link href="/" className="text-2xl font-black tracking-tighter w-fit" style={{ color: siteInfo.primaryColor }}>
              {siteInfo.name}
            </Link>
            <p className="text-sm leading-relaxed max-w-md text-[#495057]">
              {siteInfo.desc}
            </p>
          </div>

          <nav aria-label="섹션" className="flex flex-col gap-4">
            <h2 className="text-sm font-bold text-[#212529]">섹션</h2>
            <ul className="flex flex-col gap-2.5 text-sm">
              <li><Link href="/" className={linkClass}>전체기사</Link></li>
              {navCategories.map((category) => (
                <li key={category.slug}>
                  <Link href={`/category/${category.slug}`} className={linkClass}>{category.name}</Link>
                </li>
              ))}
            </ul>
          </nav>

          <nav aria-label="정책 및 문의" className="flex flex-col gap-4">
            <h2 className="text-sm font-bold text-[#212529]">정책 · 문의</h2>
            <ul className="flex flex-col gap-2.5 text-sm">
              <li><Link href="/policy/privacy" className={linkClass}>개인정보처리방침</Link></li>
              <li><Link href="/policy/terms" className={linkClass}>이용약관</Link></li>
              <li><a href={`mailto:${siteInfo.email}`} className={linkClass}>기사제보 · 광고문의</a></li>
            </ul>
          </nav>
        </div>

        {/* 발행 정보 */}
        <div className="pt-8 border-t border-[#F1F3F5]">
          <address className="not-italic text-[13px] leading-loose text-[#495057] flex flex-wrap gap-x-5">
            <span>제호: {siteInfo.name}</span>
            <span>등록번호: {siteInfo.regNumber}</span>
            <span>등록·발행일: {siteInfo.regDate}</span>
            <span>발행인: {siteInfo.publisher}</span>
            <span>편집인: {siteInfo.publisher}</span>
            <span>청소년보호책임자: {siteInfo.youthManager}</span>
            <span>발행소: {siteInfo.address}</span>
            <span>전화: {siteInfo.phone}</span>
            <span>이메일: {siteInfo.email}</span>
          </address>

          <div className="mt-6 flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
            <p className="text-[13px] text-[#495057]">
              {siteInfo.copyright}. 모든 콘텐츠(기사·사진)의 무단 전재 및 재배포를 금합니다.
            </p>
            {isAdmin ? <LogoutButton /> : null}
          </div>
        </div>
      </div>
    </footer>
  );
}
