import type { Metadata } from 'next';
import Link from 'next/link';
import { getSessionUser } from '@/lib/auth_edge';
import { getCategoryReorgPreview, type CategoryReorgPreview } from '@/lib/category-reorg';
import CategoryReorgButton from '@/components/CategoryReorgButton';

export const runtime = 'edge';

export const metadata: Metadata = {
  title: '카테고리 정리',
  robots: { index: false, follow: false },
};

export default async function AdminCategoriesPage() {
  // 비로그인 접근은 admin 레이아웃이 로그인 화면으로 돌려보낸다
  const user = await getSessionUser();
  let preview: CategoryReorgPreview | null = null;
  try {
    preview = await getCategoryReorgPreview();
  } catch (error) {
    console.error('Category reorg preview error:', error);
  }

  const renames = preview?.categories.filter((category) => category.currentName !== category.name) ?? [];
  const done = preview !== null && preview.moves.length === 0 && renames.length === 0;

  return (
    <div className="container mx-auto max-w-4xl px-4 py-10 md:px-6 md:py-14">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-black tracking-tight">카테고리 정리</h1>
          <p className="mt-2 text-sm text-muted-foreground">
            기사를 주제별 카테고리로 다시 나눕니다. 기사 내용과 수정 시각은 바뀌지 않고, 적용 후에도 기사마다 다시 고칠 수 있습니다.
          </p>
        </div>
        <Link href="/admin" className="rounded-lg border px-4 py-2 text-sm font-bold hover:bg-muted transition-colors">
          기사 작성으로
        </Link>
      </header>

      {!preview ? (
        <p className="rounded-lg border border-dashed py-20 text-center text-sm text-muted-foreground">
          정리안을 불러오지 못했습니다. 잠시 후 다시 열어 주세요.
        </p>
      ) : (
        <div className="flex flex-col gap-12">
          <section>
            <h2 className="mb-2 border-b border-foreground pb-3 text-lg font-bold">정리 후 카테고리</h2>
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b text-muted-foreground">
                  <th scope="col" className="py-2 font-bold">카테고리</th>
                  <th scope="col" className="py-2 font-bold">지금 이름</th>
                  <th scope="col" className="py-2 text-right font-bold">기사 수</th>
                </tr>
              </thead>
              <tbody>
                {preview.categories.map((category) => (
                  <tr key={category.slug} className="border-b border-muted">
                    <td className="py-3 pr-4 font-bold">
                      {category.name}
                      <span className="ml-2 text-xs font-normal text-muted-foreground">/category/{category.slug}</span>
                    </td>
                    <td className="py-3 pr-4 text-muted-foreground">
                      {category.currentName === null
                        ? '새로 만듦'
                        : category.currentName === category.name
                          ? '같음'
                          : category.currentName}
                    </td>
                    <td className="py-3 text-right font-bold tabular-nums">{category.articleCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="mt-3 text-xs text-muted-foreground">
              이미 정리안과 같은 기사 {preview.unchanged}건 · 정리안에 없어 그대로 두는 기사 {preview.untouched}건
            </p>
          </section>

          {done ? (
            <p className="rounded-lg border border-dashed py-12 text-center text-sm text-muted-foreground">
              정리안이 모두 적용되어 있습니다. 더 옮길 기사가 없습니다.
            </p>
          ) : user?.role === 'admin' ? (
            <CategoryReorgButton moveCount={preview.moves.length} />
          ) : (
            <p className="text-sm text-muted-foreground">정리안 적용은 관리자 계정만 할 수 있습니다.</p>
          )}

          {preview.moves.length > 0 ? (
            <section>
              <h2 className="mb-2 border-b border-foreground pb-3 text-lg font-bold">
                옮길 기사 {preview.moves.length}건
              </h2>
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b text-muted-foreground">
                    <th scope="col" className="py-2 font-bold">기사</th>
                    <th scope="col" className="py-2 font-bold">지금</th>
                    <th scope="col" className="py-2 font-bold">정리 후</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.moves.map((move) => (
                    <tr key={move.id} className="border-b border-muted align-top">
                      <td className="py-3 pr-4">
                        <a href={`/articles/${encodeURIComponent(move.slug)}`} className="break-words font-medium hover:underline">
                          {move.title}
                        </a>
                      </td>
                      <td className="w-36 py-3 pr-4 text-muted-foreground">{move.from ?? '분류 없음'}</td>
                      <td className="w-36 py-3 font-bold">{move.to ?? '분류 없음'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}
