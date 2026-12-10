import { NextRequest, NextResponse } from 'next/server';
import { assertAdminAuthorized, getBindingsEnv } from '@/lib/admin-auth';
import {
  type ArticleDepthPreset,
  type ArticleLengthPreset,
  buildArticleDraftOptionInstructions,
  clampCustomArticleChars,
} from '@/lib/ai-draft-presets';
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
      password?: string;
      /** 분량 프리셋 (기본 medium) */
      lengthPreset?: string;
      /** lengthPreset=custom 일 때 목표 글자 수 */
      lengthChars?: number;
      /** 서술 깊이 (기본 standard) */
      depthPreset?: string;
    };

    const auth = assertAdminAuthorized(body.password);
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

    const rawLen = (body.lengthPreset || 'medium').toLowerCase();
    const lengthPreset: ArticleLengthPreset = allowedLength.has(rawLen as ArticleLengthPreset)
      ? (rawLen as ArticleLengthPreset)
      : 'medium';

    const rawDepth = (body.depthPreset || 'standard').toLowerCase();
    const depthPreset: ArticleDepthPreset = allowedDepth.has(rawDepth as ArticleDepthPreset)
      ? (rawDepth as ArticleDepthPreset)
      : 'standard';

    const lengthChars =
      lengthPreset === 'custom' ? clampCustomArticleChars(Number(body.lengthChars)) : undefined;

    const optionBlock = buildArticleDraftOptionInstructions(lengthPreset, lengthChars, depthPreset);

    const env = getBindingsEnv() as Record<string, unknown>;

    const searchContext =
      body.searchResults
        ?.map(
          (res) =>
            `제목: ${res.title || ''}\n출처: ${res.source || ''}\nURL: ${res.link || ''}\n요약: ${res.snippet || ''}`
        )
        .join('\n\n') || '';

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
- 말미에 참고 자료가 있으면 ## 참고 자료 아래에 마크다운 링크 2~5개.
- 톤: 객관적 뉴스체. 없는 수치·인용·고유명사 생성 금지.

${optionBlock}`;

    const userText = `주제/키워드: ${prompt}

참고 자료:
${searchContext || '(참고 자료 없음 — 주제에 맞는 일반적인 구조의 초안을 작성하세요.)'}

title, slug, content, excerpt, keywords를 주제에 맞게 작성하세요. [이번 생성 옵션]을 우선 적용하세요.`;

    const { title, slug, content, excerpt, keywords, usedProvider } =
      await generateArticleDraftWithFallback(env, systemInstruction, userText);

    return NextResponse.json({
      success: true,
      title,
      slug,
      content,
      excerpt: excerpt || undefined,
      keywords: keywords || undefined,
      provider: usedProvider,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : '기사 생성 중 오류가 발생했습니다.';
    console.error('AI Generate Error:', error);
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
