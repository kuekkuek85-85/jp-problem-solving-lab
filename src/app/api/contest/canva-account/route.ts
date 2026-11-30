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
    // 못 찾은 이유(reason)를 함께 돌려줘 감독 교사가 바로 조치할 수 있게 한다(비밀번호는 맞을 때만).
    if (!st || !/^\d{5}$/.test(no)) return NextResponse.json({ ok: true, found: false, reason: "no_student" });
    const acc = (await db.doc(`sessions/${sessionCode}/canvaAccounts/${no}`).get()).data();
    // 이름 비교: 띄어쓰기 무시 + 한글 자모 조합 형태(NFC) 통일(일부 기기는 자모가 분리된 형태로 입력됨)
    const norm = (s: string) => s.normalize("NFC").replace(/\s+/g, "");
    if (!acc) return NextResponse.json({ ok: true, found: false, reason: "no_account", no });
    if (norm(String(acc.name)) !== norm(st.name)) return NextResponse.json({ ok: true, found: false, reason: "name_mismatch", no });
    return NextResponse.json({ ok: true, found: true, username: acc.username, password: acc.password });
  } catch (e) {
    console.error("[canva-account] failed:", e);
    return NextResponse.json({ ok: false, error: "계정 정보를 불러오지 못했어요." }, { status: 500 });
  }
}
