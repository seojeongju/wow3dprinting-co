import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { getSiteInfo } from '@/lib/site-info';
import { getSiteContext } from '@/lib/seo';

export const runtime = 'edge';

export async function generateMetadata(): Promise<Metadata> {
  const headersList = await headers();
  const { siteTitle, baseUrl, siteId } = getSiteContext(headersList.get('host') || '');
  const info = getSiteInfo(siteId);
  return {
    title: '매체 소개',
    description: info.desc,
    alternates: { canonical: `${baseUrl}/about` },
    openGraph: {
      title: `매체 소개 | ${siteTitle}`,
      description: info.desc,
      url: `${baseUrl}/about`,
      siteName: siteTitle,
      locale: 'ko_KR',
      type: 'website',
    },
  };
}

export default async function AboutPage() {
  const headersList = await headers();
  const { siteId, siteTitle } = getSiteContext(headersList.get('host') || '');
  const info = getSiteInfo(siteId);

  return (
    <div className="container mx-auto px-4 py-20 md:px-6 max-w-4xl min-h-screen">
      <header className="mb-16 border-b pb-10">
        <p className="text-sm font-bold text-muted-foreground mb-2">{siteTitle}</p>
        <h1 className="text-4xl font-black tracking-tighter mb-4">매체 소개</h1>
        <p className="text-base text-muted-foreground leading-relaxed max-w-2xl">{info.desc}</p>
      </header>

      <div className="prose prose-lg max-w-none text-muted-foreground leading-relaxed space-y-12">
        <section>
          <h2 className="text-xl font-bold text-foreground mb-4 border-l-4 border-primary pl-4">
            발행 정보
          </h2>
          <dl className="grid gap-3 text-sm not-prose sm:grid-cols-[8rem_1fr]">
            <dt className="font-bold text-foreground">매체명</dt>
            <dd>{info.name}</dd>
            <dt className="font-bold text-foreground">등록번호</dt>
            <dd>{info.regNumber}</dd>
            <dt className="font-bold text-foreground">등록일</dt>
            <dd>{info.regDate}</dd>
            <dt className="font-bold text-foreground">발행인</dt>
            <dd>{info.publisher}</dd>
            <dt className="font-bold text-foreground">청소년보호책임자</dt>
            <dd>{info.youthManager}</dd>
            <dt className="font-bold text-foreground">소재지</dt>
            <dd>{info.address}</dd>
            <dt className="font-bold text-foreground">전화</dt>
            <dd>{info.phone}</dd>
            <dt className="font-bold text-foreground">이메일</dt>
            <dd>
              <a href={`mailto:${info.email}`} className="underline underline-offset-4">
                {info.email}
              </a>
            </dd>
          </dl>
        </section>

        <section>
          <h2 className="text-xl font-bold text-foreground mb-4 border-l-4 border-primary pl-4">
            보도 영역
          </h2>
          <p>
            3D 프린팅·적층제조, 인공지능, 로봇·자동화, 관련 산업 정책과 기업 동향을 중심으로
            기술 뉴스와 해설을 제공합니다.
          </p>
        </section>
      </div>
    </div>
  );
}
