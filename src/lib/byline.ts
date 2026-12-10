import { stripHtmlAndMarkdown } from '@/lib/text-utils';

export interface Byline {
  /** 화면·구조화 데이터에 쓰는 이름 (기자명 또는 "매체명 편집부") */
  name: string;
  /** 실명 기자면 true → JSON-LD author를 Person으로 내보낸다 */
  isPerson: boolean;
}

// "본지 기자", "객원 기자"처럼 이름이 아닌 앞말
const NOT_A_NAME = new Set(['본지', '취재', '객원', '수습', '전문', '인턴', '담당', '선임', '수석']);

/**
 * 기사 바이라인 결정.
 * 계정 작성자가 기본 admin 계정뿐이라, 본문 끝의 "홍길동 기자" 표기를 우선 사용한다.
 */
export function resolveByline(content: string, siteTitle: string): Byline {
  const tail = stripHtmlAndMarkdown(content || '').slice(-300);
  const matches = Array.from(tail.matchAll(/(?:^|[\s([=/·|:：,])([가-힣]{2,4})\s?기자(?![가-힣])/g));

  for (let i = matches.length - 1; i >= 0; i--) {
    const name = matches[i][1];
    if (!NOT_A_NAME.has(name)) return { name: `${name} 기자`, isPerson: true };
  }

  return { name: `${siteTitle} 편집부`, isPerson: false };
}
