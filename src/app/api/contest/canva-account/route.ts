import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { isContestLab } from "@/lib/constants";
import type { StudentDoc } from "@/lib/types";

// 대회 참가 학생이 자기 Canva 임시 계정(사용자 이름·임시 비밀번호)을 확인한다.
// 학번과 이름이 교사가 등록한 명단과 모두 맞을 때만 돌려준다(인쇄 카드를 화면으로 옮긴 것).
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const sessionCode = String(body.sessionCode ?? "");
  const studentId = String(body.studentId ?? "");
  if (!isContestLab(sessionCode) || !studentId) {
    return NextResponse.json({ ok: false, error: "잘못된 요청입니다." }, { status: 400 });
  }
  try {
    const db = getAdminDb();
    const st = (await db.doc(`sessions/${sessionCode}/students/${studentId}`).get()).data() as StudentDoc | undefined;
    const no = String(st?.studentNo ?? "").trim();
    if (!st || !/^\d{5}$/.test(no)) return NextResponse.json({ ok: true, found: false });
    const acc = (await db.doc(`sessions/${sessionCode}/canvaAccounts/${no}`).get()).data();
    const norm = (s: string) => s.replace(/\s+/g, "");
    if (!acc || norm(String(acc.name)) !== norm(st.name)) return NextResponse.json({ ok: true, found: false });
    return NextResponse.json({ ok: true, found: true, username: acc.username, password: acc.password });
  } catch (e) {
    console.error("[canva-account] failed:", e);
    return NextResponse.json({ ok: false, error: "계정 정보를 불러오지 못했어요." }, { status: 500 });
  }
}
