import { findEnvKey } from '@/lib/admin-auth';

/** OpenAI (유료·저가) */
const DEFAULT_OPENAI_MODEL = 'gpt-4o-mini';
/** Groq Cloud 무료 티에 적합한 생산 모델 */
const DEFAULT_GROQ_MODEL = 'llama-3.3-70b-versatile';

const OPENAI_CHAT = 'https://api.openai.com/v1/chat/completions';
const GROQ_CHAT = 'https://api.groq.com/openai/v1/chat/completions';

export type AiBackend = 'groq' | 'gemini' | 'openai';

export type AssistAction = 'rewrite' | 'expand' | 'shorten' | 'titles' | 'lead' | 'bullets';

const ASSIST_HINT: Record<AssistAction, string> = {
  rewrite: '같은 의미를 유지하며 문장을 다듬고 자연스러운 한국어 뉴스체로 고쳐 주세요.',
  expand: '근거와 맥락을 보강해 2~3배 분량으로 확장하세요. 추측은 "~로 알려졌다" 등으로 표시하세요.',
  shorten: '핵심만 남기고 절반 이하 길이로 압축하세요.',
  titles: '아래 텍스트에 맞는 한국어 뉴스 제목 후보 5개를 JSON 배열로만 답하세요. 형식: ["제목1","제목2",...]',
  lead: '뉴스 리드(도입) 문단 2~4문장을 작성하세요. 5W1H를 반영하되 과장하지 마세요.',
  bullets: '본문을 Markdown 불릿 목록으로 요약 정리하세요.',
};

/**
 * AI_PROVIDER:
 * - auto: Groq → OpenAI → Gemini (키가 있는 제공자만 순서대로)
 * - groq | gemini | openai: 해당 키만 사용
 */
function providerOrder(env: Record<string, unknown>): AiBackend[] {
  const groq = findEnvKey(env, 'GROQ_API_KEY');
  const gemini = findEnvKey(env, 'GEMINI_API_KEY');
  const openai = findEnvKey(env, 'OPENAI_API_KEY');
  const mode = (findEnvKey(env, 'AI_PROVIDER') || 'auto').toLowerCase();

  if (mode === 'groq') return groq ? ['groq'] : [];
  if (mode === 'gemini') return gemini ? ['gemini'] : [];
  if (mode === 'openai') return openai ? ['openai'] : [];

  const list: AiBackend[] = [];
  if (groq) list.push('groq');
  if (openai) list.push('openai');
  if (gemini) list.push('gemini');
  return list;
}

function shouldTryFallback(errMsg: string, httpStatus: number): boolean {
  const m = errMsg.toLowerCase();
  return (
    httpStatus === 429 ||
    httpStatus === 503 ||
    m.includes('quota') ||
    m.includes('rate limit') ||
    m.includes('resource exhausted') ||
    m.includes('limit: 0') ||
    m.includes('exceeded your current quota')
  );
}

const ARTICLE_SCHEMA_DESC = `반드시 JSON 한 덩어리만 출력하세요. 키: title(한국어 제목), slug(영문 소문자·숫자·하이픈만), content(Markdown 본문), excerpt(메타 설명 120~155자), keywords(쉼표 구분 핵심어 5~8개).

[SEO·AEO·GEO — 필수]
- excerpt: 검색·AI 요약용. 클릭베이트·따옴표 과다 금지. 핵심 사실 1문장+맥락.
- keywords: "3D 프린팅, 적층제조"처럼 쉼표 구분. 브랜드·기술·이슈 혼합.
- content 말미에 "## 참고 자료" 섹션을 두고, 제공된 검색 결과가 있으면 마크다운 링크로 2~5개 출처를 적는다. 없으면 생략.
- 가능하면 소제목 중 1개를 질문형(끝에 ?)으로 두어 FAQ/AEO에 활용한다. 예: "## 이번 발표가 시장에 미치는 영향은?"

[content 고정 구조 — 위반 금지]
- 제목은 JSON의 title 필드에만 둔다. content 맨 앞에 # 또는 ## 로 제목을 다시 쓰지 않는다.
- content는 반드시 (1) 리드 (2) 소제목+본문 블록 반복 순서다.
  (1) 리드: ## 없이 평문 단락 1~2개만. 5W1H 핵심 요약, 뉴스체.
  (2) 그 다음부터 각 블록: 한 줄 "## 소제목텍스트" 다음에 빈 줄, 그 아래에 그 소제목에 대한 기사 내용(서술형 단락 1개 이상). 이 "## 소제목 + 본문" 쌍은 통상 최소 2개·권장 3~4개. 단, 시스템의 [이번 생성 옵션]에서 초단신·짧은 분량으로 정한 경우에는 1개만 허용.
- 소제목은 반드시 Markdown H2(## ) 한 줄로만 쓴다. ### 은 필요할 때만 소수.
- 불릿·번호 목록은 보조만. 소제목 아래를 목록만으로 채우지 말고 서술 문단을 반드시 포함한다.
- 에세이·강의록·PPT 개요형 금지. 사실과 전망을 구분하고, 없는 인물·기관명·수치를 지어내지 말 것.`;

