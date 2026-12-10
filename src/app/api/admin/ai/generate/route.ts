import { NextRequest, NextResponse } from 'next/server';
import { assertAdminOrPassword, getBindingsEnv } from '@/lib/admin-auth';
import {
  type ArticleDepthPreset,
  type ArticleLengthPreset,
  type ArticleTonePreset,
  buildArticleDraftOptionInstructions,
  clampCustomArticleChars,
} from '@/lib/ai-draft-presets';
import { buildArticleChecklist, checklistScore } from '@/lib/article-checklist';
import { ensureHtmlContent } from '@/lib/content-format';
import { generateArticleDraftWithFallback } from '@/lib/ai-providers';

export const runtime = 'edge';

/**
 * 기사 초안: 제목+본문 구조, lengthPreset·depthPreset 반영, AI_PROVIDER 순 폴백
 * auto(기본): Groq → OpenAI → Gemini
 * 환경: GROQ_API_KEY, GROQ_MODEL(선택), GEMINI_API_KEY, OPENAI_API_KEY, AI_PROVIDER
 */
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      prompt?: string;
      searchResults?: Array<{ title?: string; source?: string; snippet?: string; link?: string }>;
      /** 원문 fetch 리서치 컨텍스트 (GEO 인용용) */
      researchContext?: string;
      password?: string;
      /** 분량 프리셋 (기본 medium) */
      lengthPreset?: string;
      /** lengthPreset=custom 일 때 목표 글자 수 */
      lengthChars?: number;
      /** 서술 깊이 (기본 standard) */
      depthPreset?: string;
      /** 톤 프리셋 (기본 breaking) */
      tonePreset?: string;
      /** 승인된 아웃라인(다단계 초안) */
      outline?: {
        workingTitle?: string;
        angle?: string;
        leadPoints?: string[];
        sections?: Array<{ heading?: string; points?: string[]; questionStyle?: boolean }>;
        headlineOptions?: string[];
      };
    };

    const auth = await assertAdminOrPassword(body.password);
    if (!auth.ok) {
      return NextResponse.json({ success: false, message: auth.message }, { status: 401 });
    }

    const prompt = body.prompt?.trim();
    if (!prompt) {
      return NextResponse.json({ success: false, message: '키워드(주제)를 입력하세요.' }, { status: 400 });
    }

    const allowedLength = new Set<ArticleLengthPreset>([
      'xs',
      'short',
      'medium',
      'long',
      'deep',
      'custom',
    ]);
    const allowedDepth = new Set<ArticleDepthPreset>(['compact', 'standard', 'deep']);
    const allowedTone = new Set<ArticleTonePreset>(['breaking', 'analysis', 'product', 'interview']);

    const rawLen = (body.lengthPreset || 'medium').toLowerCase();
    const lengthPreset: ArticleLengthPreset = allowedLength.has(rawLen as ArticleLengthPreset)
      ? (rawLen as ArticleLengthPreset)
      : 'medium';

    const rawDepth = (body.depthPreset || 'standard').toLowerCase();
    const depthPreset: ArticleDepthPreset = allowedDepth.has(rawDepth as ArticleDepthPreset)
      ? (rawDepth as ArticleDepthPreset)
      : 'standard';

    const rawTone = (body.tonePreset || 'breaking').toLowerCase();
    const tonePreset: ArticleTonePreset = allowedTone.has(rawTone as ArticleTonePreset)
      ? (rawTone as ArticleTonePreset)
      : 'breaking';

    const lengthChars =
      lengthPreset === 'custom' ? clampCustomArticleChars(Number(body.lengthChars)) : undefined;

    const optionBlock = buildArticleDraftOptionInstructions(
      lengthPreset,
      lengthChars,
      depthPreset,
      tonePreset,
    );

    const env = getBindingsEnv() as Record<string, unknown>;

    const searchContext =
      body.searchResults
        ?.map(
          (res) =>
            `제목: ${res.title || ''}\n출처: ${res.source || ''}\nURL: ${res.link || ''}\n요약: ${res.snippet || ''}`
        )
        .join('\n\n') || '';

    const researchContext = (body.researchContext || '').trim().slice(0, 14000);

    const outline = body.outline;
    const outlineBlock = outline
      ? `
[승인된 아웃라인 — 반드시 준수]
작업 제목: ${outline.workingTitle || ''}
각도: ${outline.angle || ''}
리드 포인트: ${(outline.leadPoints || []).join(' / ')}
섹션:
${(outline.sections || [])
  .map(
    (s, i) =>
      `${i + 1}. ## ${s.heading || ''}${s.questionStyle ? ' (질문형)' : ''}\n   - ${(s.points || []).join('\n   - ')}`,
  )
  .join('\n')}
