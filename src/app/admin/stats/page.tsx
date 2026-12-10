import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { getPageViewStats, type PageViewStats } from '@/lib/page-views';
import type { SiteId } from '@/lib/seo';

export const runtime = 'edge';

export const metadata: Metadata = {
  title: '방문 통계',
  robots: { index: false, follow: false },
};

const RANGES = [7, 30, 90] as const;
const SITES = [
  { id: 'all', label: '전체' },
  { id: 'times', label: '3D프린팅타임즈 (.co.kr)' },
  { id: 'wow3d', label: '와우3D프린팅타임즈 (.com)' },
] as const;
const SITE_HOSTS: Record<SiteId, string> = {
  times: 'https://wow3dprinting.co.kr',
  wow3d: 'https://wow3dprinting.com',
};

const formatNumber = (value: number) => value.toLocaleString('ko-KR');
const formatDay = (day: string) => `${Number(day.slice(5, 7))}.${Number(day.slice(8, 10))}`;

function FilterLinks<T extends string | number>({
  label,
  options,
  current,
  hrefFor,
}: {
  label: string;
  options: ReadonlyArray<{ value: T; label: string }>;
  current: T;
  hrefFor: (value: T) => string;
}) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-1 rounded-lg bg-muted p-1">
      {options.map((option) => (
        <Link
          key={option.value}
          href={hrefFor(option.value)}
          aria-current={option.value === current ? 'page' : undefined}
          className={`rounded-md px-3 py-1.5 text-sm font-bold transition-colors ${
            option.value === current
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          {option.label}
        </Link>
      ))}
    </nav>
  );
}

function StatTile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-lg border p-5">
      <p className="text-sm font-bold text-muted-foreground">{label}</p>
      <p className="mt-1 text-3xl font-black tracking-tight tabular-nums">{value}</p>
      {note ? <p className="mt-1 text-xs text-muted-foreground">{note}</p> : null}
    </div>
  );
}

/** 날짜별 페이지뷰 막대 차트 (막대에 올리면 값이 보인다) */
function DailyChart({ daily }: { daily: PageViewStats['daily'] }) {
  const max = Math.max(...daily.map((row) => row.views), 1);
  const labelEvery = Math.ceil(daily.length / 8);

  return (
    <figure>
      <div className="flex items-stretch gap-3">
        <div aria-hidden="true" className="flex h-56 flex-col justify-between text-right text-xs tabular-nums text-muted-foreground">
          <span>{formatNumber(max)}</span>
          <span>0</span>
        </div>
        <div className="min-w-0 flex-1">
          <ol className="flex h-56 items-end gap-[2px] border-b border-foreground/20">
            {daily.map((row) => (
              <li key={row.day} tabIndex={0} className="group relative flex h-full min-w-0 flex-1 items-end justify-center outline-none">
                <span
                  className="block w-full max-w-10 rounded-t-[4px] bg-foreground/75 transition-colors group-hover:bg-foreground group-focus-visible:bg-foreground"
                  style={{ height: `${(row.views / max) * 100}%`, minHeight: row.views > 0 ? 2 : 0 }}
                />
                <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-foreground px-2 py-1 text-xs font-bold text-background group-hover:block group-focus-visible:block">
                  {formatDay(row.day)} · {formatNumber(row.views)}회
                </span>
              </li>
            ))}
          </ol>
          <ol aria-hidden="true" className="mt-1.5 flex gap-[2px] text-xs tabular-nums text-muted-foreground">
            {daily.map((row, index) => (
              <li key={row.day} className="relative h-4 min-w-0 flex-1">
                {(daily.length - 1 - index) % labelEvery === 0 ? (
                  <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap">{formatDay(row.day)}</span>
                ) : null}
              </li>
            ))}
          </ol>
        </div>
      </div>
      <details className="mt-4 text-sm">
        <summary className="w-fit cursor-pointer font-bold text-muted-foreground hover:text-foreground">표로 보기</summary>
        <table className="mt-3 w-full max-w-xs text-left tabular-nums">
          <thead>
            <tr className="border-b text-muted-foreground">
              <th scope="col" className="py-1.5 font-bold">날짜</th>
              <th scope="col" className="py-1.5 text-right font-bold">페이지뷰</th>
            </tr>
          </thead>
          <tbody>
            {[...daily].reverse().map((row) => (
              <tr key={row.day} className="border-b border-muted">
                <td className="py-1.5">{row.day}</td>
                <td className="py-1.5 text-right">{formatNumber(row.views)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

function RankTable({
  caption,
  head,
  rows,
  empty,
}: {
  caption: string;
  head: string;
  rows: Array<{ key: string; label: ReactNode; views: number }>;
  empty: string;
}) {
  const max = Math.max(...rows.map((row) => row.views), 1);
  return (
    <section>
      <h2 className="mb-2 border-b border-foreground pb-3 text-lg font-bold">{caption}</h2>
      {rows.length === 0 ? (
        <p className="py-8 text-sm text-muted-foreground">{empty}</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="sr-only">
            <tr>
              <th scope="col">{head}</th>
              <th scope="col">페이지뷰</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className="border-b border-muted align-top">
                <td className="py-3 pr-4">
                  <div className="min-w-0 break-words font-medium">{row.label}</div>
                  <div aria-hidden="true" className="mt-2 h-1 rounded-full bg-foreground/60" style={{ width: `${(row.views / max) * 100}%` }} />
                </td>
                <td className="w-20 py-3 text-right font-bold tabular-nums">{formatNumber(row.views)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

export default async function AdminStatsPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string; site?: string }>;
}) {
  const params = await searchParams;
  const days = RANGES.find((range) => String(range) === params.days) ?? 30;
  const site = SITES.find((option) => option.id === params.site)?.id ?? 'all';
  const stats = await getPageViewStats(days, site);

  const hrefFor = (next: { days?: number; site?: string }) =>
    `/admin/stats?days=${next.days ?? days}&site=${next.site ?? site}`;

  const daily = stats?.daily ?? [];
  const total = daily.reduce((sum, row) => sum + row.views, 0);
  const today = daily.at(-1)?.views ?? 0;
  const yesterday = daily.at(-2)?.views ?? 0;
  const deviceTotal = stats?.devices.reduce((sum, row) => sum + row.views, 0) ?? 0;
  const mobile = stats?.devices.find((row) => row.device === 'mobile')?.views ?? 0;

  return (
    <div className="container mx-auto px-4 py-10 md:px-6 md:py-14">
      <header className="mb-8 flex flex-col gap-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-3xl font-black tracking-tight">방문 통계</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              사람이 연 페이지뷰만 집계합니다. 검색 로봇과 로그인한 운영자는 제외되며, 쿠키나 개인정보는 저장하지 않습니다.
            </p>
          </div>
          <Link href="/admin" className="rounded-lg border px-4 py-2 text-sm font-bold hover:bg-muted transition-colors">
            기사 작성으로
          </Link>
        </div>
        <div className="flex flex-wrap gap-3">
          <FilterLinks
            label="기간"
            current={days}
            options={RANGES.map((range) => ({ value: range, label: `최근 ${range}일` }))}
            hrefFor={(value) => hrefFor({ days: value })}
          />
          <FilterLinks
            label="사이트"
            current={site}
            options={SITES.map((option) => ({ value: option.id, label: option.label }))}
            hrefFor={(value) => hrefFor({ site: value })}
          />
        </div>
      </header>

      {!stats ? (
        <p className="rounded-lg border border-dashed py-20 text-center text-sm text-muted-foreground">
          아직 집계된 방문 기록이 없습니다. 방문자가 페이지를 열면 자동으로 쌓이기 시작합니다.
        </p>
      ) : (
        <div className="flex flex-col gap-12">
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatTile label="오늘" value={formatNumber(today)} note={`어제 ${formatNumber(yesterday)}`} />
            <StatTile label={`최근 ${days}일 합계`} value={formatNumber(total)} />
            <StatTile label="하루 평균" value={formatNumber(Math.round(total / days))} />
            <StatTile
              label="모바일 비중"
              value={deviceTotal ? `${Math.round((mobile / deviceTotal) * 100)}%` : '–'}
              note={deviceTotal ? `모바일 ${formatNumber(mobile)} · PC ${formatNumber(deviceTotal - mobile)}` : undefined}
            />
          </div>

          <section>
            <h2 className="mb-6 border-b border-foreground pb-3 text-lg font-bold">날짜별 페이지뷰</h2>
            <DailyChart daily={daily} />
          </section>

          <div className="grid grid-cols-1 gap-12 lg:grid-cols-12">
            <div className="lg:col-span-7">
              <RankTable
                caption="많이 본 페이지"
                head="페이지"
                empty="이 기간에 기록된 페이지가 없습니다."
                rows={stats.topPages.map((row) => ({
                  key: `${row.site}${row.path}`,
                  views: row.views,
                  label: (
                    <>
                      <a href={`${SITE_HOSTS[row.site]}${encodeURI(row.path)}`} className="hover:underline">
                        {row.title ?? (row.path === '/' ? '홈' : row.path)}
                      </a>
                      <span className="ml-2 text-xs text-muted-foreground">{row.site === 'wow3d' ? '.com' : '.co.kr'}</span>
                    </>
                  ),
                }))}
              />
            </div>
            <div className="lg:col-span-5">
              <RankTable
                caption="유입 경로"
                head="도메인"
                empty="외부에서 들어온 방문이 아직 없습니다."
                rows={stats.referrers.map((row) => ({ key: row.referrer, views: row.views, label: row.referrer }))}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
