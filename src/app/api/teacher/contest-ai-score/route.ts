import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { checkJudgeToken, checkTeacherPin } from "../../_lib/auth";
import { CONTEST_JUDGE_AI_LENS, CONTEST_RUBRIC, isContestLab } from "@/lib/constants";
import { generateJson } from "@/lib/gemini";
import { stripMarkdown } from "@/lib/plain-text";
import { loadChatLog } from "@/lib/chat-log-store";
import type { ProjectDoc, VibeLogDoc } from "@/lib/types";

// 대회 심사 'AI 1차 채점' — 심사 기준별 상/중/하 제안과 근거. 최종 점수는 심사위원(사람)이 정한다.
// 학생 실명·학번은 AI로 보내지 않는다. 결과는 sessions/{s}/aiScores/{projectId}에 저장해 심사위원이 함께 본다.
export const maxDuration = 120;

const SYSTEM = `너는 중학교 '인공지능 프로그래밍 대회(주제: 배리어 프리)'의 심사 보조자야. 심사위원이 참고할 '1차 채점 제안'을 만든다. 최종 판단은 사람이 한다.

[심사 기준]
${CONTEST_RUBRIC.map((r) => `- ${r.id} (${r.label}, 상 ${r.scores.high}/중 ${r.scores.mid}/하 ${r.scores.low}): ${r.desc}`).join("\n")}

[원칙]
- 제공된 기록(문제 정의·설계도·AI 검토 답변·스튜디오 프롬프트와 학생 검토 메모 또는 Canva AI 채팅 기록·최종 HTML·출처·개선 요약)에만 근거한다. 추측·과장 금지.
- 구현 기술의 난이도(API·DB 등)는 평가하지 않는다. 문제 해결 과정과 AI 결과에 대한 비판적 검토를 중심으로 본다.
- aiCollab(AI 협업 과정)은 프롬프트가 단계적인지, 학생이 결과를 확인하고 자기 판단으로 고쳤는지(검토 메모)를 본다. AI에게 한 번에 통째로 맡기고 검토가 없으면 낮게.
- userCentered는 최종 HTML에서 실제 접근성 배려(글자 크기·대비·대체 텍스트·키보드·음성 등)와 핵심 기능 작동 가능성을 본다.
- ethics는 출처 기록의 충실성·정확성과 과정 기록의 성실성을 본다.
- 근거는 각 1~2문장, 쉬운 말, 마크다운 기호 금지.

[출력 JSON]
{"levels":{"problem":"high|mid|low","design":"...","aiCollab":"...","userCentered":"...","ethics":"..."},"reasons":{"problem":"근거",...},"summary":"전체 한 줄 평"}`;

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { sessionCode, studentId, projectId } = body as Record<string, string>;
  if (!isContestLab(sessionCode) || !studentId || !projectId) {
    return NextResponse.json({ ok: false, error: "잘못된 요청입니다." }, { status: 400 });
  }
  if (!checkTeacherPin(body.pin) && !(await checkJudgeToken(sessionCode, body.pin))) {
    return NextResponse.json({ ok: false, error: "PIN 또는 심사위원 링크가 올바르지 않습니다." }, { status: 401 });
  }

  try {
    const db = getAdminDb();
    const projectRef = db.doc(`sessions/${sessionCode}/students/${studentId}/projects/${projectId}`);
    const [pSnap, logSnap] = await Promise.all([projectRef.get(), projectRef.collection("vibeLog").orderBy("n", "asc").limit(40).get()]);
    const p = pSnap.data() as ProjectDoc | undefined;
    if (!p) return NextResponse.json({ ok: false, error: "작품을 찾을 수 없어요." }, { status: 404 });
    const logs = logSnap.docs.map((d) => d.data() as VibeLogDoc);
    // 채팅 기록은 분리 저장소에서(없으면 예전 방식 필드). 너무 길면 앞부분·뒷부분을 함께 본다.
    const chat = (await loadChatLog(db, sessionCode, projectId)) ?? p.submission?.chatLog ?? null;
    const chatExcerpt = chat && chat.length > 40000 ? `${chat.slice(0, 28000)}\n…(중략 ${chat.length - 40000}자)…\n${chat.slice(-12000)}` : chat;

    const a = p.analyze;
    const prd = p.prd;
    const lines = [
      `[문제 정의] 누가=${a.who} / 언제=${a.when} / 무엇 때문에=${a.what} / 좋아지는 점=${a.benefit}`,
      `[설계도] 한 줄 소개=${prd.oneLiner} / 사용자=${prd.usersNote} / 핵심 기능=${prd.coreFeatures.filter(Boolean).join(", ")} / 화면=${prd.screen} / 저장=${prd.dataToStore} / 성공 기준=${prd.successMetric}`,
      `[수용 기준] ${(prd.acceptanceCriteria ?? "").replace(/\n/g, " / ") || "-"}`,
      `[윤리 체크] 개인정보=${prd.ethicsCheck?.privacy?.note || "-"} / 저작권=${prd.ethicsCheck?.copyright?.note || "-"} / 공정성=${prd.ethicsCheck?.fairness?.note || "-"}`,
      `[AI 검토 Q&A] ${(p.grillme?.questions ?? []).map((q, i) => `Q:${q.text} A:${p.grillme.answers[i] ?? "-"}`).join(" | ") || "-"}`,
      ...(chatExcerpt
        ? [`[Canva AI 채팅 기록(학생 요청과 AI 답${chat && chat.length > 40000 ? ", 발췌" : ""})]\n${chatExcerpt}`]
        : [`[스튜디오 요청 ${logs.length}회]`]),
      ...logs.map((l) => `- ${l.n}. 요청: ${l.prompt.slice(0, 400)}\n  학생 검토 메모: ${l.review?.trim() ? l.review.slice(0, 400) : "(없음)"}`),
      `[출처] ${p.submission?.sources || "-"}`,
      `[검토·개선 요약] ${p.submission?.reviewNote || "-"}`,
      `[오늘 대회 후기] ${p.submission?.contestReview || "-"}`,
      `[최종 HTML(발췌)]\n${String(p.submission?.html ?? p.vibeCurrentHtml ?? "").slice(0, 14000) || "(없음)"}`,
    ];

    // 심사위원별 관점이 있으면 그 관점으로 따로 채점해 따로 저장한다.
    const judge = typeof body.judge === "string" ? body.judge : "";
    const lens = CONTEST_JUDGE_AI_LENS[judge];
    const result = await generateJson<{ levels?: Record<string, string>; reasons?: Record<string, string>; summary?: string }>(
      lens ? `${SYSTEM}\n\n${lens.prompt}` : SYSTEM,
      `다음은 한 참가 학생의 대회 기록이다(비식별). 기준별 1차 채점 제안을 JSON으로 만들어라.\n\n${lines.join("\n")}`,
      { provider: "openai", maxOutputTokens: 6000 }
    );
    const levels: Record<string, "high" | "mid" | "low"> = {};
    const reasons: Record<string, string> = {};
    for (const r of CONTEST_RUBRIC) {
      const lv = result.levels?.[r.id];
      levels[r.id] = lv === "high" || lv === "mid" || lv === "low" ? lv : "mid";
      reasons[r.id] = stripMarkdown(String(result.reasons?.[r.id] ?? "")).slice(0, 400);
    }
    const doc = { projectId, studentId, judge: lens ? judge : null, levels, reasons, summary: stripMarkdown(String(result.summary ?? "")).slice(0, 400), createdAt: Date.now() };
    await db.doc(`sessions/${sessionCode}/aiScores/${lens ? `${projectId}__${judge}` : projectId}`).set(doc);
    return NextResponse.json({ ok: true, ...doc });
  } catch (e) {
    console.error("[contest-ai-score] failed:", e);
    return NextResponse.json({ ok: false, error: "AI 1차 채점에 실패했어요. 다시 시도해 주세요." }, { status: 500 });
  }
}