async function postChatCompletions(
  url: string,
  apiKey: string,
  label: string,
  body: Record<string, unknown>
): Promise<string> {
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(body),
  });
  const raw = await res.text();
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    const e = new Error(`${label} 응답 파싱 실패 (${res.status})`);
    (e as Error & { status?: number }).status = res.status;
    throw e;
  }
  if (!res.ok) {
    const msg = (data as { error?: { message?: string } }).error?.message || raw.slice(0, 200);
    const e = new Error(msg);
    (e as Error & { status?: number }).status = res.status;
    throw e;
  }
  const choices = data.choices as Array<{ message?: { content?: string } }> | undefined;
  const text = choices?.[0]?.message?.content?.trim();
  if (!text) {
    const e = new Error(`${label}가 빈 응답을 반환했습니다.`);
    (e as Error & { status?: number }).status = res.status;
    throw e;
  }
  return text;
}

async function openaiStyleGenerateArticle(
  url: string,
  label: string,
  apiKey: string,
  model: string,
  systemInstruction: string,
  userText: string
): Promise<{ title: string; slug: string; content: string }> {
  const text = await postChatCompletions(url, apiKey, label, {
    model,
    temperature: 0.65,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: `${systemInstruction}\n\n${ARTICLE_SCHEMA_DESC}` },
      { role: 'user', content: userText },
    ],
  });
  return normalizeArticleJson(text);
}

async function geminiGenerateArticle(
  apiKey: string,
  systemInstruction: string,
  userText: string
): Promise<{ title: string; slug: string; content: string }> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: `${systemInstruction}\n\n${ARTICLE_SCHEMA_DESC}` }] },
      contents: [{ role: 'user', parts: [{ text: userText }] }],
      generationConfig: {
        temperature: 0.65,
        responseMimeType: 'application/json',
        responseSchema: {
          type: 'object',
          properties: {
            title: { type: 'string' },
            slug: { type: 'string' },
            content: { type: 'string' },
          },
          required: ['title', 'slug', 'content'],
        },
      },
    }),
  });
  const raw = await res.text();
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    const e = new Error(`Gemini 응답 파싱 실패 (${res.status})`);
    (e as Error & { status?: number }).status = res.status;
    throw e;
  }
  if (!res.ok) {
    const msg = (data as { error?: { message?: string } }).error?.message || raw.slice(0, 200);
    const e = new Error(msg);
    (e as Error & { status?: number }).status = res.status;
    throw e;
  }
  const candidates = data.candidates as Array<{ content?: { parts?: Array<{ text?: string }> } }> | undefined;
  const text = candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    const e = new Error('Gemini가 빈 응답을 반환했습니다.');
    (e as Error & { status?: number }).status = res.status;
    throw e;
  }
  return normalizeArticleJson(text);
}

export type ArticleDraftResult = {
  title: string;
  slug: string;
  content: string;
  excerpt?: string;
  keywords?: string;
};

function normalizeArticleJson(text: string): ArticleDraftResult {
  let parsed: {
    title?: string;
    slug?: string;
    content?: string;
    excerpt?: string;
    keywords?: string | string[];
  };
  try {
    parsed = JSON.parse(text) as typeof parsed;
  } catch {
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) throw new Error('AI 응답이 올바른 JSON이 아닙니다.');
    parsed = JSON.parse(m[0]) as typeof parsed;
  }
  const title = String(parsed.title || '').trim();
  const slug = String(parsed.slug || '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-|-$/g, '');
  const content = String(parsed.content || '').trim();
  const excerpt = String(parsed.excerpt || '').trim().slice(0, 160);
  const keywords = Array.isArray(parsed.keywords)
    ? parsed.keywords.map(String).join(', ')
    : String(parsed.keywords || '').trim();
  if (!title || !content) {
    throw new Error('생성된 초안에 제목 또는 본문이 비어 있습니다.');
  }
  return {
    title,
    slug: slug || `article-${Date.now()}`,
    content,
    ...(excerpt ? { excerpt } : {}),
    ...(keywords ? { keywords } : {}),
  };
}

