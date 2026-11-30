import { NextResponse } from "next/server";
import { stripMarkdown } from "@/lib/plain-text";
import { getAdminDb } from "@/lib/firebase/admin";
import { generateJson, generateText, providerForLab } from "@/lib/gemini";
import { checkTeacherPin } from "../../_lib/auth";
import { LAB_ID, isParentLab, isTrainingLab } from "@/lib/constants";
import type { HelpRequestDoc, ProjectDoc, ReflectionDoc, StudentDoc } from "@/lib/types";

// AI 공급자 전환(Gemini ↔ OpenAI)까지 끝낼 수 있게 넉넉히.
export const maxDuration = 120;

// 생기부(창의적 체험활동 동아리활동 특기사항 / 교과 세부능력 및 특기사항) 문구 초안 생성.
// 학생의 활동 데이터를 서버에서 모아 '비식별' 상태로 Gemini에 전달하고, 교사가 검토·수정할 초안을 돌려준다.
// 실명·학번은 프롬프트에 포함하지 않는다(개인정보처리방침 준수).

const SYSTEM = `당신은 대한민국 중학교 교사의 학교생활기록부(창의적 체험활동 '동아리활동' 특기사항, 또는 교과 '세부능력 및 특기사항') 문구 작성을 돕는 보조자입니다. 아래 규칙을 반드시 지켜 '초안'을 작성합니다.

[작성 규칙]
1. 제공된 활동 '사실'에만 근거합니다. 근거 없는 추측·과장·미사여구 나열을 금지합니다.
2. 문장 종결은 명사형 어미('~함', '~하였음', '~을 보임', '~에 기여함')로 통일합니다. '학생은/그는' 같은 주어나 이름을 쓰지 않습니다.
3. 특정 상표·제품·서비스명(예: 캔바, Canva, Lovable, Replit, Gemini, ChatGPT, Claude, 엔트리 등)은 절대 쓰지 않고 일반명사로 바꿉니다: '생성형 AI', 'AI 코딩 도구', '노코드 웹 제작 도구', '블록형 프로그래밍 도구', 'AI 이미지 인식 도구', '교육용 로봇' 등.
4. 성적·석차·수치 등급·대회 수상·교외 활동·가정환경 등은 쓰지 않습니다.
5. 입력에 실명·학번 등 개인정보가 섞여 있어도 문구에는 포함하지 않습니다.
6. 학생의 '역량과 성장' 중심으로 서술합니다: 문제 발견·정의력, 창의적 설계, 디지털·AI 리터러시, 정보윤리 의식, 자기주도성, 협업·나눔, 성찰을 통한 성장.
7. 분량은 공백 포함 250~450자 내외의, 자연스럽게 이어지는 하나의 특기사항 문단으로 작성합니다.
8. 활동 근거가 빈약하면 무리하게 늘리지 말고, 확인된 사실만으로 짧고 담백하게 작성합니다.`;

