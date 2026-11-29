// 대회(Canva AI) 채팅 기록 저장소 — 서버(Admin) 전용.
// Firestore 문서는 1MB 제한이 있어, 긴 채팅 기록은 작품 문서와 분리해 조각(parts)으로 나눠 저장한다.
// 경로: sessions/{lab}/chatLogs/{projectId} (메타) + .../parts/{i} (본문 조각). 클라이언트 규칙상 직접 접근 불가.
import type { Firestore } from "firebase-admin/firestore";
export { CHAT_LOG_MAX_CHARS } from "@/lib/constants";
const PART_CHARS = 250_000; // 조각당 최대 ~750KB(한글 3바이트) — 문서 1MB 제한 안쪽

export async function saveChatLog(db: Firestore, sessionCode: string, projectId: string, studentId: string, text: string) {
  const ref = db.doc(`sessions/${sessionCode}/chatLogs/${projectId}`);
  const old = await ref.collection("parts").get();
  const parts: string[] = [];
  for (let i = 0; i < text.length; i += PART_CHARS) parts.push(text.slice(i, i + PART_CHARS));
  const batch = db.batch();
  old.docs.forEach((d) => batch.delete(d.ref));
  parts.forEach((t, i) => batch.set(ref.collection("parts").doc(String(i).padStart(3, "0")), { i, text: t }));
  batch.set(ref, { projectId, studentId, length: text.length, parts: parts.length, updatedAt: Date.now() });
  await batch.commit();
}

export async function loadChatLog(db: Firestore, sessionCode: string, projectId: string): Promise<string | null> {
  const ref = db.doc(`sessions/${sessionCode}/chatLogs/${projectId}`);
  const meta = await ref.get();
  if (!meta.exists) return null;
  const parts = await ref.collection("parts").orderBy("i", "asc").get();
  return parts.docs.map((d) => String(d.data().text ?? "")).join("");
}