/**
 * 기사 초안: 순서대로 시도, 할당량/429 시 다음 제공자로 폴백
 */
export async function generateArticleDraftWithFallback(
  env: Record<string, unknown>,
  systemInstruction: string,
  userText: string
): Promise<ArticleDraftResult & { usedProvider: AiBackend }> {
  const order = providerOrder(env);
  if (order.length === 0) {
    throw new Error(
      'AI 키가 없습니다. Cloudflare 환경 변수에 GROQ_API_KEY(권장·무료 티), 또는 GEMINI_API_KEY / OPENAI_API_KEY 중 하나를 설정하세요.'
    );
  }

  const geminiKey = findEnvKey(env, 'GEMINI_API_KEY');
  const openaiKey = findEnvKey(env, 'OPENAI_API_KEY');
  const groqKey = findEnvKey(env, 'GROQ_API_KEY');
  const openaiModel = findEnvKey(env, 'OPENAI_MODEL') || DEFAULT_OPENAI_MODEL;
  const groqModel = findEnvKey(env, 'GROQ_MODEL') || DEFAULT_GROQ_MODEL;

  let lastError = '';

  for (const p of order) {
    try {
      if (p === 'groq' && groqKey) {
        const data = await openaiStyleGenerateArticle(GROQ_CHAT, 'Groq', groqKey, groqModel, systemInstruction, userText);
        return { ...data, usedProvider: 'groq' };
      }
      if (p === 'gemini' && geminiKey) {
        const data = await geminiGenerateArticle(geminiKey, systemInstruction, userText);
        return { ...data, usedProvider: 'gemini' };
      }
      if (p === 'openai' && openaiKey) {
        const data = await openaiStyleGenerateArticle(OPENAI_CHAT, 'OpenAI', openaiKey, openaiModel, systemInstruction, userText);
        return { ...data, usedProvider: 'openai' };
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      const status = (e as Error & { status?: number }).status ?? 0;
      lastError = msg;
      const next = order[order.indexOf(p) + 1];
      if (next && shouldTryFallback(msg, status)) {
        console.warn(`[ai-providers] ${p} failed (${status}), trying ${next}:`, msg.slice(0, 200));
        continue;
      }
      throw e;
    }
  }

  throw new Error(lastError || 'AI 기사 생성에 실패했습니다.');
}

function parseJsonObject(text: string): Record<string, unknown> {
  try {
    return JSON.parse(text) as Record<string, unknown>;
  } catch {
    const m = text.match(/\{[\s\S]*\}/);
    if (!m) throw new Error('AI 응답이 올바른 JSON 객체가 아닙니다.');
    return JSON.parse(m[0]) as Record<string, unknown>;
  }
}

async function openaiStyleJsonObject(
  url: string,
  label: string,
  apiKey: string,
  model: string,
  systemInstruction: string,
  userText: string,
): Promise<Record<string, unknown>> {
  const text = await postChatCompletions(url, apiKey, label, {
    model,
    temperature: 0.55,
    response_format: { type: 'json_object' },
    messages: [
      { role: 'system', content: `${systemInstruction}\n\n반드시 JSON 객체 한 덩어리만 출력하세요.` },
      { role: 'user', content: userText },
    ],
  });
  return parseJsonObject(text);
}

async function geminiJsonObject(
  apiKey: string,
  systemInstruction: string,
  userText: string,
): Promise<Record<string, unknown>> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: `${systemInstruction}\n\n반드시 JSON 객체만 출력하세요.` }] },
      contents: [{ role: 'user', parts: [{ text: userText }] }],
      generationConfig: {
        temperature: 0.55,
        responseMimeType: 'application/json',
      },
    }),
  });
  const raw = await res.text();
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    const e = new Error(`Gemini 응답 파싱 실패 (${res.status})`);
    (e as Error & { status?: number }).status = res.status;
    throw e;
  }
  if (!res.ok) {
    const msg = (data as { error?: { message?: string } }).error?.message || raw.slice(0, 200);
    const e = new Error(msg);
    (e as Error & { status?: number }).status = res.status;
    throw e;
  }
  const candidates = data.candidates as Array<{ content?: { parts?: Array<{ text?: string }> } }> | undefined;
  const text = candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) {
    const e = new Error('Gemini가 빈 응답을 반환했습니다.');
    (e as Error & { status?: number }).status = res.status;
    throw e;
  }
  return parseJsonObject(text);
}