헤드라인 후보(참고): ${(outline.headlineOptions || []).join(' | ')}
- title은 workingTitle 또는 headlineOptions 중 하나를 쓰되, 의미 왜곡 금지.
- sections의 heading 순서를 유지하고, 각 points를 서술 문단으로 전개.
`
      : '';

    const systemInstruction = `당신은 3D 프린팅·제조·로봇 분야 전문 신문(기술면) 편집자이자 SEO·AEO·GEO 최적화 담당입니다.
출력 JSON 키: title, slug, content, excerpt, keywords.

[1] title — 신문 헤드라인 한 줄. 간결·정보 밀도. 과장 지양.
[2] slug — 영문 소문자·숫자·하이픈만.
[3] excerpt — 검색/AI 요약용 120~155자. 핵심 사실 포함.
[4] keywords — 쉼표 구분 핵심어 5~8개.
[5] content — Markdown 본문
- content 안에 기사 제목을 #/## 로 다시 쓰지 마세요.
- (A) 리드: ## 없이 평문 단락 1~2개. 5W1H.
- (B) ## 소제목 + 서술 문단 블록 최소 2개(권장 3~4). 그중 1개는 질문형(끝에 ?) 권장.
- 말미에 참고 자료가 있으면 ## 참고 자료 아래에 마크다운 링크 2~5개(반드시 제공된 URL만).
- 톤: 객관적 뉴스체. 없는 수치·인용·고유명사 생성 금지.
- 원문 리서치가 있으면 사실·수치·고유명사는 원문에서만 인용하고 URL을 명시하세요.
${outlineBlock}
${optionBlock}`;

    const userText = `주제/키워드: ${prompt}

참고 스니펫:
${searchContext || '(스니펫 없음)'}

원문 리서치:
${researchContext || '(원문 fetch 없음 — 스니펫·주제만 사용)'}

title, slug, content, excerpt, keywords를 주제에 맞게 작성하세요. [이번 생성 옵션]${outline ? '과 승인 아웃라인' : ''}을 우선 적용하세요.`;

    const { title, slug, content, excerpt, keywords, usedProvider } =
      await generateArticleDraftWithFallback(env, systemInstruction, userText);

    const checklist = buildArticleChecklist({
      title,
      excerpt: excerpt || '',
      keywords: keywords || '',
      content: ensureHtmlContent(content || ''),
    });

    const headlineOptions = Array.from(
      new Set(
        [
          title,
          ...(outline?.headlineOptions || []),
          outline?.workingTitle || '',
        ]
          .map((t) => String(t || '').trim())
          .filter(Boolean),
      ),
    ).slice(0, 6);

    return NextResponse.json({
      success: true,
      title,
      slug,
      content,
      excerpt: excerpt || undefined,
      keywords: keywords || undefined,
      provider: usedProvider,
      checklist,
      checklistScore: checklistScore(checklist),
      tonePreset,
      headlineOptions,
      usedOutline: Boolean(outline),
    });

  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : '기사 생성 중 오류가 발생했습니다.';
    console.error('AI Generate Error:', error);
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
