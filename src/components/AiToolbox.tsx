'use client';

import { useState } from 'react';
import {
  type ArticleDepthPreset,
  type ArticleLengthPreset,
  type ArticleTonePreset,
  articleDepthPresetLabel,
  articleLengthPresetLabel,
  articleTonePresetLabel,
} from '@/lib/ai-draft-presets';
import {
  Sparkles,
  Search,
  Loader2,
  ListPlus,
  Newspaper,
  Copy,
  Wand2,
  ClipboardPaste,
  ListTree,
  Check,
} from 'lucide-react';

type AssistAction = 'rewrite' | 'expand' | 'shorten' | 'titles' | 'lead' | 'bullets';

type OutlineSection = {
  heading: string;
  points: string[];
  questionStyle?: boolean;
};

type ArticleOutline = {
  workingTitle: string;
  angle: string;
  leadPoints: string[];
  sections: OutlineSection[];
  headlineOptions: string[];
};

interface AiToolboxProps {
  adminPassword?: string;
  onApply: (data: {
    title?: string;
    slug?: string;
    content?: string;
    excerpt?: string;
    keywords?: string;
  }) => void;
  /** 어시스턴트 결과를 기사 본문 끝에 이어 붙이기 */
  onAppendContent?: (text: string) => void;
  /** 에디터에서 선택한 텍스트 (어시스턴트 자동 채움) */
  selectionText?: string;
  /** 컴팩트(사이드 패널) 모드 */
  compact?: boolean;
}

