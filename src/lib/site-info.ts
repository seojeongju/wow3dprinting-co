import type { SiteId } from '@/lib/seo';

/** 사이트별 발행 정보 (신문법상 인터넷신문 필수 게재사항) */
const SITE_INFO = {
  wow3d: {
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
  },
  times: {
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
  },
} as const;

export type SiteInfo = (typeof SITE_INFO)[SiteId];

/** 기사제보·광고문의 메일 링크 (기본 메일 앱에서 제목이 채워진 새 메일로 열린다) */
export function buildContactMailto(info: Pick<SiteInfo, 'name' | 'email'>) {
  return `mailto:${info.email}?subject=${encodeURIComponent(`[${info.name}] 기사제보 · 광고문의`)}`;
}

export function getSiteInfo(siteId: SiteId): SiteInfo {
  return SITE_INFO[siteId];
}
