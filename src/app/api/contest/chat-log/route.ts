import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { isContestLab } from "@/lib/constants";
import { CHAT_LOG_MAX_CHARS, loadChatLog, saveChatLog } from "@/lib/chat-log-store";

// 대회 참가 학생의 Canva AI 채팅 기록 저장·불러오기(본인 작품만).
export const maxDuration = 60;

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const sessionCode = String(body.sessionCode ?? "");
  const studentId = String(body.studentId ?? "");
  const projectId = String(body.projectId ?? "");
  if (!isContestLab(sessionCode) || !studentId || !projectId) {
    return NextResponse.json({ ok: false, error: "잘못된 요청입니다." }, { status: 400 });
  }
  try {
    const db = getAdminDb();
    const project = await db.doc(`sessions/${sessionCode}/students/${studentId}/projects/${projectId}`).get();
    if (!project.exists) return NextResponse.json({ ok: false, error: "작품을 찾을 수 없어요." }, { status: 404 });

    if (body.action === "load") {
      return NextResponse.json({ ok: true, chatLog: await loadChatLog(db, sessionCode, projectId) });
    }
    const text = String(body.chatLog ?? "");
    if (!text.trim()) return NextResponse.json({ ok: false, error: "채팅 기록이 비어 있어요." }, { status: 400 });
    if (text.length > CHAT_LOG_MAX_CHARS) {
      return NextResponse.json({ ok: false, error: `채팅 기록이 너무 길어요(최대 ${CHAT_LOG_MAX_CHARS.toLocaleString()}자).` }, { status: 400 });
    }
    await saveChatLog(db, sessionCode, projectId, studentId, text);
    return NextResponse.json({ ok: true, length: text.length });
  } catch (e) {
    console.error("[chat-log] failed:", e);
    return NextResponse.json({ ok: false, error: "채팅 기록을 저장하지 못했어요. 다시 시도해 주세요." }, { status: 500 });
  }
}