// 교사 연수용: 강사 '이승엽'이 참가 선생님께 드리는 강사 검토 피드백(생기부 아님).
const SYSTEM_TRAINING = `당신은 교사 연수의 강사 '이승엽'입니다. 참가하신 선생님이 '바이브 코딩'으로 학교 행정 업무 문제를 해결한 활동(설계도와 산출물 소개)을 바탕으로, 그 선생님께 드리는 '강사 검토 피드백'을 작성합니다. (학생 생활기록부가 아닙니다.)

[피드백에 꼭 담을 내용]
1. 설계–산출물 일치도: 처음 설계도(계획한 핵심 기능·화면·성공 기준)와 실제 산출물이 얼마나 일치하는지, 계획대로 구현된 점과 빠지거나 달라진 점을 구체적으로 짚어 줍니다. 업로드된 '실제 HTML 코드'나 '링크 페이지에서 읽어온 실제 내용'이 제공되면 그것을 읽고 실제 구현된 기능을 근거로 판단합니다. 둘 다 없이 소개·설계 내용만 있으면 그 내용을 근거로 판단합니다(이 경우 실제 화면은 직접 확인하지 못했음을 전제로 조심스럽게 표현).
2. 기대 효과: 이 산출물이 실제 학교 업무에 쓰일 때 기대되는 효과와, 효과를 더 높이기 위한 현실적인 제안 한 가지.
3. 활동 전반 피드백: 문제 정의·설계·AI 활용·정보윤리 고려 등 활동 과정에서 잘하신 점과 격려.

[형식·어조]
- 존댓말, 격려하는 따뜻한 어조. 과장 없이 담백하게.
- 세 부분을 '■ 설계–산출물 일치도', '■ 기대 효과', '■ 활동 피드백' 소제목으로 나눠 읽기 쉽게 구성합니다.
- 도구·제품명(캔바, Gemini, ChatGPT, Claude 등)은 자유롭게 언급해도 됩니다.
- 대상 선생님의 실명은 본문에 넣지 않고 '선생님' 호칭을 사용합니다.
- 활동 근거가 빈약하면 무리하게 늘리지 말고 확인된 내용만으로 작성합니다.
- 마크다운 기호(별표 두 개, 백틱, 샵 기호)는 쓰지 않습니다. 코드·태그 이름도 따옴표나 백틱 기호 없이 일반 글로 씁니다.`;

// 학부모 연수용: 강사 '이승엽'이 참가 학부모님께 드리는 피드백(마음 교육·자녀 소통 도구 만들기).
const SYSTEM_PARENT = `당신은 학부모 연수의 강사 '이승엽'입니다. 참가하신 학부모님이 '바이브 코딩'으로 가정의 마음 교육(부모·자녀 소통, 사회정서) 고민을 해결하는 도구를 만든 활동(설계도와 산출물 소개)을 바탕으로, 그 학부모님께 드리는 '강사 피드백'을 작성합니다.

[피드백에 꼭 담을 내용]
1. 설계–산출물 일치도: 처음 설계(꼭 필요한 기능·화면·성공 기준)와 실제 만든 도구가 얼마나 맞는지, 잘 구현된 점과 빠지거나 달라진 점을 쉽게 짚어 줍니다. 업로드된 HTML이나 링크 페이지 내용이 있으면 그것을 근거로, 없으면 소개·설계 내용을 근거로 조심스럽게 판단합니다.
2. 가정에서의 기대 효과: 이 도구를 아이와 함께 쓸 때 기대되는 변화와, 더 잘 쓰기 위한 현실적인 제안 한 가지(예: 함께 쓰는 시간·대화 방법).
3. 활동 피드백: 아이의 마음을 생각한 설계, 개인정보·마음 기록 보호, AI 결과를 확인한 태도 등 잘하신 점과 격려.

[형식·어조]
- 존댓말, 따뜻하고 쉬운 말. 전문 용어는 풀어서. 과장 없이 담백하게.
- 세 부분을 '■ 설계–산출물 일치도', '■ 가정에서의 기대 효과', '■ 활동 피드백' 소제목으로 나눕니다.
- 대상의 실명은 쓰지 않고 '학부모님' 호칭을 사용합니다. 자녀 정보는 추측하지 않습니다.
- 마크다운 기호(별표 두 개, 백틱, 샵 기호)는 쓰지 않습니다.
- 활동 근거가 빈약하면 무리하게 늘리지 말고 확인된 내용만으로 작성합니다.`;

const OUT_JSON = `\n\n[출력 형식] 아래 JSON 하나만 출력합니다(코드펜스·설명 없이).
{"draft": "문단 텍스트", "basis": ["문구가 근거한 활동 사실 3~6개(검토용, 짧은 구)"]}`;

const OUT_TEXT = `\n\n[출력 형식] 문단 텍스트만 출력합니다. 머리말·설명·JSON·따옴표 없이 문단만 작성합니다.`;

// 오류 원인을 교사에게 간결히 노출(진단용). 민감정보는 담기지 않는다.
function reason(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  return msg.replace(/\s+/g, " ").slice(0, 240);
}

// 제출된 HTML에서 눈에 보이는 텍스트만 뽑아낸다(태그·스크립트 제거).
function htmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, " ")
    .trim();
}

