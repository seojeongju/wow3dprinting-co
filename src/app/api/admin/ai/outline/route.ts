import { NextRequest, NextResponse } from 'next/server';
import { assertAdminOrPassword, getBindingsEnv } from '@/lib/admin-auth';
import {
  type ArticleDepthPreset,
  type ArticleLengthPreset,
  type ArticleTonePreset,
  articleTonePresetLabel,
  buildArticleDraftOptionInstructions,
  clampCustomArticleChars,
} from '@/lib/ai-draft-presets';
import { generateJsonObjectWithFallback } from '@/lib/ai-providers';

export const runtime = 'edge';

export type OutlineSection = {
  heading: string;
  points: string[];
  questionStyle?: boolean;
};

export type ArticleOutline = {
  workingTitle: string;
  angle: string;
  leadPoints: string[];
  sections: OutlineSection[];
  headlineOptions: string[];
};

function normalizeOutline(raw: Record<string, unknown>): ArticleOutline {
  const sectionsRaw = Array.isArray(raw.sections) ? raw.sections : [];
  const sections: OutlineSection[] = sectionsRaw
    .map((s) => {
      const row = (s || {}) as Record<string, unknown>;
      const heading = String(row.heading || row.title || '').trim();
      const points = Array.isArray(row.points)
        ? row.points.map(String).map((p) => p.trim()).filter(Boolean)
        : Array.isArray(row.bullets)
          ? row.bullets.map(String).map((p) => p.trim()).filter(Boolean)
          : [];
      return {
        heading,
        points: points.slice(0, 6),
        questionStyle: Boolean(row.questionStyle) || heading.endsWith('?'),
      };
    })
    .filter((s) => s.heading);

  const headlineOptions = (
    Array.isArray(raw.headlineOptions)
      ? raw.headlineOptions
      : Array.isArray(raw.headlines)
        ? raw.headlines
        : []
  )
    .map(String)
    .map((t) => t.trim())
    .filter(Boolean)
    .slice(0, 6);

  const leadPoints = (Array.isArray(raw.leadPoints) ? raw.leadPoints : [])
    .map(String)
    .map((p) => p.trim())
    .filter(Boolean)
    .slice(0, 5);

  const workingTitle =
    String(raw.workingTitle || raw.title || headlineOptions[0] || '').trim() || '제목 미정';

  return {
    workingTitle,
    angle: String(raw.angle || raw.angleSummary || '').trim(),
    leadPoints,
    sections: sections.slice(0, 6),
    headlineOptions:
      headlineOptions.length > 0
        ? headlineOptions
        : [workingTitle].filter(Boolean),
  };
}

/**
 * 다단계 초안 1단계: 아웃라인 + 헤드라인 후보
 */
export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      prompt?: string;
      searchResults?: Array<{ title?: string; source?: string; snippet?: string; link?: string }>;
      researchContext?: string;
      password?: string;
      lengthPreset?: string;
      lengthChars?: number;
      depthPreset?: string;
      tonePreset?: string;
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

    const searchContext =
      body.searchResults
        ?.map(
          (res) =>
            `제목: ${res.title || ''}\n출처: ${res.source || ''}\nURL: ${res.link || ''}\n요약: ${res.snippet || ''}`,
        )
        .join('\n\n') || '';
    const researchContext = (body.researchContext || '').trim().slice(0, 10000);

    const systemInstruction = `당신은 3D 프린팅·제조 전문 신문 데스크입니다.
본문을 쓰지 말고, 편집자가 승인할 수 있는 기사 아웃라인 JSON만 만듭니다.

JSON 키:
- workingTitle: 작업용 헤드라인 1개
- angle: 기사 각도 한 문장
- leadPoints: 리드에 넣을 5W1H 포인트 문자열 배열(2~4)
- sections: [{ heading, points[], questionStyle? }] — 소제목 2~4개. 그중 1개는 질문형(heading 끝 ?) 권장
- headlineOptions: 대체 헤드라인 후보 4~5개 (A/B 테스트용, workingTitle 포함 가능)

규칙:
- 참고 자료에 없는 고유명사·수치 금지
- 톤: ${articleTonePresetLabel(tonePreset)}
${optionBlock}`;

    const userText = `주제/키워드: ${prompt}

참고 스니펫:
${searchContext || '(없음)'}

원문 리서치:
${researchContext || '(없음)'}

아웃라인 JSON을 작성하세요.`;

    const env = getBindingsEnv() as Record<string, unknown>;
    const { data, usedProvider } = await generateJsonObjectWithFallback(
      env,
      systemInstruction,
      userText,
    );
    const outline = normalizeOutline(data);

    if (outline.sections.length < 1) {
      return NextResponse.json(
        { success: false, message: '아웃라인 섹션이 비어 있습니다. 다시 시도하세요.' },
        { status: 502 },
      );
    }

    return NextResponse.json({
      success: true,
      outline,
      provider: usedProvider,
      tonePreset,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : '아웃라인 생성 오류';
    console.error('AI Outline Error:', error);
    return NextResponse.json({ success: false, message }, { status: 500 });
  }
}
