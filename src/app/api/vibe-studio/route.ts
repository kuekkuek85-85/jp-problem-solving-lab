import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { generateTextWithMeta } from "@/lib/gemini";
import { isContestLab } from "@/lib/constants";
import { buildSpecMd } from "@/lib/spec-export";
import { stripMarkdown } from "@/lib/plain-text";
import { claimAiCall, recordAiResult } from "@/lib/ai-quota";
import type { ProjectDoc, VibeLogDoc } from "@/lib/types";

// 대회 '바이브 코딩 스튜디오' — 학생 프롬프트 → AI가 단일 HTML 전체를 만들거나 고친다.
// 모든 요청(프롬프트·설명·HTML·공급자·토큰)은 projects/{id}/vibeLog 에 저장되어 심사 근거가 된다.
// 학생 실명·학번은 AI로 보내지 않는다(설계서·현재 HTML·프롬프트만).
// OpenAI가 느리거나 실패해도 Gemini로 넘어갈 시간을 확보한다.
export const maxDuration = 300;

const MAX_PROMPT = 2000;
const MAX_BASE_HTML = 120_000;
const MAX_OUT_HTML = 300_000;

const SYSTEM_PROMPT = `너는 중학생과 함께 웹앱을 만드는 '바이브 코딩' 도우미야. 대회 주제는 '배리어 프리(누구나 쉽고 편리하게)'야.

[결과물 규칙]
- 외부 파일 없이 열리는 **완전한 단일 HTML 문서**(<!doctype html>부터 </html>까지)를 만든다. CSS·JS는 문서 안에 넣는다.
- 외부 CDN·외부 이미지 주소·API 키·서버 호출은 쓰지 않는다. 그림은 이모지·SVG·CSS로. 저장이 필요하면 localStorage.
- 학생이 요청한 범위만 바꾸고, 이미 있던 기능과 화면은 유지한다. 설계서에 없는 큰 기능을 마음대로 추가하지 않는다.
- 요청이 모호하면 가장 단순하게 만들고, 무엇을 가정했는지 설명에 적는다.
- 화면 글은 한국어. 접근성 기본기를 지킨다: <html lang="ko">, 넉넉한 글자 크기와 명도 대비, 버튼엔 글자나 aria-label, 이미지엔 대체 텍스트, 키보드로도 조작 가능.
- 필요하면 브라우저 음성 기능(speechSynthesis 읽어주기, SpeechRecognition 받아쓰기)을 쓸 수 있다.
- 개인정보(이름·전화번호 등) 입력을 요구하지 않는다. 비하·차별·동정하는 표현을 쓰지 않는다.

[답변 형식 — 반드시]
1) 첫 줄은 "설명:"으로 시작하고, 3~6줄의 쉬운 말로 무엇을 만들었는지/바꿨는지와 학생이 직접 확인해 볼 점 1~2개를 적는다. 마크다운 기호(**, #)는 쓰지 않는다.
2) 그 다음에 \`\`\`html 코드 블록 하나에 전체 HTML을 넣는다. 코드 블록은 하나만.`;

