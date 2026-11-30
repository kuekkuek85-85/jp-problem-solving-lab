import { GoogleGenerativeAI, HarmBlockThreshold, HarmCategory } from "@google/generative-ai";

// 서버 전용 AI 호출 헬퍼.
// - 기본 공급자는 Gemini. 호출마다 provider: "openai" 를 주면 OpenAI를 먼저 쓰고, 실패하면 Gemini로 자동 전환한다.
// - 대회(교내 인공지능 프로그래밍 대회)는 교사가 결제한 OpenAI API를 우선 사용한다(providerForLab 참고).
// - 학생 개인정보(실명·학번)는 프롬프트에 포함하지 않는다.

// 사용 모델. Google이 구모델을 예고 없이 종료(404)할 수 있으므로, 문제 시 여기만 최신 모델로 교체.
const GEMINI_MODEL = "gemini-3.6-flash";
// OpenAI 모델은 환경변수로 바꿀 수 있다(배포 후에도 코드 수정 없이 교체 가능).
const OPENAI_MODEL = () => process.env.OPENAI_MODEL || "gpt-5-mini";

export type AiProvider = "openai" | "gemini";

export interface AiCallOptions {
  provider?: AiProvider; // 먼저 시도할 공급자(기본 gemini). 실패 시 다른 쪽으로 전환.
  maxOutputTokens?: number;
  timeoutMs?: number;
}

export interface AiTextResult {
  text: string;
  provider: AiProvider;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
  fellBack: boolean; // 먼저 시도한 공급자가 실패해 다른 쪽으로 넘어갔는지
}

let client: GoogleGenerativeAI | null = null;

function getClient(): GoogleGenerativeAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY 환경변수가 설정되지 않았습니다.");
  if (!client) client = new GoogleGenerativeAI(apiKey);
  return client;
}

// 학교 활동용 양성(良性) 콘텐츠가 안전필터에 과도하게 차단되지 않도록 임계값을 낮춘다.
const SAFETY = [
  HarmCategory.HARM_CATEGORY_HARASSMENT,
  HarmCategory.HARM_CATEGORY_HATE_SPEECH,
  HarmCategory.HARM_CATEGORY_SEXUALLY_EXPLICIT,
  HarmCategory.HARM_CATEGORY_DANGEROUS_CONTENT,
].map((category) => ({ category, threshold: HarmBlockThreshold.BLOCK_NONE }));

// 일시적 5xx/overload 대비 1회 재시도.
async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch {
    await new Promise((r) => setTimeout(r, 800));
    return await fn();
  }
}

async function callGemini(system: string, user: string, json: boolean, opts: AiCallOptions): Promise<AiTextResult> {
  const model = getClient().getGenerativeModel({
    model: GEMINI_MODEL,
    systemInstruction: system,
    safetySettings: SAFETY,
    generationConfig: {
      ...(json ? { responseMimeType: "application/json" } : {}),
      ...(opts.maxOutputTokens ? { maxOutputTokens: opts.maxOutputTokens } : {}),
    },
  });
  const result = await withRetry(() => model.generateContent(user));
  const usage = result.response.usageMetadata;
  return {
    text: result.response.text(),
    provider: "gemini",
    model: GEMINI_MODEL,
    inputTokens: usage?.promptTokenCount,
    outputTokens: usage?.candidatesTokenCount,
    fellBack: false,
  };
}

// OpenAI Chat Completions (SDK 없이 fetch). 키는 서버 환경변수 OPENAI_API_KEY에만 둔다.
async function callOpenAI(system: string, user: string, json: boolean, opts: AiCallOptions): Promise<AiTextResult> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) throw new Error("OPENAI_API_KEY 환경변수가 설정되지 않았습니다.");
  const model = OPENAI_MODEL();
  const body: Record<string, unknown> = {
    model,
    messages: [
      // json_object 모드는 메시지에 'JSON' 단어가 있어야 한다.
      { role: "system", content: json ? `${system}\n\nRespond with a single JSON object.` : system },
      { role: "user", content: user },
    ],
  };
  if (opts.maxOutputTokens) body.max_completion_tokens = opts.maxOutputTokens;
  if (json) body.response_format = { type: "json_object" };
  // 추론형 모델의 속도 조절(선택). 지원하지 않는 모델이면 비워 두세요.
  // GPT-5 계열은 기본 'low'로 빠르게(필요하면 OPENAI_REASONING_EFFORT로 바꾸거나 none으로 끔).
  const effort = process.env.OPENAI_REASONING_EFFORT ?? (model.startsWith("gpt-5") ? "low" : "");
  if (effort && effort !== "none") body.reasoning_effort = effort;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 100_000);
  try {
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data?.error?.message ?? `HTTP ${res.status}`;
      throw new Error(`OpenAI 오류(${res.status}): ${String(msg).slice(0, 200)}`);
    }
    const text: string = data?.choices?.[0]?.message?.content ?? "";
    if (!text) throw new Error("OpenAI 응답이 비어 있습니다(출력 토큰 한도를 늘려 보세요).");
    return {
      text,
      provider: "openai",
      model: data?.model ?? model,
      inputTokens: data?.usage?.prompt_tokens,
      outputTokens: data?.usage?.completion_tokens,
      fellBack: false,
    };
  } finally {
    clearTimeout(timer);
  }
}