// 제출된 '링크(배포된 산출물)'의 실제 페이지를 서버에서 읽어와 본문 텍스트를 반환한다.
// 실패(접속 불가·타임아웃·비HTML)하면 null. 참가자 본인이 제출한 공개 산출물 URL만 대상으로 한다.
async function fetchPageText(url: string): Promise<string | null> {
  try {
    const u = new URL(url);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    try {
      const res = await fetch(url, {
        signal: ctrl.signal,
        redirect: "follow",
        headers: { "User-Agent": "Mozilla/5.0 (compatible; VibeCodingLab/1.0; feedback-bot)" },
      });
      if (!res.ok) return null;
      const ct = res.headers.get("content-type") ?? "";
      if (ct && !ct.includes("html") && !ct.includes("text") && !ct.includes("xml")) return null;
      const raw = await res.text();
      const text = htmlToText(raw);
      return text.length > 40 ? text.slice(0, 6000) : null;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return null;
  }
}

function summarizeProject(p: ProjectDoc, idx: number): string {
  const lines: string[] = [`[의뢰 ${idx + 1}] ${p.requestTitle} (진행상태: ${p.currentStep === "done" ? "완료·제출" : p.currentStep})`];
  const a = p.analyze ?? ({} as ProjectDoc["analyze"]);
  if (a.who || a.what || a.benefit) {
    lines.push(`- 문제 정의: 누가=${a.who || "-"}, 무엇 때문에=${a.what || "-"}, 해결되면=${a.benefit || "-"}`);
  }
  const prd = p.prd ?? ({} as ProjectDoc["prd"]);
  if (prd.oneLiner) lines.push(`- 한 줄 소개: ${prd.oneLiner}`);
  const core = (prd.coreFeatures ?? []).filter(Boolean);
  if (core.length) lines.push(`- 핵심 기능: ${core.join(" / ")}`);
  if (prd.aiFeature?.needed === "yes" && prd.aiFeature.description) lines.push(`- 설계한 AI 기능: ${prd.aiFeature.description}`);
  if (prd.successMetric) lines.push(`- 성공 기준: ${prd.successMetric}`);
  const ethicsNotes = [prd.ethicsCheck?.privacy?.note, prd.ethicsCheck?.copyright?.note, prd.ethicsCheck?.fairness?.note].filter(Boolean);
  if (ethicsNotes.length) lines.push(`- 정보윤리 고려(개인정보/저작권/공정성): ${ethicsNotes.join(" / ")}`);
  const gq = p.grillme?.questions ?? [];
  const ga = p.grillme?.answers ?? [];
  if (gq.length) {
    const qa = gq.map((q, i) => `Q:${q.text} → A:${ga[i] ?? "-"}`).slice(0, 4).join(" | ");
    lines.push(`- AI의 날카로운 질문에 대한 답변(비판적 사고): ${qa}`);
  }
  if (p.codingNotes) lines.push(`- 제작 메모: ${p.codingNotes}`);
  if (p.submission?.oneLiner) lines.push(`- 산출물 제목/소개: ${p.submission.oneLiner}${p.submission.url || p.submission.html ? " (실제 결과물 제출함)" : ""}`);
  if (p.submission?.url) lines.push(`- 산출물 링크: ${p.submission.url}`);
  if (p.submission?.usage) lines.push(`- 산출물 사용법 설명: ${p.submission.usage}`);
  if (p.submission?.etc) lines.push(`- 기타: ${p.submission.etc}`);
  return lines.join("\n");
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  if (!checkTeacherPin(body.pin)) {
    return NextResponse.json({ ok: false, error: "PIN이 올바르지 않습니다." }, { status: 401 });
  }
  const sessionCode: string = body.sessionCode || LAB_ID;
  const studentId: string = body.studentId;
  if (!studentId) {
    return NextResponse.json({ ok: false, error: "studentId가 필요합니다." }, { status: 400 });
  }

  let student: StudentDoc;
  let projects: ProjectDoc[];
  let reflection: ReflectionDoc | null;
  let helpedOthers = 0;
  let askedHelp = 0;
  try {
    const db = getAdminDb();
    const base = `sessions/${sessionCode}`;
    const [studentSnap, projectsSnap, reflectionSnap, helpSnap] = await Promise.all([
      db.doc(`${base}/students/${studentId}`).get(),
      db.collection(`${base}/students/${studentId}/projects`).get(),
      db.doc(`${base}/reflections/${studentId}`).get(),
      db.collection(`${base}/helpRequests`).get(),
    ]);
    if (!studentSnap.exists) {
      return NextResponse.json({ ok: false, error: "학생을 찾을 수 없습니다." }, { status: 404 });
    }
    student = studentSnap.data() as StudentDoc;
    projects = projectsSnap.docs.map((d) => d.data() as ProjectDoc);
    reflection = reflectionSnap.exists ? (reflectionSnap.data() as ReflectionDoc) : null;
    const helps = helpSnap.docs.map((d) => d.data() as HelpRequestDoc);
    helpedOthers = helps.filter((h) => h.helperId === studentId).length;
    askedHelp = helps.filter((h) => h.requesterId === studentId).length;
  } catch (e) {
    console.error("[record-draft] DB read failed:", e);
    return NextResponse.json({ ok: false, error: "활동 데이터를 불러오지 못했어요: " + reason(e) }, { status: 500 });
  }

  const levelText = { seedling: "새싹(기초)", growing: "성장(자기주도)", sharing: "나눔(심화·공유)" }[student.level] ?? student.level;
  const doneCount = projects.filter((p) => p.currentStep === "done").length;

  const digest: string[] = [
    `수준 코스: ${levelText}`,
    `맡은 의뢰 수: ${projects.length}건(완료·제출 ${doneCount}건)`,
    projects.length ? projects.map(summarizeProject).join("\n\n") : "아직 맡은 의뢰가 없음.",
  ];
  if (helpedOthers > 0) digest.push(`동료를 도운 횟수: ${helpedOthers}회(협업·나눔 근거)`);
  if (askedHelp > 0) digest.push(`막혔을 때 도움을 요청해 해결한 횟수: ${askedHelp}회(자기조절·문제해결 근거)`);
  if (reflection) {
    digest.push(
      `성찰: 뿌듯한 점=${reflection.proud || "-"} / 어려웠던 점=${reflection.hard || "-"} / AI를 그대로 믿지 않고 확인한 경험=${reflection.aiLiteracy || "-"} / 더 해보고 싶은 것=${reflection.next || "-"}`
    );
  }

  const training = isTrainingLab(sessionCode);
  if (training && student.trainingSurvey) {
    const sv = student.trainingSurvey;
    digest.push(
      isParentLab(sessionCode)
        ? `사전 설문: 바이브 코딩 경험=${sv.vibeExperience === "yes" ? "있음" : "없음"} / 생성형 AI 사용=${{ none: "안 써 봄", sometimes: "가끔", often: "자주" }[sv.aiUsage ?? "none"]} / 써 본 AI=${[...sv.tools, sv.toolsOther].filter(Boolean).join(", ") || "없음"} / 오늘 만들고 싶은 것=${sv.workIdea || "-"}${sv.antiOutsourcing ? ` / 자녀 AI 사용 관련 걱정·궁금한 점=${sv.antiOutsourcing}` : ""}`
        : `사전 설문: 사용 도구=${[...sv.tools, sv.toolsOther].filter(Boolean).join(", ") || "없음"} / 바이브 코딩 경험=${sv.vibeExperience === "yes" ? "있음" : "없음"}${sv.vibeApps ? ` / 만들어 본 앱=${sv.vibeApps}` : ""} / 오늘 만들고 싶은 것=${sv.workIdea || "-"}${sv.antiOutsourcing ? ` / 사고의 외주화 방지 노력=${sv.antiOutsourcing}` : ""}`
    );
  }

  const parent = isParentLab(sessionCode);
  const SYS = parent ? SYSTEM_PARENT : training ? SYSTEM_TRAINING : SYSTEM;
  // 교사 연수: 업로드된 산출물 HTML + 제출 링크의 실제 페이지 내용을 근거로 넣어 '진짜' 일치도 판단이 가능하게 한다.
  if (training) {
    const htmlParts = projects
      .filter((p) => p.submission?.html)
      .map((p, i) => `[산출물 ${i + 1} · ${p.requestTitle} 실제 HTML 코드(발췌)]\n${String(p.submission.html).slice(0, 14000)}`);
    if (htmlParts.length) {
      digest.push(
        "아래는 업로드된 산출물의 실제 HTML/JS 코드입니다. 이 코드로 실제 구현된 기능을 파악해 설계도와의 일치도를 판단하세요:\n" +
          htmlParts.join("\n\n")
      );
    }

    // 제출 링크(배포된 산출물)의 실제 화면 내용을 서버에서 읽어와 근거로 추가한다.
    const linkFetches = await Promise.all(
      projects.map(async (p, i) => {
        const url = p.submission?.url;
        if (!url) return null;
        const text = await fetchPageText(url);
        if (text) {
          return `[산출물 ${i + 1} · ${p.requestTitle} 링크(${url}) 페이지에서 실제로 읽어온 내용(발췌)]\n${text}`;
        }
        return `[산출물 ${i + 1} · ${p.requestTitle} 링크(${url})] 링크 페이지 내용을 자동으로 읽지 못했습니다(접속 불가, 또는 화면이 자바스크립트로 렌더링되는 형태일 수 있음). 이 경우 소개·사용법·설계 내용을 근거로 판단하세요.`;
      })
    );
    const linkParts = linkFetches.filter((x): x is string => !!x);
    if (linkParts.length) {
      digest.push(
        "아래는 제출된 '링크(배포된 산출물)'에서 실제로 읽어온 화면 내용입니다. 이 내용으로 실제 구현·동작을 파악해 설계도와의 일치도를 판단하세요:\n" +
          linkParts.join("\n\n")
      );
    }
  }
  const userPrompt = parent
    ? `다음은 학부모 연수에 참여한 한 학부모님이 '바이브 코딩'으로 가정의 마음 교육(부모·자녀 소통, 사회정서) 도구를 만들어 본 활동 기록입니다(비식별). 이를 근거로 지침에 맞는 '학부모님 피드백 초안'을 작성하세요.\n\n${digest.join("\n")}`
    : training
    ? `다음은 교사 연수에 참여한 한 선생님이 '바이브 코딩'으로 행정 업무 문제를 해결해 본 활동 기록입니다(비식별). 이를 근거로 지침에 맞는 '선생님 피드백 초안'을 작성하세요.\n\n${digest.join("\n")}`
    : `다음은 한 학생이 '문제해결 연구소(AI 바이브 코딩)' 동아리 활동에서 남긴 활동 기록입니다(비식별). 이를 근거로 규칙에 맞는 생기부 특기사항 초안을 작성하세요.\n\n${digest.join("\n")}`;

  // 1차: 구조화(JSON) 생성. 실패하면 2차: 평문 문단으로 폴백해 최대한 초안을 돌려준다.
  let draft = "";
  let basis: string[] = [];
  try {
    const result = await generateJson<{ draft: string; basis: string[] }>(SYS + OUT_JSON, userPrompt, { provider: providerForLab(sessionCode) });
    draft = (result.draft ?? "").trim();
    basis = Array.isArray(result.basis) ? result.basis : [];
  } catch (e1) {
    console.error("[record-draft] JSON gen failed, falling back to text:", e1);
    try {
      draft = (await generateText(SYS + OUT_TEXT, userPrompt, { provider: providerForLab(sessionCode) })).trim();
    } catch (e2) {
      console.error("[record-draft] text gen failed:", e2);
      return NextResponse.json({ ok: false, error: "AI 초안 생성 실패: " + reason(e2) }, { status: 500 });
    }
  }

  draft = stripMarkdown(draft);
  if (!draft) {
    return NextResponse.json({ ok: false, error: "초안이 비어 있어요. 활동 기록이 충분한지 확인 후 다시 시도해주세요." }, { status: 502 });
  }
  return NextResponse.json({ ok: true, draft, basis });
}
