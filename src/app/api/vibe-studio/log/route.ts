import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { isContestLab } from "@/lib/constants";
import type { VibeLogDoc } from "@/lib/types";

// 스튜디오 기록 읽기/검토 메모 저장 — 서버(Admin) 경유(vibeLog는 클라이언트 규칙에서 막혀 있다).
// action: "list"(내 기록 전체) | "review"(검토 메모 저장)
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { sessionCode, studentId, projectId, action } = body as Record<string, string>;
  if (!isContestLab(sessionCode) || !studentId || !projectId) {
    return NextResponse.json({ ok: false, error: "잘못된 요청입니다." }, { status: 400 });
  }
  const db = getAdminDb();
  const projectRef = db.doc(`sessions/${sessionCode}/students/${studentId}/projects/${projectId}`);
  try {
    if (action === "review") {
      const versionId = String(body.versionId ?? "");
      const review = String(body.review ?? "").slice(0, 2000);
      if (!versionId) return NextResponse.json({ ok: false, error: "versionId 필요" }, { status: 400 });
      const ref = projectRef.collection("vibeLog").doc(versionId);
      if (!(await ref.get()).exists) return NextResponse.json({ ok: false, error: "버전을 찾을 수 없어요." }, { status: 404 });
      await ref.update({ review, reviewedAt: Date.now() });
      return NextResponse.json({ ok: true });
    }
    const snap = await projectRef.collection("vibeLog").orderBy("n", "asc").get();
    const logs = snap.docs.map((d) => ({ ...(d.data() as VibeLogDoc), id: d.id }));
    return NextResponse.json({ ok: true, logs });
  } catch (e) {
    console.error("[vibe-studio/log] failed:", e);
    return NextResponse.json({ ok: false, error: "기록을 불러오지 못했어요." }, { status: 500 });
  }
}
