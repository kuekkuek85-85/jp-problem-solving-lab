import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { checkJudgeToken, checkTeacherPin } from "../../_lib/auth";
import { randomBytes } from "crypto";
import { CONTEST_JUDGES, CONTEST_RUBRIC, isContestLab } from "@/lib/constants";
import { pingProvider } from "@/lib/gemini";
import { loadChatLog } from "@/lib/chat-log-store";

// 대회 운영 액션(교사 PIN 필요): AI 긴급 중지/재개, AI 연결 테스트.
export const maxDuration = 60;

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const sessionCode: string = body.sessionCode;
  if (!isContestLab(sessionCode)) {
    return NextResponse.json({ ok: false, error: "대회 세션이 아닙니다." }, { status: 400 });
  }
  // 교사 PIN = 모든 동작. 심사위원 링크 토큰 = 심사 관련 동작(점수 보기·저장, 작품 상세, 링크 확인)만.
  const isTeacher = checkTeacherPin(body.pin);
  const JUDGE_ACTIONS = new Set(["scores", "saveScore", "entry", "judgeCheck"]);
  if (!isTeacher && !(JUDGE_ACTIONS.has(body.action) && (await checkJudgeToken(sessionCode, body.pin)))) {
    return NextResponse.json({ ok: false, error: "PIN 또는 심사위원 링크가 올바르지 않습니다." }, { status: 401 });
  }
  const db = getAdminDb();

  if (body.action === "judgeCheck") return NextResponse.json({ ok: true });
  // 심사위원 링크 발급·확인·폐기(교사 전용)
  if (body.action === "judgeLink") {
    const ref = db.doc(`sessions/${sessionCode}/judgeAuth/link`);
    const cur = (await ref.get()).data()?.token as string | undefined;
    if (cur && !body.renew) return NextResponse.json({ ok: true, token: cur });
    const token = randomBytes(18).toString("base64url");
    await ref.set({ token, createdAt: Date.now() });
    return NextResponse.json({ ok: true, token });
  }
  if (body.action === "judgeLinkRevoke") {
    await db.doc(`sessions/${sessionCode}/judgeAuth/link`).delete();
    return NextResponse.json({ ok: true });
  }

  if (body.action === "aiToggle") {
    await db.doc(`sessions/${sessionCode}`).set({ aiEnabled: !!body.enabled }, { merge: true });
    return NextResponse.json({ ok: true, aiEnabled: !!body.enabled });
  }
  // Canva 임시 계정 등록·현황(학번 → 사용자 이름·임시 비밀번호). 저장소가 아닌 DB에만 두며, 클라이언트 규칙상 직접 읽을 수 없다.
  if (body.action === "canvaAccounts") {
    const list = Array.isArray(body.accounts) ? body.accounts : [];
    const clean = list
      .map((x: Record<string, unknown>) => ({ no: String(x.no ?? "").trim(), name: String(x.name ?? "").trim(), username: String(x.username ?? "").trim(), password: String(x.password ?? "").trim() }))
      .filter((x: { no: string; name: string; username: string; password: string }) => /^\d{5}$/.test(x.no) && x.name && x.username && x.password);
    if (!clean.length) return NextResponse.json({ ok: false, error: "등록할 계정을 찾지 못했어요. (학번 이름 사용자이름 임시비밀번호)" }, { status: 400 });
    const batch = db.batch();
    for (const x of clean) batch.set(db.doc(`sessions/${sessionCode}/canvaAccounts/${x.no}`), { ...x, updatedAt: Date.now() });
    await batch.commit();
    const count = (await db.collection(`sessions/${sessionCode}/canvaAccounts`).count().get()).data().count;
    return NextResponse.json({ ok: true, saved: clean.length, count });
  }
  // 대회 참가 신청 명단(학번·이름) — 결과 집계에서 불참자 0점·수상 인원(20%) 기준으로 쓴다.
  if (body.action === "saveRoster") {
    const list = Array.isArray(body.entries) ? body.entries : [];
    const entries = list
      .map((x: Record<string, unknown>) => ({ no: String(x.no ?? "").trim(), name: String(x.name ?? "").trim() }))
      .filter((x: { no: string; name: string }) => /^\d{5}$/.test(x.no) && x.name);
    await db.doc(`sessions/${sessionCode}/contestRoster/list`).set({ entries, updatedAt: Date.now() });
    return NextResponse.json({ ok: true, count: entries.length });
  }
  if (body.action === "canvaAccountCount") {
    const count = (await db.collection(`sessions/${sessionCode}/canvaAccounts`).count().get()).data().count;
    return NextResponse.json({ ok: true, count });
  }
  if (body.action === "aiCheck") {
    const [openai, gemini] = await Promise.all([pingProvider("openai"), pingProvider("gemini")]);
    return NextResponse.json({ ok: true, openai, gemini });
  }
  // 심사 점수·AI 1차 채점 목록(점수는 PIN 있는 서버에서만 읽고 쓴다 — 참가자 위·변조 방지)
  if (body.action === "scores") {
    const [scores, ai, roster] = await Promise.all([
      db.collection(`sessions/${sessionCode}/scores`).get(),
      db.collection(`sessions/${sessionCode}/aiScores`).get(),
      db.doc(`sessions/${sessionCode}/contestRoster/list`).get(),
    ]);
    const aiScores: Record<string, unknown> = {};
    ai.docs.forEach((d) => (aiScores[d.id] = d.data()));
    return NextResponse.json({ ok: true, scores: scores.docs.map((d) => d.data()), aiScores, roster: roster.data()?.entries ?? [] });
  }
  if (body.action === "saveScore") {
    const { projectId, studentId, judge, levels, comment } = body;
    if (!projectId || !studentId || !CONTEST_JUDGES.some((j) => j.id === judge) || typeof levels !== "object" || !levels) {
      return NextResponse.json({ ok: false, error: "점수 정보가 올바르지 않습니다." }, { status: 400 });
    }
    let total = 0;
    const clean: Record<string, string> = {};
    for (const r of CONTEST_RUBRIC) {
      const lv = (levels as Record<string, string>)[r.id];
      if (lv !== "high" && lv !== "mid" && lv !== "low") {
        return NextResponse.json({ ok: false, error: `'${r.label}' 점수를 골라 주세요.` }, { status: 400 });
      }
      clean[r.id] = lv;
      total += r.scores[lv];
    }
    const doc = { projectId, studentId, judge, levels: clean, total, comment: String(comment ?? "").slice(0, 1000), updatedAt: Date.now() };
    await db.doc(`sessions/${sessionCode}/scores/${projectId}__${judge}`).set(doc);
    return NextResponse.json({ ok: true, score: doc });
  }
  // 작품 상세(설계·과정 기록 전체)
  if (body.action === "entry") {
    const { projectId, studentId } = body;
    if (!projectId || !studentId) return NextResponse.json({ ok: false, error: "작품 정보가 필요합니다." }, { status: 400 });
    const ref = db.doc(`sessions/${sessionCode}/students/${studentId}/projects/${projectId}`);
    const [p, logs, chatLog] = await Promise.all([ref.get(), ref.collection("vibeLog").orderBy("n", "asc").get(), loadChatLog(db, sessionCode, projectId)]);
    if (!p.exists) return NextResponse.json({ ok: false, error: "작품을 찾을 수 없어요." }, { status: 404 });
    const legacy = (p.data()?.submission?.chatLog as string | undefined) ?? null;
    return NextResponse.json({ ok: true, project: p.data(), logs: logs.docs.map((d) => ({ ...d.data(), id: d.id })), chatLog: chatLog ?? legacy });
  }
  return NextResponse.json({ ok: false, error: "알 수 없는 동작입니다." }, { status: 400 });
}
