import { NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { generateText, providerForLab } from "@/lib/gemini";

// AI 공급자 전환(Gemini ↔ OpenAI)까지 끝낼 수 있게 넉넉히.
export const maxDuration = 120;

const SYSTEM_PROMPT = `너는 중학생·선생님의 발표 슬라이드를 만들어주는 디자이너야.
설계도와 완성 소개를 바탕으로 4장짜리 발표 슬라이드를 HTML로 만들어.
1장: 제목 슬라이드 — 산출물 제목을 가장 크게, 그 아래 한 줄 소개, 맨 아래 '발표자: __PRESENTER__'를 표시(__PRESENTER__ 글자는 바꾸지 말고 그대로 써). 표지답게 가운데 정렬로 시원하게.
2장: 문제, 3장: 해결 방법, 4장: 시연 링크 안내. 각 장에는 실제 내용을 채워(빈 항목 금지).

크기 규칙(매우 중요):
- 각 <section>은 화면 컨테이너에 꽉 맞아야 해. width, height에 px 같은 고정 픽셀 값을 절대 쓰지 마.
- 각 <section>의 style에는 width:100%; box-sizing:border-box; 를 반드시 포함해.
- 폰트 크기는 rem 또는 % 등 상대 단위만 사용하고, 제목 슬라이드의 제목도 2.4rem 이하로. 내용이 화면 밖으로 넘치지 않게 해.
- 인라인 style만 사용(밝고 경쾌한 색감).

<html>, <head>, <body> 태그 없이 <section class="slide">...</section> 4개만 출력해. 다른 설명은 절대 추가하지 마.`;

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { sessionCode, studentId, projectId } = body;
  if (!sessionCode || !studentId || !projectId) {
    return NextResponse.json({ ok: false, error: "잘못된 요청입니다." }, { status: 400 });
  }

  const db = getAdminDb();
  const projectRef = db.doc(`sessions/${sessionCode}/students/${studentId}/projects/${projectId}`);
  const projectSnap = await projectRef.get();
  const project = projectSnap.data();
  if (!project) {
    return NextResponse.json({ ok: false, error: "프로젝트를 찾을 수 없습니다." }, { status: 404 });
  }

  try {
    const prd = project.prd ?? {};
    const submission = project.submission ?? {};
    // 제목 슬라이드에 넣을 발표자 성함을 학생 문서에서 가져온다.
    const studentSnap = await db.doc(`sessions/${sessionCode}/students/${studentId}`).get();
    const presenterName = (studentSnap.data()?.name as string | undefined)?.trim() || "발표자";
    const slideTitle = (submission.oneLiner as string)?.trim() || project.requestTitle;
    const userPrompt = `산출물 제목(표지용): ${slideTitle}
의뢰 제목: ${project.requestTitle}
문제 상황: ${prd.problem ?? ""}
한 줄 소개: ${prd.oneLiner ?? ""}
완성 소개: ${submission.oneLiner ?? ""}
시연 링크: ${submission.url ?? ""}`;

    // 실명은 AI에 보내지 않고, 응답의 자리표시자에 서버에서 채운다(개인정보 보호).
    const raw = await generateText(SYSTEM_PROMPT, userPrompt, { provider: providerForLab(sessionCode) });
    const safeName = presenterName.replace(/[<>&"]/g, "");
    const slidesHtml = raw.includes("__PRESENTER__")
      ? raw.split("__PRESENTER__").join(safeName)
      : raw;
    await projectRef.update({ "submission.slidesHtml": slidesHtml });

    return NextResponse.json({ ok: true, slidesHtml });
  } catch (err) {
    console.error("slides-gen error", err);
    return NextResponse.json({ ok: false, error: "발표 슬라이드 생성에 실패했어요." }, { status: 502 });
  }
}
