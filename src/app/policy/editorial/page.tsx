import type { Metadata } from 'next';
import { headers } from 'next/headers';
import Link from 'next/link';
import { getSiteInfo } from '@/lib/site-info';
import { getSiteContext } from '@/lib/seo';

export const runtime = 'edge';

export async function generateMetadata(): Promise<Metadata> {
  const headersList = await headers();
  const { baseUrl, siteTitle } = getSiteContext(headersList.get('host') || '');
  const description = `${siteTitle} 편집원칙과 정정보도 안내입니다.`;
  return {
    title: '편집원칙 · 정정보도',
    description,
    alternates: { canonical: `${baseUrl}/policy/editorial` },
    openGraph: {
      title: `편집원칙 · 정정보도 | ${siteTitle}`,
      description,
      url: `${baseUrl}/policy/editorial`,
      siteName: siteTitle,
      locale: 'ko_KR',
      type: 'website',
    },
  };
}

export default async function EditorialPolicyPage() {
  const headersList = await headers();
  const { siteId, siteTitle } = getSiteContext(headersList.get('host') || '');
  const info = getSiteInfo(siteId);
  const lastUpdated = '2026년 4월 1일';

  return (
    <div className="container mx-auto px-4 py-20 md:px-6 max-w-4xl min-h-screen">
      <header className="mb-16 border-b pb-10">
        <h1 className="text-4xl font-black tracking-tighter mb-4">편집원칙 · 정정보도</h1>
        <p className="text-sm text-muted-foreground font-medium">최종 수정일: {lastUpdated}</p>
      </header>

      <div className="prose prose-lg max-w-none text-muted-foreground leading-relaxed space-y-12">
        <section>
          <h2 className="text-xl font-bold text-foreground mb-4 border-l-4 border-primary pl-4">
            1. 편집 원칙
          </h2>
          <ul className="list-disc pl-6 space-y-2">
            <li>사실과 출처를 확인하고, 미확인 내용은 단정하지 않습니다.</li>
            <li>이해관계가 있는 보도는 독자가 알 수 있도록 맥락을 밝힙니다.</li>
            <li>기술·산업 기사는 전문 용어를 풀어 쓰고, 과장된 마케팅 표현을 피합니다.</li>
            <li>의견·해설은 뉴스와 구분하고, 근거가 되는 자료·수치를 제시합니다.</li>
          </ul>
        </section>

        <section>
          <h2 className="text-xl font-bold text-foreground mb-4 border-l-4 border-primary pl-4">
            2. AI 활용 고지
          </h2>
          <p>
            {siteTitle}는 초안 작성·요약·교정에 AI를 활용할 수 있습니다. 최종 발행 전
            편집자가 사실·표현·출처를 검토하며, 책임은 매체에 있습니다.
          </p>
        </section>

        <section>
          <h2 className="text-xl font-bold text-foreground mb-4 border-l-4 border-primary pl-4">
            3. 정정·반론 보도
          </h2>
          <p>
            기사에 사실 오류가 있거나 반론을 요청하실 경우, 아래 연락처로 제목·URL·요청
            내용을 보내 주세요. 확인 후 신속히 정정하거나 반론 기회를 제공합니다.
          </p>
          <ul className="list-disc pl-6 space-y-2">
            <li>
              이메일:{' '}
              <a href={`mailto:${info.email}`} className="underline underline-offset-4">
                {info.email}
              </a>
            </li>
            <li>전화: {info.phone}</li>
          </ul>
        </section>

        <section>
          <h2 className="text-xl font-bold text-foreground mb-4 border-l-4 border-primary pl-4">
            4. 관련 정책
          </h2>
          <p>
            <Link href="/policy/terms" className="underline underline-offset-4">
              이용약관
            </Link>
            {' · '}
            <Link href="/policy/privacy" className="underline underline-offset-4">
              개인정보처리방침
            </Link>
            {' · '}
            <Link href="/about" className="underline underline-offset-4">
              매체 소개
            </Link>
          </p>
        </section>
      </div>
    </div>
  );
}
