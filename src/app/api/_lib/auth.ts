import { getAdminDb } from "@/lib/firebase/admin";

export function checkTeacherPin(pin: unknown): boolean {
  const expected = process.env.TEACHER_PIN;
  if (!expected) return false;
  return typeof pin === "string" && pin === expected;
}

// 대회 심사위원 링크 토큰(교사가 대시보드에서 발급). 교사 PIN 없이 '심사' 기능만 쓸 수 있다.
// 저장 위치: sessions/{lab}/judgeAuth/link — 클라이언트 규칙이 없어 서버(Admin)만 읽는다.

export async function checkJudgeToken(sessionCode: string, token: unknown): Promise<boolean> {
  if (typeof token !== "string" || token.length < 16) return false;
  const snap = await getAdminDb().doc(`sessions/${sessionCode}/judgeAuth/link`).get();
  const saved = snap.data()?.token;
  return typeof saved === "string" && saved === token;
}