export default function AiToolbox({
  adminPassword = '',
  onApply,
  onAppendContent,
  selectionText = '',
  compact = false,
}: AiToolboxProps) {
  const [panel, setPanel] = useState<'draft' | 'assist'>('draft');
  const [keyword, setKeyword] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isResearching, setIsResearching] = useState(false);
  const [researchNote, setResearchNote] = useState('');
  const [searchResults, setSearchResults] = useState<
    Array<{ title: string; link: string; snippet: string; source: string }>
  >([]);
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [error, setError] = useState('');

  const [assistText, setAssistText] = useState('');
  const [assistContext, setAssistContext] = useState('');
  const [assistAction, setAssistAction] = useState<AssistAction>('rewrite');
  const [assistResult, setAssistResult] = useState('');
  const [assistLoading, setAssistLoading] = useState(false);

  const [lengthPreset, setLengthPreset] = useState<ArticleLengthPreset>('medium');
  const [lengthCustom, setLengthCustom] = useState(1200);
  const [depthPreset, setDepthPreset] = useState<ArticleDepthPreset>('standard');
  const [tonePreset, setTonePreset] = useState<ArticleTonePreset>('breaking');

  const [draftStep, setDraftStep] = useState<'collect' | 'outline' | 'done'>('collect');
  const [isOutlining, setIsOutlining] = useState(false);
  const [outline, setOutline] = useState<ArticleOutline | null>(null);
  const [headlineOptions, setHeadlineOptions] = useState<string[]>([]);
  const [cachedResearch, setCachedResearch] = useState('');
  const [outlineApproved, setOutlineApproved] = useState(false);

  const pwd = () => adminPassword || undefined;

  const selectedResults = () =>
    searchResults.filter((_, i) => selectedIndices.includes(i));

  const commonDraftPayload = (researchContext?: string) => ({
    prompt: keyword.trim(),
    searchResults: selectedResults(),
    researchContext: researchContext || cachedResearch || undefined,
    password: pwd(),
    lengthPreset,
    ...(lengthPreset === 'custom' ? { lengthChars: lengthCustom } : {}),
    depthPreset,
    tonePreset,
  });

  const handleSearch = async () => {
    if (!keyword.trim()) return;
    setIsSearching(true);
    setError('');
    try {
      const res = await fetch('/api/admin/ai/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ keyword: keyword.trim(), password: pwd() }),
      });
      const data = (await res.json()) as { success: boolean; results?: typeof searchResults; message?: string };
      if (!res.ok || !data.success) {
        throw new Error(data.message || `검색 실패 (${res.status})`);
      }
      const results = data.results ?? [];
      setSearchResults(results);
      setSelectedIndices(results.map((_, i) => i));
      if (results.length === 0) {
        setError('검색 결과가 없습니다. 키워드를 바꾸거나 아래「키워드만으로 초안」을 사용해 보세요.');
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : '검색 중 오류가 발생했습니다.');
    } finally {
      setIsSearching(false);
    }
  };

  const toggleSelection = (index: number) => {
    setSelectedIndices((prev) =>
      prev.includes(index) ? prev.filter((i) => i !== index) : [...prev, index]
    );
  };

  const toggleAll = () => {
    if (selectedIndices.length === searchResults.length) {
      setSelectedIndices([]);
    } else {
      setSelectedIndices(searchResults.map((_, i) => i));
    }
  };

  const fetchResearchContext = async (filteredResults: typeof searchResults) => {
    const urls = filteredResults.map((r) => r.link).filter(Boolean).slice(0, 4);
    if (urls.length === 0) {
      setResearchNote('');
      return '';
    }
    setIsResearching(true);
    setResearchNote('원문 수집 중…');
    try {
      const res = await fetch('/api/admin/ai/research', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ urls, password: pwd() }),
      });
      const data = (await res.json()) as {
        success?: boolean;
        context?: string;
        fetched?: number;
        failed?: number;
        message?: string;
      };
      if (!res.ok || !data.success) {
        setResearchNote(data.message || '원문 수집 실패 — 스니펫만 사용');
        return '';
      }
      setResearchNote(`원문 ${data.fetched ?? 0}건 확보${data.failed ? ` · 실패 ${data.failed}` : ''}`);
      return data.context || '';
    } catch {
      setResearchNote('원문 수집 오류 — 스니펫만 사용');
      return '';
    } finally {
      setIsResearching(false);
    }
  };

  const runOutline = async (skipSearchConfirm = false) => {
    if (!keyword.trim()) return;
    const filtered = selectedResults();
    if (!skipSearchConfirm && filtered.length === 0 && searchResults.length > 0) {
      if (!confirm('선택된 참고 자료가 없습니다. 키워드만으로 아웃라인을 만들까요?')) return;
    }
    setIsOutlining(true);
    setError('');
    try {
      const researchContext = await fetchResearchContext(filtered);
      setCachedResearch(researchContext);
      const res = await fetch('/api/admin/ai/outline', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(commonDraftPayload(researchContext)),
      });
      const data = (await res.json()) as {
        success?: boolean;
        outline?: ArticleOutline;
        message?: string;
      };
      if (!res.ok || !data.success || !data.outline) {
        throw new Error(data.message || `아웃라인 실패 (${res.status})`);
      }
      setOutline(data.outline);
      setHeadlineOptions(data.outline.headlineOptions || []);
      setOutlineApproved(false);
      setDraftStep('outline');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : '아웃라인 생성 오류');
    } finally {
      setIsOutlining(false);
    }
  };

  const runGenerateFromOutline = async () => {
    if (!keyword.trim() || !outline) return;
    if (!outlineApproved) {
      setError('아웃라인을 검토한 뒤 「승인했습니다」에 체크하세요.');
      return;
    }
    if (!outline.workingTitle.trim() || outline.sections.length === 0) {
      setError('작업 제목과 섹션을 한 개 이상 유지하세요.');
      return;
    }
    setIsGenerating(true);
    setError('');
    try {
      const res = await fetch('/api/admin/ai/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...commonDraftPayload(cachedResearch),
          outline,
        }),
      });
      const data = (await res.json()) as {
        success: boolean;
        title?: string;
        slug?: string;
        content?: string;
        excerpt?: string;
        keywords?: string;
        headlineOptions?: string[];
        message?: string;
      };
      if (!res.ok || !data.success) {
        throw new Error(data.message || `생성 실패 (${res.status})`);
      }
      onApply({
        title: data.title,
        slug: data.slug,
        content: data.content,
        excerpt: data.excerpt,
        keywords: data.keywords,
      });
      setHeadlineOptions(
        Array.from(
          new Set([...(data.headlineOptions || []), ...(outline.headlineOptions || [])]),
        ).filter(Boolean),
      );
      setDraftStep('done');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : '기사 생성 중 오류가 발생했습니다.');
    } finally {
      setIsGenerating(false);
    }
  };

  /** 원클릭(아웃라인 생략) 초안 */
  const runGenerateDirect = async (filteredResults: typeof searchResults) => {
    setIsGenerating(true);
    setError('');
    try {
      const researchContext = await fetchResearchContext(filteredResults);
      setCachedResearch(researchContext);
      const res = await fetch('/api/admin/ai/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: keyword.trim(),
          searchResults: filteredResults,
          researchContext: researchContext || undefined,
          password: pwd(),
          lengthPreset,
          ...(lengthPreset === 'custom' ? { lengthChars: lengthCustom } : {}),
          depthPreset,
          tonePreset,
        }),
      });
      const data = (await res.json()) as {
        success: boolean;
        title?: string;
        slug?: string;
        content?: string;
        excerpt?: string;
        keywords?: string;
        headlineOptions?: string[];
        message?: string;
      };
      if (!res.ok || !data.success) {
        throw new Error(data.message || `생성 실패 (${res.status})`);
      }
      onApply({
        title: data.title,
        slug: data.slug,
        content: data.content,
        excerpt: data.excerpt,
        keywords: data.keywords,
      });
      setHeadlineOptions(data.headlineOptions || [data.title || ''].filter(Boolean));
      setDraftStep('done');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : '기사 생성 중 오류가 발생했습니다.');
    } finally {
      setIsGenerating(false);
    }
  };

  const useSelectionInAssist = () => {
    if (!selectionText.trim()) {
      setError('에디터에서 문장을 선택한 뒤 다시 시도하세요.');
      return;
    }
    setAssistText(selectionText);
    setPanel('assist');
  };

  const handleGenerateDirect = async () => {
    if (!keyword.trim()) return;
    const filteredResults = selectedResults();
    if (filteredResults.length === 0 && searchResults.length > 0) {
      if (!confirm('선택된 참고 자료가 없습니다. 키워드만으로 초안을 작성할까요?')) return;
    }
    await runGenerateDirect(filteredResults);
  };

  const handleGenerateKeywordOnly = async () => {
    if (!keyword.trim()) {
      setError('먼저 키워드를 입력하세요.');
      return;
    }
    if (!confirm('웹 검색 없이 키워드만으로 바로 초안을 작성합니다. 계속할까요?')) return;
    setSelectedIndices([]);
    await runGenerateDirect([]);
  };

  const updateSectionHeading = (index: number, heading: string) => {
    setOutline((prev) => {
      if (!prev) return prev;
      const sections = prev.sections.map((s, i) => (i === index ? { ...s, heading } : s));
      return { ...prev, sections };
    });
  };

  const updateSectionPoints = (index: number, text: string) => {
    setOutline((prev) => {
      if (!prev) return prev;
      const points = text
        .split('\n')
        .map((l) => l.replace(/^[-•*]\s*/, '').trim())
        .filter(Boolean);
      const sections = prev.sections.map((s, i) => (i === index ? { ...s, points } : s));
      return { ...prev, sections };
    });
  };

  const addOutlineSection = () => {
    setOutline((prev) => {
      if (!prev) return prev;
      setOutlineApproved(false);
      return {
        ...prev,
        sections: [...prev.sections, { heading: '새 소제목', points: ['요점 1'], questionStyle: false }],
      };
    });
  };

  const removeOutlineSection = (index: number) => {
    setOutline((prev) => {
      if (!prev || prev.sections.length <= 1) return prev;
      setOutlineApproved(false);
      return { ...prev, sections: prev.sections.filter((_, i) => i !== index) };
    });
  };

  const handleAssist = async () => {
    setAssistLoading(true);
    setError('');
    setAssistResult('');
    try {
      const res = await fetch('/api/admin/ai/assist', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: assistAction,
          text: assistText,
          context: assistContext || undefined,
          password: pwd(),
        }),
      });
      const data = (await res.json()) as {
        success: boolean;
        result?: string;
        titles?: string[];
        message?: string;
      };
      if (!res.ok || !data.success) {
        throw new Error(data.message || `어시스턴트 실패 (${res.status})`);
      }
      setAssistResult(data.result ?? data.titles?.map((t, i) => `${i + 1}. ${t}`).join('\n') ?? '');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : '어시스턴트 오류');
    } finally {
      setAssistLoading(false);
    }
  };

  const appendResultToArticle = async () => {
    if (!assistResult) return;
    try {
      await navigator.clipboard.writeText(assistResult);
    } catch {
      /* ignore */
    }
    onAppendContent?.(assistResult);
  };

  return (
    <div
      className={`bg-primary/[0.03] border border-primary/20 shadow-sm ${
        compact ? 'rounded-2xl p-4 mb-0' : 'rounded-3xl p-6 mb-8'
      }`}
    >
      <div className={`flex flex-wrap items-center justify-between gap-3 ${compact ? 'mb-4' : 'mb-6'}`}>
        <div className="flex items-center gap-3">
          <div className={`${compact ? 'w-8 h-8' : 'w-10 h-10'} bg-primary/10 rounded-2xl flex items-center justify-center`}>
            <Sparkles className={`${compact ? 'w-4 h-4' : 'w-5 h-5'} text-primary`} />
          </div>
          <div>
            <h3 className="text-sm font-black uppercase tracking-widest text-primary">AI 스튜디오</h3>
            {!compact && (
              <p className="text-xs text-muted-foreground font-medium opacity-70">
                원문 리서치·초안·문장 다듬기
              </p>
            )}
          </div>
        </div>
        <div className="flex rounded-xl border bg-background p-1 text-[10px] font-black uppercase tracking-wider">
          <button
            type="button"
            onClick={() => setPanel('draft')}
            className={`px-3 py-1.5 rounded-lg transition-colors ${panel === 'draft' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}
          >
            초안
          </button>
          <button
            type="button"
            onClick={() => setPanel('assist')}
            className={`px-3 py-1.5 rounded-lg transition-colors ${panel === 'assist' ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:text-foreground'}`}
          >
            문장
          </button>
        </div>
      </div>

      {selectionText.trim() ? (
        <button
          type="button"
          onClick={useSelectionInAssist}
          className="w-full mb-3 flex items-center justify-center gap-2 py-2 rounded-xl border border-dashed border-primary/40 text-[10px] font-bold text-primary hover:bg-primary/5"
        >
          <ClipboardPaste className="w-3 h-3" />
          선택 구간 어시스턴트로 ({Math.min(selectionText.length, 999)}자)
        </button>
      ) : null}

      {error && (
        <div className="p-3 bg-destructive/10 text-destructive text-xs font-bold rounded-xl border border-destructive/20 mb-4 whitespace-pre-wrap">
          {error}
        </div>
      )}

      {panel === 'draft' && (
        <div className="space-y-4">
          <div className="flex items-center gap-1 text-[9px] font-black uppercase tracking-wider">
            {(
              [
                ['collect', '1 자료'],
                ['outline', '2 아웃라인'],
                ['done', '3 본문'],
              ] as const
            ).map(([key, label], i) => (
              <span
                key={key}
                className={`px-2 py-1 rounded-lg ${
                  draftStep === key
                    ? 'bg-primary text-primary-foreground'
                    : draftStep === 'done' || (draftStep === 'outline' && i === 0)
                      ? 'bg-primary/15 text-primary'
                      : 'bg-muted text-muted-foreground'
                }`}
              >
                {label}
              </span>
            ))}
          </div>
          <p className="text-[10px] text-muted-foreground leading-relaxed">
            권장: 자료 수집 → 아웃라인 승인 → 본문. 급하면「바로 초안」도 가능합니다.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-2xl border bg-background/80">
            <label className="flex flex-col gap-1 text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
              분량
              <select
                value={lengthPreset}
                onChange={(e) => setLengthPreset(e.target.value as ArticleLengthPreset)}
                className="text-xs font-semibold normal-case tracking-normal border rounded-xl px-3 py-2 bg-white text-foreground"
              >
                {(
                  ['xs', 'short', 'medium', 'long', 'deep', 'custom'] satisfies ArticleLengthPreset[]
                ).map((k) => (
                  <option key={k} value={k}>
                    {articleLengthPresetLabel(k)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
              서술 깊이
              <select
                value={depthPreset}
                onChange={(e) => setDepthPreset(e.target.value as ArticleDepthPreset)}
                className="text-xs font-semibold normal-case tracking-normal border rounded-xl px-3 py-2 bg-white text-foreground"
              >
                {(['compact', 'standard', 'deep'] satisfies ArticleDepthPreset[]).map((k) => (
                  <option key={k} value={k}>
                    {articleDepthPresetLabel(k)}
                  </option>
                ))}
              </select>
            </label>
            <label className="sm:col-span-2 flex flex-col gap-1 text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
              톤
              <select
                value={tonePreset}
                onChange={(e) => setTonePreset(e.target.value as ArticleTonePreset)}
                className="text-xs font-semibold normal-case tracking-normal border rounded-xl px-3 py-2 bg-white text-foreground"
              >
                {(['breaking', 'analysis', 'product', 'interview'] satisfies ArticleTonePreset[]).map(
                  (k) => (
                    <option key={k} value={k}>
                      {articleTonePresetLabel(k)}
                    </option>
                  ),
                )}
              </select>
            </label>
            {lengthPreset === 'custom' && (
              <label className="sm:col-span-2 flex flex-col gap-1 text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
                목표 글자 수 (본문 Markdown 전체)
                <input
                  type="number"
                  min={200}
                  max={8000}
                  step={50}
                  value={lengthCustom}
                  onChange={(e) => setLengthCustom(Number(e.target.value) || 1200)}
                  className="text-xs font-semibold normal-case tracking-normal border rounded-xl px-3 py-2 bg-white text-foreground max-w-[200px]"
                />
              </label>
            )}
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="주제 키워드 (예: 금속 3D프린팅 항공 부품)"
              className="flex-grow bg-white border rounded-2xl px-4 py-3 text-sm focus:ring-2 focus:ring-primary outline-none transition-all shadow-inner"
            />
            <button
              type="button"
              onClick={handleSearch}
              disabled={isSearching || !keyword.trim()}
              className="flex items-center justify-center gap-2 px-6 py-3 bg-muted text-foreground rounded-2xl font-bold text-xs hover:bg-primary hover:text-white transition-all disabled:opacity-50"
            >
              {isSearching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
              자료 수집
            </button>
          </div>

          <button
            type="button"
            onClick={handleGenerateKeywordOnly}
            disabled={isGenerating || isOutlining || !keyword.trim()}
            className="w-full text-[10px] font-bold text-primary border border-dashed border-primary/40 rounded-xl py-2 hover:bg-primary/5 disabled:opacity-50"
          >
            검색 없이 바로 초안 작성
          </button>

          {searchResults.length > 0 && (
            <div className="space-y-3 bg-white p-4 rounded-2xl border shadow-sm">
              <div className="flex items-center justify-between border-b pb-2">
                <h4 className="text-[10px] font-black uppercase tracking-[0.2em] text-muted-foreground flex items-center gap-2">
                  <Newspaper className="w-3 h-3" />
                  수집된 관련 소식 ({searchResults.length})
                </h4>
                <button
                  type="button"
                  onClick={toggleAll}
                  className="text-[9px] font-bold text-primary hover:underline px-2 py-1"
                >
                  {selectedIndices.length === searchResults.length ? '전체 해제' : '전체 선택'}
                </button>
              </div>
              <div className="max-h-60 overflow-y-auto space-y-2 pr-2">
                {searchResults.map((res, i) => {
                  const isSelected = selectedIndices.includes(i);
                  return (
                    <button
                      type="button"
                      key={i}
                      onClick={() => toggleSelection(i)}
                      className={`w-full text-left flex items-start gap-3 p-3 rounded-xl border transition-all cursor-pointer hover:shadow-md ${
                        isSelected
                          ? 'border-primary/40 bg-primary/[0.02]'
                          : 'border-transparent bg-muted/10 opacity-60 grayscale'
                      }`}
                    >
                      <div
                        className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                          isSelected ? 'bg-primary border-primary text-white' : 'border-muted-foreground/30 bg-white'
                        }`}
                      >
                        {isSelected && <Copy className="w-2.5 h-2.5" />}
                      </div>
                      <div className="flex-1 min-w-0">
                        <p
                          className={`font-bold text-xs line-clamp-1 ${isSelected ? 'text-foreground' : 'text-muted-foreground'}`}
                        >
                          {res.title}
                        </p>
                        <p className="text-[10px] text-muted-foreground opacity-70 line-clamp-2 mt-1 italic">
                          {res.snippet}
                        </p>
                        <p className="text-[9px] text-primary/70 mt-1 truncate">{res.source}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {(isResearching || researchNote) && (
            <p className="text-[10px] font-bold text-muted-foreground flex items-center gap-2">
              {isResearching ? <Loader2 className="w-3 h-3 animate-spin" /> : null}
              {researchNote || '원문 수집 중…'}
            </p>
          )}

          {draftStep !== 'outline' && (
            <div className="grid gap-2">
              <button
                type="button"
                onClick={() => void runOutline()}
                disabled={isOutlining || isGenerating || isResearching || !keyword.trim()}
                className="w-full flex items-center justify-center gap-2 px-6 py-4 bg-primary text-primary-foreground rounded-2xl font-black uppercase tracking-widest text-xs hover:shadow-xl transition-all active:scale-95 shadow-lg shadow-primary/20 disabled:opacity-50"
              >
                {isOutlining || isResearching ? (
                  <Loader2 className="w-5 h-5 animate-spin" />
                ) : (
                  <ListTree className="w-5 h-5" />
                )}
                {isResearching
                  ? '원문 리서치 중…'
                  : isOutlining
                    ? '아웃라인 작성 중…'
                    : '1) 아웃라인 만들기'}
              </button>
              <button
                type="button"
                onClick={() => void handleGenerateDirect()}
                disabled={isGenerating || isOutlining || isResearching || !keyword.trim()}
                className="w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-2xl border text-[10px] font-bold text-muted-foreground hover:text-foreground hover:border-primary/40 disabled:opacity-50"
              >
                {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <ListPlus className="w-4 h-4" />}
                아웃라인 없이 바로 초안
              </button>
            </div>
          )}

          {outline && draftStep === 'outline' && (
            <div className="space-y-3 rounded-2xl border bg-white p-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h4 className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                    아웃라인 승인
                  </h4>
                  <p className="text-[9px] text-muted-foreground mt-0.5">
                    섹션 {outline.sections.length} · 리드 포인트 {(outline.leadPoints || []).length}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void runOutline(true)}
                  disabled={isOutlining}
                  className="text-[9px] font-bold text-primary hover:underline"
                >
                  다시 생성
                </button>
              </div>
              {(outline.headlineOptions || headlineOptions).length > 0 && (
                <div className="space-y-1.5">
                  <p className="text-[10px] font-bold text-muted-foreground">헤드라인 후보 → 작업 제목</p>
                  <div className="flex flex-wrap gap-1.5">
                    {(outline.headlineOptions?.length ? outline.headlineOptions : headlineOptions)
                      .slice(0, 5)
                      .map((title) => (
                        <button
                          key={title}
                          type="button"
                          onClick={() => {
                            setOutline((prev) => (prev ? { ...prev, workingTitle: title } : prev));
                            setOutlineApproved(false);
                          }}
                          className={`px-2 py-1 rounded-lg border text-[9px] font-bold text-left ${
                            outline.workingTitle === title
                              ? 'border-primary bg-primary/10 text-primary'
                              : 'hover:border-primary/40'
                          }`}
                        >
                          {title}
                        </button>
                      ))}
                  </div>
                </div>
              )}
              <label className="grid gap-1 text-[10px] font-bold text-muted-foreground">
                작업 제목
                <input
                  value={outline.workingTitle}
                  onChange={(e) => {
                    setOutline((prev) => (prev ? { ...prev, workingTitle: e.target.value } : prev));
                    setOutlineApproved(false);
                  }}
                  className="border rounded-xl px-3 py-2 text-xs font-bold text-foreground"
                />
              </label>
              <label className="grid gap-1 text-[10px] font-bold text-muted-foreground">
                기사 각도
                <input
                  value={outline.angle}
                  onChange={(e) => {
                    setOutline((prev) => (prev ? { ...prev, angle: e.target.value } : prev));
                    setOutlineApproved(false);
                  }}
                  className="border rounded-xl px-3 py-2 text-xs text-foreground"
                />
              </label>
              <label className="grid gap-1 text-[10px] font-bold text-muted-foreground">
                리드 포인트 (줄바꿈)
                <textarea
                  value={(outline.leadPoints || []).join('\n')}
                  onChange={(e) => {
                    const leadPoints = e.target.value
                      .split('\n')
                      .map((l) => l.replace(/^[-•*]\s*/, '').trim())
                      .filter(Boolean);
                    setOutline((prev) => (prev ? { ...prev, leadPoints } : prev));
                    setOutlineApproved(false);
                  }}
                  rows={3}
                  className="border rounded-xl px-3 py-2 text-[10px] font-mono text-foreground"
                />
              </label>
              <div className="space-y-2 max-h-64 overflow-y-auto">
                {outline.sections.map((sec, i) => (
                  <div key={i} className="rounded-xl border p-2.5 space-y-1.5">
                    <div className="flex items-center gap-1.5">
                      <span className="text-[9px] font-black text-muted-foreground shrink-0">
                        H2-{i + 1}
                      </span>
                      <input
                        value={sec.heading}
                        onChange={(e) => {
                          updateSectionHeading(i, e.target.value);
                          setOutlineApproved(false);
                        }}
                        className="w-full text-xs font-bold border rounded-lg px-2 py-1.5"
                        placeholder="소제목"
                      />
                      <button
                        type="button"
                        onClick={() => removeOutlineSection(i)}
                        disabled={outline.sections.length <= 1}
                        className="shrink-0 px-2 py-1 rounded-lg border text-[9px] font-bold text-muted-foreground disabled:opacity-30"
                        title="섹션 삭제"
                      >
                        삭제
                      </button>
                    </div>
                    <textarea
                      value={sec.points.join('\n')}
                      onChange={(e) => {
                        updateSectionPoints(i, e.target.value);
                        setOutlineApproved(false);
                      }}
                      rows={3}
                      className="w-full text-[10px] border rounded-lg px-2 py-1.5 font-mono"
                      placeholder="포인트 (줄바꿈)"
                    />
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={addOutlineSection}
                className="w-full py-2 rounded-xl border border-dashed text-[10px] font-bold text-muted-foreground hover:border-primary/40 hover:text-foreground"
              >
                + 섹션 추가
              </button>
              <label className="flex items-start gap-2 rounded-xl border bg-muted/30 px-3 py-2.5 text-[11px] font-bold cursor-pointer">
                <input
                  type="checkbox"
                  checked={outlineApproved}
                  onChange={(e) => setOutlineApproved(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  아웃라인을 검토했고, 이 구조로 본문 작성을 승인합니다.
                  <span className="block font-medium text-muted-foreground mt-0.5">
                    수정하면 체크가 해제됩니다.
                  </span>
                </span>
              </label>
              <button
                type="button"
                onClick={() => void runGenerateFromOutline()}
                disabled={isGenerating || !outlineApproved}
                className="w-full flex items-center justify-center gap-2 px-6 py-3.5 bg-primary text-primary-foreground rounded-2xl font-black text-xs disabled:opacity-50"
              >
                {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                2) 승인 · 본문 작성
              </button>
            </div>
          )}

          {draftStep === 'done' && headlineOptions.length > 0 && (
            <div className="rounded-2xl border bg-white p-4 space-y-2">
              <h4 className="text-[10px] font-black uppercase tracking-widest text-muted-foreground">
                헤드라인 A/B
              </h4>
              <p className="text-[10px] text-muted-foreground">클릭하면 제목 필드에 적용됩니다.</p>
              <div className="space-y-1.5">
                {headlineOptions.map((title, i) => (
                  <button
                    type="button"
                    key={`${i}-${title}`}
                    onClick={() => onApply({ title })}
                    className="w-full text-left px-3 py-2 rounded-xl border text-[11px] font-bold hover:border-primary hover:bg-primary/5"
                  >
                    {String.fromCharCode(65 + i)}. {title}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  setDraftStep('collect');
                  setOutline(null);
                  setOutlineApproved(false);
                }}
                className="w-full text-[9px] font-bold text-muted-foreground hover:text-foreground py-1"
              >
                새 초안 워크플로 시작
              </button>
            </div>
          )}
        </div>
      )}

      {panel === 'assist' && (
        <div className="space-y-3">
          <p className="text-[10px] text-muted-foreground">
            에디터에서 드래그 선택 후 버블 메뉴(다듬기/확장/압축)를 쓰거나, 아래에 붙여넣으세요.
          </p>
          <textarea
            value={assistContext}
            onChange={(e) => setAssistContext(e.target.value)}
            placeholder="(선택) 전체 기사 맥락·메모"
            rows={3}
            className="w-full bg-white border rounded-2xl px-4 py-3 text-xs font-mono focus:ring-2 focus:ring-primary outline-none"
          />
          <textarea
            value={assistText}
            onChange={(e) => setAssistText(e.target.value)}
            placeholder="편집할 문단 또는 제목 후보용 요지"
            rows={5}
            className="w-full bg-white border rounded-2xl px-4 py-3 text-xs font-mono focus:ring-2 focus:ring-primary outline-none"
          />
          <div className="flex flex-col sm:flex-row gap-2">
            <select
              value={assistAction}
              onChange={(e) => setAssistAction(e.target.value as AssistAction)}
              className="border rounded-2xl px-4 py-3 text-xs font-bold bg-background"
            >
              <option value="rewrite">문체 다듬기</option>
              <option value="expand">내용 확장</option>
              <option value="shorten">짧게 압축</option>
              <option value="lead">리드(도입) 작성</option>
              <option value="bullets">불릿 요약</option>
              <option value="titles">제목 후보 5개</option>
            </select>
            <button
              type="button"
              onClick={handleAssist}
              disabled={assistLoading}
              className="flex items-center justify-center gap-2 px-6 py-3 bg-primary text-primary-foreground rounded-2xl font-bold text-xs disabled:opacity-50"
            >
              {assistLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Wand2 className="w-4 h-4" />}
              실행
            </button>
          </div>
          {assistResult && (
            <div className="rounded-2xl border bg-white p-4 space-y-2">
              <div className="flex justify-between items-center">
                <span className="text-[10px] font-black uppercase text-muted-foreground">결과</span>
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard.writeText(assistResult);
                  }}
                  className="text-[10px] font-bold text-primary flex items-center gap-1"
                >
                  <Copy className="w-3 h-3" />
                  복사
                </button>
              </div>
              <pre className="text-xs whitespace-pre-wrap font-sans text-foreground max-h-48 overflow-y-auto">
                {assistResult}
              </pre>
              {onAppendContent && (
                <button
                  type="button"
                  onClick={() => void appendResultToArticle()}
                  className="w-full flex items-center justify-center gap-2 py-2 rounded-xl border border-primary/30 text-[10px] font-bold text-primary hover:bg-primary/5"
                >
                  <ClipboardPaste className="w-3 h-3" />
                  본문 끝에 붙이기 (+클립보드 복사)
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