function extractHtml(raw: string): { html: string; explanation: string } {
  const fences = [...raw.matchAll(/```html\s*([\s\S]*?)```/gi)];
  let html = "";
  let explanation = raw;
  if (fences.length) {
    const last = fences[fences.length - 1];
    html = last[1].trim();
    explanation = raw.slice(0, last.index ?? 0);
  } else {
    const i = raw.search(/<!doctype html|<html[\s>]/i);
    if (i >= 0) {
      html = raw.slice(i).replace(/```\s*$/, "").trim();
      explanation = raw.slice(0, i);
    }
  }
  explanation = stripMarkdown(explanation.replace(/^\s*설명\s*[:：]\s*/m, "")).slice(0, 2000);
  return { html, explanation };
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { sessionCode, studentId, projectId, baseVersionId } = body as Record<string, string | undefined>;
  const prompt = String(body.prompt ?? "").trim();
  if (!sessionCode || !studentId || !projectId) {
    return NextResponse.json({ ok: false, error: "잘못된 요청입니다." }, { status: 400 });
  }
  if (!isContestLab(sessionCode)) {
    return NextResponse.json({ ok: false, error: "대회 세션에서만 쓸 수 있어요." }, { status: 403 });
  }
  if (!prompt) return NextResponse.json({ ok: false, error: "요청 내용을 적어 주세요." }, { status: 400 });
  if (prompt.length > MAX_PROMPT) {
    return NextResponse.json({ ok: false, error: `요청은 ${MAX_PROMPT}자 이내로 적어 주세요.` }, { status: 400 });
  }

  const db = getAdminDb();
  const base = `sessions/${sessionCode}`;
  const projectRef = db.doc(`${base}/students/${studentId}/projects/${projectId}`);

  try {
    const [sessionSnap, projectSnap] = await Promise.all([db.doc(base).get(), projectRef.get()]);
    if (sessionSnap.data()?.aiEnabled === false) {
      return NextResponse.json({ ok: false, error: "감독 선생님이 AI를 잠시 멈췄어요. 안내를 기다려 주세요." }, { status: 423 });
    }
    const project = projectSnap.data() as ProjectDoc | undefined;
    if (!project) return NextResponse.json({ ok: false, error: "프로젝트를 찾을 수 없어요." }, { status: 404 });

    const claim = await claimAiCall(sessionCode, studentId);
    if (!claim.allowed) {
      return NextResponse.json(
        {
          ok: false,
          error:
            claim.blockedBy === "student"
              ? "AI 요청 횟수를 모두 사용했어요. 지금 버전을 다듬어 제출해 보세요."
              : "대회 전체 AI 사용량이 한도에 도달했어요. 감독 선생님께 알려 주세요.",
          left: claim.left,
        },
        { status: 429 }
      );
    }

    // 바탕이 될 HTML: 학생이 고른 버전(되돌린 버전 포함) → 없으면 현재 버전.
    let baseHtml = project.vibeCurrentHtml ?? "";
    let baseId: string | null = project.vibeCurrentId ?? null;
    if (baseVersionId) {
      const v = await projectRef.collection("vibeLog").doc(baseVersionId).get();
      if (v.exists) {
        baseHtml = (v.data()?.html as string) ?? "";
        baseId = baseVersionId;
      }
    }
    const recent = await projectRef.collection("vibeLog").orderBy("n", "desc").limit(4).get();
    const history = recent.docs
      .map((d) => d.data() as VibeLogDoc)
      .reverse()
      .map((d) => `- ${d.n}번째 요청: ${d.prompt.slice(0, 300)}`)
      .join("\n");

    const userPrompt = [
      "[설계서]",
      buildSpecMd(project).slice(0, 8000),
      "",
      "[지금까지의 요청]",
      history || "(처음 요청)",
      "",
      "[현재 HTML]",
      baseHtml ? baseHtml.slice(0, MAX_BASE_HTML) : "(아직 없음 — 설계서를 바탕으로 처음 만드는 중)",
      "",
      "[이번 요청]",
      prompt,
    ].join("\n");

    let result;
    try {
      result = await generateTextWithMeta(SYSTEM_PROMPT, userPrompt, { provider: "openai", maxOutputTokens: 32000, timeoutMs: 150_000 });
    } catch (e) {
      await recordAiResult(sessionCode, { failed: true });
      console.error("[vibe-studio] AI 실패:", e);
      return NextResponse.json({ ok: false, error: "AI 응답을 받지 못했어요. 잠시 후 다시 시도해 주세요.", left: claim.left }, { status: 502 });
    }

    const { html, explanation } = extractHtml(result.text);
    await recordAiResult(sessionCode, { ...result, failed: !html });
    if (!html) {
      return NextResponse.json(
        { ok: false, error: "AI가 화면 코드를 만들지 못했어요. 요청을 조금 더 구체적으로 다시 적어 보세요.", left: claim.left },
        { status: 502 }
      );
    }

    const logRef = projectRef.collection("vibeLog").doc();
    const now = Date.now();
    const version: VibeLogDoc = {
      id: logRef.id,
      n: claim.used,
      prompt,
      explanation: explanation || "(설명 없음)",
      html: html.slice(0, MAX_OUT_HTML),
      baseVersionId: baseId,
      provider: result.provider,
      model: result.model,
      inputTokens: result.inputTokens ?? 0,
      outputTokens: result.outputTokens ?? 0,
      createdAt: now,
      review: "",
      reviewedAt: null,
    };
    await logRef.set(version);
    await projectRef.update({
      vibeCurrentId: logRef.id,
      vibeCurrentHtml: version.html,
      vibeCount: FieldValue.increment(1),
    });

    return NextResponse.json({ ok: true, version: { ...version, html: undefined }, left: claim.left });
  } catch (err) {
    console.error("[vibe-studio] error:", err);
    return NextResponse.json({ ok: false, error: "스튜디오 처리 중 오류가 발생했어요." }, { status: 500 });
  }
}
