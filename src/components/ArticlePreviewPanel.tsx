'use client';

import { useMemo, useState } from 'react';
import { Eye, Monitor, Smartphone } from 'lucide-react';

interface ArticlePreviewPanelProps {
  title: string;
  excerpt: string;
  contentHtml: string;
  thumbnailUrl?: string | null;
  categoryName?: string;
}

/**
 * 작성 중 실시간 미리보기 (times / wow3d 스킨)
 */
export default function ArticlePreviewPanel({
  title,
  excerpt,
  contentHtml,
  thumbnailUrl,
  categoryName,
}: ArticlePreviewPanelProps) {
  const [skin, setSkin] = useState<'times' | 'wow3d'>('times');
  const [compact, setCompact] = useState(false);

  const accent = skin === 'wow3d' ? '#FF5D00' : '#00cfd1';
  const brand = skin === 'wow3d' ? '와우3D프린팅타임즈' : '3D프린팅타임즈';

  const safeHtml = useMemo(() => contentHtml || '<p class="opacity-40">본문을 작성하면 여기에 미리보기가 표시됩니다.</p>', [contentHtml]);

  return (
    <div className="flex flex-col gap-3 h-full min-h-0">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-muted-foreground">
          <Eye className="w-3.5 h-3.5" />
          Preview
        </div>
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setSkin('times')}
            className={`px-2.5 py-1 rounded-lg text-[9px] font-black ${skin === 'times' ? 'bg-cyan-500 text-white' : 'bg-muted text-muted-foreground'}`}
          >
            TIMES
          </button>
          <button
            type="button"
            onClick={() => setSkin('wow3d')}
            className={`px-2.5 py-1 rounded-lg text-[9px] font-black ${skin === 'wow3d' ? 'text-white' : 'bg-muted text-muted-foreground'}`}
            style={skin === 'wow3d' ? { background: accent } : undefined}
          >
            WOW3D
          </button>
          <button
            type="button"
            onClick={() => setCompact((v) => !v)}
            className="p-1.5 rounded-lg bg-muted text-muted-foreground"
            title={compact ? '와이드' : '모바일'}
          >
            {compact ? <Monitor className="w-3.5 h-3.5" /> : <Smartphone className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      <div
        className={`flex-1 overflow-y-auto rounded-2xl border bg-white shadow-inner ${compact ? 'max-w-[380px] mx-auto' : ''}`}
        style={{ borderColor: `${accent}33` }}
      >
        <div className="px-5 py-4 border-b flex items-center justify-between" style={{ borderColor: `${accent}22` }}>
          <span className="text-[10px] font-black tracking-[0.2em] uppercase" style={{ color: accent }}>
            {brand}
          </span>
          <span className="text-[9px] font-bold text-muted-foreground/50">LIVE PREVIEW</span>
        </div>

        <article className="px-5 py-6 space-y-4">
          {categoryName ? (
            <span
              className="inline-block text-[9px] font-black uppercase tracking-widest px-2.5 py-1 rounded-full"
              style={{ background: `${accent}15`, color: accent }}
            >
              {categoryName}
            </span>
          ) : null}

          <h1 className="text-xl md:text-2xl font-black tracking-tighter leading-tight italic">
            {title || '제목 미리보기'}
          </h1>

          {excerpt ? (
            <p className="text-sm text-muted-foreground leading-relaxed border-l-2 pl-3" style={{ borderColor: accent }}>
              {excerpt}
            </p>
          ) : null}

          {thumbnailUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={thumbnailUrl.startsWith('//') ? `https:${thumbnailUrl}` : thumbnailUrl}
              alt={title || 'thumbnail'}
              className="w-full h-auto rounded-xl object-contain bg-muted/30"
            />
          ) : null}

          <div
            className="prose prose-sm prose-zinc max-w-none prose-headings:font-black prose-headings:tracking-tighter prose-img:rounded-xl [&_img]:max-w-full"
            dangerouslySetInnerHTML={{ __html: safeHtml }}
          />
        </article>
      </div>
    </div>
  );
}