function hasKey(p: AiProvider) {
  return p === "openai" ? !!process.env.OPENAI_API_KEY : !!process.env.GEMINI_API_KEY;
}

// 공급자 순서대로 시도(첫 번째가 실패하면 두 번째로). 키가 없는 공급자는 건너뛴다.
async function callWithFallback(system: string, user: string, json: boolean, opts: AiCallOptions): Promise<AiTextResult> {
  const first: AiProvider = opts.provider ?? "gemini";
  const order: AiProvider[] = first === "openai" ? ["openai", "gemini"] : ["gemini", "openai"];
  // Gemini가 실패하면(과부하·한도 등) OpenAI로도 한 번 더 시도한다 — 수업·연수 중 AI 기능이 멈추지 않게.
  const candidates = order;
  const available = candidates.filter(hasKey);
  if (available.length === 0) throw new Error("AI 키(OPENAI_API_KEY 또는 GEMINI_API_KEY)가 설정되지 않았습니다.");
  let lastErr: unknown = null;
  for (let i = 0; i < available.length; i++) {
    const p = available[i];
    try {
      const r = p === "openai" ? await callOpenAI(system, user, json, opts) : await callGemini(system, user, json, opts);
      return { ...r, fellBack: p !== first };
    } catch (e) {
      lastErr = e;
      console.error(`[ai] ${p} 실패${i < available.length - 1 ? " → 다음 공급자로 전환" : ""}:`, e instanceof Error ? e.message : e);
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("AI 호출 실패");
}

// 서버 라우트 전용: 학생 개인정보(실명·학번)를 프롬프트에 포함하지 않는다.
export async function generateJson<T>(systemPrompt: string, userPrompt: string, opts: AiCallOptions = {}): Promise<T> {
  const r = await callWithFallback(systemPrompt, userPrompt, true, opts);
  // 모델이 간혹 ```json 코드펜스로 감싸거나 앞뒤에 설명을 붙일 수 있어, JSON 본문만 안전하게 추출한다.
  try {
    return JSON.parse(extractJson(r.text)) as T;
  } catch (e) {
    // 응답이 잘렸거나 형식이 깨졌으면 다른 공급자로 한 번 더 시도한다.
    console.error("[ai] JSON 해석 실패 → 다른 공급자로 재시도:", e instanceof Error ? e.message : e);
    const other: AiProvider = (opts.provider ?? "gemini") === "openai" ? "gemini" : "openai";
    const r2 = await callWithFallback(systemPrompt, userPrompt, true, { ...opts, provider: other });
    return JSON.parse(extractJson(r2.text)) as T;
  }
}

function extractJson(raw: string): string {
  let t = raw.trim();
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  const first = t.search(/[[{]/);
  const last = Math.max(t.lastIndexOf("}"), t.lastIndexOf("]"));
  if (first >= 0 && last > first) t = t.slice(first, last + 1);
  return t;
}

export async function generateText(systemPrompt: string, userPrompt: string, opts: AiCallOptions = {}): Promise<string> {
  return (await callWithFallback(systemPrompt, userPrompt, false, opts)).text;
}

// 공급자·토큰 사용량까지 필요할 때(대회 스튜디오·사용량 집계).
export async function generateTextWithMeta(systemPrompt: string, userPrompt: string, opts: AiCallOptions = {}): Promise<AiTextResult> {
  return callWithFallback(systemPrompt, userPrompt, false, opts);
}

// 연구소별 우선 공급자: 대회는 OpenAI 우선(실패 시 Gemini), 그 외는 기존대로 Gemini.
export function providerForLab(sessionCode: string | undefined | null): AiProvider {
  // 대회·학부모 연수(11/30)는 OpenAI 우선(실패 시 Gemini).
  return sessionCode && (sessionCode.startsWith("contest") || sessionCode.startsWith("parent")) ? "openai" : "gemini";
}

// 연결 확인(교사 화면 「AI 연결 테스트」): 지정한 공급자 하나만, 전환 없이 짧게 호출해 본다.
export async function pingProvider(p: AiProvider): Promise<{ ok: boolean; model?: string; ms: number; error?: string }> {
  const t0 = Date.now();
  if (!hasKey(p)) return { ok: false, ms: 0, error: `${p === "openai" ? "OPENAI_API_KEY" : "GEMINI_API_KEY"} 환경변수가 없습니다.` };
  try {
    const opts: AiCallOptions = { maxOutputTokens: 2000, timeoutMs: 30_000 };
    const r = p === "openai"
      ? await callOpenAI("짧게 답해.", "연결 확인입니다. '확인'이라고만 답해 주세요.", false, opts)
      : await callGemini("짧게 답해.", "연결 확인입니다. '확인'이라고만 답해 주세요.", false, opts);
    return { ok: true, model: r.model, ms: Date.now() - t0 };
  } catch (e) {
    return { ok: false, ms: Date.now() - t0, error: e instanceof Error ? e.message.slice(0, 240) : String(e) };
  }
}