/** 자유 JSON 객체 생성 (아웃라인 등) */
export async function generateJsonObjectWithFallback(
  env: Record<string, unknown>,
  systemInstruction: string,
  userText: string,
): Promise<{ data: Record<string, unknown>; usedProvider: AiBackend }> {
  const order = providerOrder(env);
  if (order.length === 0) {
    throw new Error(
      'AI 키가 없습니다. GROQ_API_KEY / OPENAI_API_KEY / GEMINI_API_KEY 중 하나를 설정하세요.',
    );
  }

  const geminiKey = findEnvKey(env, 'GEMINI_API_KEY');
  const openaiKey = findEnvKey(env, 'OPENAI_API_KEY');
  const groqKey = findEnvKey(env, 'GROQ_API_KEY');
  const openaiModel = findEnvKey(env, 'OPENAI_MODEL') || DEFAULT_OPENAI_MODEL;
  const groqModel = findEnvKey(env, 'GROQ_MODEL') || DEFAULT_GROQ_MODEL;
  let lastError = '';

  for (const p of order) {
    try {
      if (p === 'groq' && groqKey) {
        const data = await openaiStyleJsonObject(
          GROQ_CHAT,
          'Groq',
          groqKey,
          groqModel,
          systemInstruction,
          userText,
        );
        return { data, usedProvider: 'groq' };
      }
      if (p === 'gemini' && geminiKey) {
        const data = await geminiJsonObject(geminiKey, systemInstruction, userText);
        return { data, usedProvider: 'gemini' };
      }
      if (p === 'openai' && openaiKey) {
        const data = await openaiStyleJsonObject(
          OPENAI_CHAT,
          'OpenAI',
          openaiKey,
          openaiModel,
          systemInstruction,
          userText,
        );
        return { data, usedProvider: 'openai' };
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      const status = (e as Error & { status?: number }).status ?? 0;
      lastError = msg;
      const next = order[order.indexOf(p) + 1];
      if (next && shouldTryFallback(msg, status)) {
        console.warn(`[ai-providers] ${p} json failed (${status}), trying ${next}:`, msg.slice(0, 200));
        continue;
      }
      throw e;
    }
  }

  throw new Error(lastError || 'AI JSON 생성에 실패했습니다.');
}

async function geminiAssist(
  apiKey: string,
  instruction: string,
  wantJsonArray: boolean
): Promise<{ text: string; titles?: string[] }> {
  const genCfg: Record<string, unknown> = {
    temperature: 0.5,
    responseMimeType: wantJsonArray ? 'application/json' : 'text/plain',
  };
  if (wantJsonArray) {
    genCfg.responseSchema = {
      type: 'array',
      items: { type: 'string' },
      minItems: 3,
      maxItems: 7,
    };
  }
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: instruction }] }],
      generationConfig: genCfg,
    }),
  });
  const raw = await res.text();
  let data: Record<string, unknown>;
  try {
    data = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    const e = new Error(`Gemini 응답 오류 (${res.status})`);
    (e as Error & { status?: number }).status = res.status;
    throw e;
  }
  if (!res.ok) {
    const msg = (data as { error?: { message?: string } }).error?.message || raw.slice(0, 200);
    const e = new Error(msg);
    (e as Error & { status?: number }).status = res.status;
    throw e;
  }
  const candidates = data.candidates as Array<{ content?: { parts?: Array<{ text?: string }> } }> | undefined;
  let out = candidates?.[0]?.content?.parts?.[0]?.text?.trim() || '';
  if (wantJsonArray) {
    try {
      const arr = JSON.parse(out) as unknown;
      if (Array.isArray(arr)) {
        const titles = arr.map(String).filter(Boolean);
        return { text: titles.map((t, i) => `${i + 1}. ${t}`).join('\n'), titles };
      }
    } catch {
      /* fall through */
    }
    return { text: out, titles: [] };
  }
  return { text: out };
}

