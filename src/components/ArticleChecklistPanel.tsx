'use client';

import { useMemo } from 'react';
import { AlertTriangle, CheckCircle2, CircleAlert, ListChecks } from 'lucide-react';
import { buildArticleChecklist, checklistScore } from '@/lib/article-checklist';

interface ArticleChecklistPanelProps {
  title: string;
  excerpt: string;
  keywords: string;
  content: string;
}

const iconFor = {
  ok: CheckCircle2,
  warn: AlertTriangle,
  fail: CircleAlert,
} as const;

const colorFor = {
  ok: 'text-emerald-600',
  warn: 'text-amber-600',
  fail: 'text-red-600',
} as const;

export default function ArticleChecklistPanel({
  title,
  excerpt,
  keywords,
  content,
}: ArticleChecklistPanelProps) {
  const items = useMemo(
    () => buildArticleChecklist({ title, excerpt, keywords, content }),
    [title, excerpt, keywords, content],
  );
  const score = checklistScore(items);

  return (
    <div className="rounded-2xl border bg-white p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-black uppercase tracking-widest text-muted-foreground">
          <ListChecks className="w-3.5 h-3.5" />
          SEO · AEO Check
        </div>
        <span className="text-[9px] font-black text-muted-foreground">
          OK {score.ok} · WARN {score.warn} · FAIL {score.fail}
        </span>
      </div>
      {score.fail > 0 ? (
        <p className="text-[10px] font-bold text-red-700 bg-red-50 border border-red-100 rounded-xl px-3 py-2">
          FAIL {score.fail}건 — 공개·예약 발행이 차단됩니다.
        </p>
      ) : (
        <p className="text-[10px] text-muted-foreground">
          FAIL이 없어야 공개·예약할 수 있습니다. WARN은 권장 개선입니다.
        </p>
      )}
      <ul className="space-y-2 max-h-72 overflow-y-auto">
        {items.map((item) => {
          const Icon = iconFor[item.severity];
          return (
            <li key={item.id} className="flex items-start gap-2.5 rounded-xl border p-2.5">
              <Icon className={`w-3.5 h-3.5 mt-0.5 shrink-0 ${colorFor[item.severity]}`} />
              <div className="min-w-0">
                <p className="text-[11px] font-black">{item.label}</p>
                <p className="text-[10px] text-muted-foreground leading-relaxed mt-0.5">{item.detail}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
