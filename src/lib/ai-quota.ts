import { FieldValue } from "firebase-admin/firestore";
import { getAdminDb } from "@/lib/firebase/admin";
import { CONTEST_AI_PER_SESSION, CONTEST_AI_PER_STUDENT } from "@/lib/constants";

// 대회 AI 호출 상한 — 돈이 나가는 자리라 Firestore 트랜잭션으로 센다(서버리스 인스턴스 간 공유).
// 먼저 올리고 나서 부른다: 연타한 두 요청이 같은 값을 읽고 둘 다 통과하는 일을 막는다.
// 실패해도 되돌리지 않는다(되돌리기는 무한 재시도의 입구). 개인 상한 + 세션 총량 두 겹.

export const usageDocPath = (sessionCode: string, studentId: string) => `sessions/${sessionCode}/aiUsage/${studentId}`;
export const totalDocPath = (sessionCode: string) => `sessions/${sessionCode}/meta/aiTotal`;

function envInt(name: string, fallback: number) {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? Math.floor(v) : fallback;
}
export const perStudentLimit = () => envInt("CONTEST_AI_PER_STUDENT", CONTEST_AI_PER_STUDENT);
export const perSessionLimit = () => envInt("CONTEST_AI_PER_SESSION", CONTEST_AI_PER_SESSION);

export interface QuotaClaim {
  allowed: boolean;
  used: number; // 이번 요청을 포함한 개인 사용 횟수
  left: number;
  blockedBy?: "student" | "session";
}

export async function claimAiCall(sessionCode: string, studentId: string): Promise<QuotaClaim> {
  const db = getAdminDb();
  const userRef = db.doc(usageDocPath(sessionCode, studentId));
  const totalRef = db.doc(totalDocPath(sessionCode));
  const perStudent = perStudentLimit();
  const perSession = perSessionLimit();
  return db.runTransaction(async (tx) => {
    const [u, t] = await Promise.all([tx.get(userRef), tx.get(totalRef)]);
    const used = (u.data()?.calls as number | undefined) ?? 0;
    const total = (t.data()?.calls as number | undefined) ?? 0;
    if (used >= perStudent) return { allowed: false, used, left: 0, blockedBy: "student" as const };
    if (total >= perSession) return { allowed: false, used, left: Math.max(0, perStudent - used), blockedBy: "session" as const };
    tx.set(userRef, { calls: used + 1, updatedAt: Date.now() }, { merge: true });
    tx.set(totalRef, { calls: total + 1, updatedAt: Date.now() }, { merge: true });
    return { allowed: true, used: used + 1, left: perStudent - used - 1 };
  });
}

// 호출 결과(공급자·토큰)를 총량 문서에 누적 — 교사 화면이 문서 하나만 읽으면 되게.
export async function recordAiResult(
  sessionCode: string,
  r: { provider?: string; inputTokens?: number; outputTokens?: number; fellBack?: boolean; failed?: boolean }
) {
  const db = getAdminDb();
  const inc: Record<string, FieldValue> = {};
  if (r.failed) inc.failures = FieldValue.increment(1);
  if (r.fellBack) inc.fallbacks = FieldValue.increment(1);
  if (r.provider) inc[`by_${r.provider}`] = FieldValue.increment(1);
  if (r.provider === "openai") {
    if (r.inputTokens) inc.openaiInputTokens = FieldValue.increment(r.inputTokens);
    if (r.outputTokens) inc.openaiOutputTokens = FieldValue.increment(r.outputTokens);
  } else if (r.provider === "gemini") {
    if (r.inputTokens) inc.geminiInputTokens = FieldValue.increment(r.inputTokens);
    if (r.outputTokens) inc.geminiOutputTokens = FieldValue.increment(r.outputTokens);
  }
  if (Object.keys(inc).length) await db.doc(totalDocPath(sessionCode)).set(inc, { merge: true });
}