async function openaiCompatAssist(
  url: string,
  label: string,
  apiKey: string,
  model: string,
  instruction: string,
  wantJsonArray: boolean
): Promise<{ text: string; titles?: string[] }> {
  const system = wantJsonArray
    ? '답은 반드시 JSON 문자열 배열만 출력하세요. 예: ["제목1","제목2"]. 다른 설명 없음.'
    : '한국어로 요청을 수행하세요. 불필요한 서론 없이 결과 본문만 출력하세요.';

  const out = await postChatCompletions(url, apiKey, label, {
    model,
    temperature: 0.5,
    ...(wantJsonArray ? { response_format: { type: 'json_object' } } : {}),
    messages: [
      { role: 'system', content: system },
      {
        role: 'user',
        content: wantJsonArray
          ? `${instruction}\n\nJSON 객체로 답하세요: {"titles":["제목1","제목2",...]} (5개 내외)`
          : instruction,
      },
    ],
  });

  if (wantJsonArray) {
    try {
      const obj = JSON.parse(out) as { titles?: unknown };
      if (Array.isArray(obj.titles)) {
        const titles = obj.titles.map(String).filter(Boolean);
        return { text: titles.map((t, i) => `${i + 1}. ${t}`).join('\n'), titles };
      }
    } catch {
      try {
        const arr = JSON.parse(out) as unknown;
        if (Array.isArray(arr)) {
          const titles = arr.map(String).filter(Boolean);
          return { text: titles.map((t, i) => `${i + 1}. ${t}`).join('\n'), titles };
        }
      } catch {
        /* ignore */
      }
    }
    return { text: out, titles: [] };
  }
  return { text: out };
}

export async function runAssistWithFallback(
  env: Record<string, unknown>,
  action: AssistAction,
  text: string,
  context?: string
): Promise<{ result: string; titles: string[]; usedProvider: AiBackend }> {
  const order = providerOrder(env);
  if (order.length === 0) {
    throw new Error('GROQ_API_KEY, GEMINI_API_KEY, OPENAI_API_KEY 중 하나가 필요합니다.');
  }

  const ctx = context?.trim();
  const userBlock = ctx ? `[전체 맥락]\n${ctx}\n\n[대상 텍스트]\n${text}` : `[대상 텍스트]\n${text}`;
  const instruction = `${ASSIST_HINT[action]}\n\n${userBlock}`;
  const wantJsonArray = action === 'titles';

  const geminiKey = findEnvKey(env, 'GEMINI_API_KEY');
  const openaiKey = findEnvKey(env, 'OPENAI_API_KEY');
  const groqKey = findEnvKey(env, 'GROQ_API_KEY');
  const openaiModel = findEnvKey(env, 'OPENAI_MODEL') || DEFAULT_OPENAI_MODEL;
  const groqModel = findEnvKey(env, 'GROQ_MODEL') || DEFAULT_GROQ_MODEL;

  let lastError = '';

  for (const p of order) {
    try {
      if (p === 'groq' && groqKey) {
        const r = await openaiCompatAssist(GROQ_CHAT, 'Groq', groqKey, groqModel, instruction, wantJsonArray);
        return { result: r.text, titles: r.titles ?? [], usedProvider: 'groq' };
      }
      if (p === 'gemini' && geminiKey) {
        const r = await geminiAssist(geminiKey, instruction, wantJsonArray);
        return { result: r.text, titles: r.titles ?? [], usedProvider: 'gemini' };
      }
      if (p === 'openai' && openaiKey) {
        const r = await openaiCompatAssist(OPENAI_CHAT, 'OpenAI', openaiKey, openaiModel, instruction, wantJsonArray);
        return { result: r.text, titles: r.titles ?? [], usedProvider: 'openai' };
      }
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      const status = (e as Error & { status?: number }).status ?? 0;
      lastError = msg;
      const next = order[order.indexOf(p) + 1];
      if (next && shouldTryFallback(msg, status)) {
        console.warn(`[ai-providers] assist ${p} failed, trying ${next}`);
        continue;
      }
      throw e;
    }
  }

  throw new Error(lastError || '어시스턴트 호출 실패');
}
