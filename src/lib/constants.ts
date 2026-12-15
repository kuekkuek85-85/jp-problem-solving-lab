import type { Level } from "./types";

export const LAB_NAME = "장평 문제해결연구소";
export const CLUB_NAME = "하트아이로봇 동아리";

// 학생용은 sessions/main, 교사 연수는 기수별로 sessions/{training, training2, ...} 로
// 데이터를 완전히 분리한다. (같은 연수를 여러 기수로 진행해도 서로 섞이지 않음)
export const LAB_ID = "main"; // 학생용(기본)
export const TRAINING_LAB_ID = "training"; // 교사 연수 1기(10/21) — 하위호환 유지

// 교사 연수 기수(코호트). id가 Firestore sessions/{id} 서브트리이며, date는 화면 표기용.
// track: 'simple' = 프롬프트 붙여넣기형(Canva AI·Gemini·ChatGPT·Claude),
//        'dev' = 개발 파이프라인형(Codex·Claude Code + GitHub·Firestore·Vercel),
//        'lovable' = Lovable로 구현(Lovable Cloud·Supabase·Lovable AI + GitHub 백업)
//        'chatgpt' = ChatGPT의 사이트(웹앱) 만들기 기능으로 구현(DB·퍼블리시 포함)
export type TrainingTrack = "simple" | "dev" | "lovable" | "chatgpt";
// audience: 'teacher'(기본) = 교사 연수, 'parent' = 학부모 연수(설문·성찰·피드백 문구가 학부모용)
export interface TrainingCohort { id: string; no: number; label: string; date: string; track: TrainingTrack; audience?: "teacher" | "parent"; short?: string }
export const TRAINING_COHORTS: TrainingCohort[] = [
  { id: "training", no: 1, label: "교사 연수 1기", date: "10/21", track: "simple" },
  { id: "training2", no: 2, label: "교사 연수 2기", date: "10/28", track: "dev" },
  { id: "training3", no: 3, label: "교사 연수 3기", date: "성수중 11/5", track: "simple" },
  { id: "training4", no: 4, label: "교사 연수 4기", date: "11/11", track: "lovable" },
  { id: "training5", no: 5, label: "교사 연수 5기", date: "11/23 서울시교육청", track: "simple" },
  { id: "parent1", no: 6, label: "학부모 연수 · 중원중", date: "11/30 19시", track: "chatgpt", audience: "parent", short: "학부모(중원중)" },
];

// 이름(성함)만으로 입장하는 연수 참가자가 기본 배정되는 '현재 진행' 연수.
// 새 기수를 시작하면 이 값만 해당 id로 바꾸면 된다.
export const ACTIVE_TRAINING_LAB_ID = "parent1"; // 중원중 학부모 연수(11/30 19:00~21:00, ChatGPT 사이트)

const TRAINING_LAB_IDS = new Set(TRAINING_COHORTS.map((c) => c.id));
export const isTrainingLab = (sessionCode: string) => TRAINING_LAB_IDS.has(sessionCode);

// ── 교내 대회(2026 인공지능 프로그래밍 대회, 11/30) ─────────────────────
// 학생용(main)·교사 연수와 완전히 분리된 sessions/{CONTEST_LAB_ID}. 학번(1~3학년)+이름으로 입장.
// 구현 AI: CONTEST_USE_VIBE_STUDIO에 따라 외부 Canva AI(현재) 또는 플랫폼 안 '바이브 코딩 스튜디오'(OpenAI → 실패 시 Gemini).
// 설계 단계 AI(분석·검토 등)는 계속 플랫폼에서 OpenAI 우선으로 쓴다.
export const CONTEST_LAB_ID = "contest2026";
export const CONTEST_LABEL = "2026 인공지능 프로그래밍 대회 (11/30)";
// 대회 구현 도구. false = 외부 Canva AI(학급 초대로 Pro)로 구현하고 채팅 기록·게시 링크·HTML 코드를 제출.
// true = 연구소 안의 바이브 코딩 스튜디오(VibeStudio — 응답 속도 개선 후 다시 쓸 예정, 코드는 보존).
export const CONTEST_USE_VIBE_STUDIO = false;
// Canva 학급 임시 계정 로그인 주소. 계정(학번별 사용자 이름·임시 비밀번호)은 교사가 대시보드에서 등록 → DB에만 저장.
export const CONTEST_CANVA_LOGIN_URL = "https://canva.com/abc";
// Canva AI 채팅 기록 최대 글자 수(작품 문서와 분리해 조각 저장 — 약 100만 자).
export const CHAT_LOG_MAX_CHARS = 1_000_000;
export const contestUsesStudio = (sessionCode: string) => isContestLab(sessionCode) && CONTEST_USE_VIBE_STUDIO;
// 같은 날(11/30) 대회(15~17시)와 학부모 연수(19~21시)가 이어지므로 기본 화면을 시각으로 나눈다.
// - 이 시각 전: 로그인 기본 탭 '🏆 대회 참가', 교사 대시보드 기본 모드 '🏆 대회'
// - 그 이후 ~ 연수 당일 끝: 로그인 기본 탭 '이름으로 입장(연수)', 교사 대시보드 '교사 연수용(학부모 세션)'
export const CONTEST_DEFAULT_UNTIL = Date.parse("2026-11-30T18:00:00+09:00");
export const PARENT_DEFAULT_UNTIL = Date.parse("2026-12-01T00:00:00+09:00");
export function contestIsDefaultNow(now = Date.now()): boolean {
  return now < CONTEST_DEFAULT_UNTIL;
}
export function parentIsDefaultNow(now = Date.now()): boolean {
  return now >= CONTEST_DEFAULT_UNTIL && now < PARENT_DEFAULT_UNTIL;
}
export const isContestLab = (sessionCode: string) => sessionCode === CONTEST_LAB_ID;
// 대회 1인당 스튜디오 요청 상한·세션 총량(비용 보호). 환경변수로 덮어쓸 수 있다(서버).
export const CONTEST_AI_PER_STUDENT = 40;
export const CONTEST_AI_PER_SESSION = 4000;

// 화면 표기용 연구소 이름(학생용이면 빈 값)
export function labLabel(sessionCode: string): string {
  if (isContestLab(sessionCode)) return CONTEST_LABEL;
  if (isTrainingLab(sessionCode)) return trainingLabel(sessionCode);
  return "";
}

// 대회 심사 기준(실시계획 3-나). 상/중/하 점수.
export interface RubricItem {
  id: string;
  label: string;
  desc: string;
  scores: { high: number; mid: number; low: number };
}
export const CONTEST_RUBRIC: RubricItem[] = [
  { id: "problem", label: "문제 정의", desc: "주제와 관련된 사용자와 불편함을 구체적으로 분석하여 해결할 문제를 명확히 정의하였는가", scores: { high: 20, mid: 18, low: 16 } },
  { id: "design", label: "기획 및 설계", desc: "해결 아이디어가 창의적이며, 기능과 화면 구성을 구체적으로 설계하였는가", scores: { high: 20, mid: 18, low: 16 } },
  { id: "aiCollab", label: "AI 협업 과정", desc: "단계적으로 프롬프트를 작성하고, AI 결과물을 검토·수정하며 자신의 판단을 반영하였는가", scores: { high: 30, mid: 25, low: 20 } },
  { id: "userCentered", label: "사용자 중심 구현", desc: "다양한 사용자가 쉽고 편리하게 이용할 수 있도록 구현하였으며 핵심 기능이 작동하는가", scores: { high: 20, mid: 18, low: 16 } },
  { id: "ethics", label: "디지털·AI 윤리", desc: "참고 자료 및 출처, 과정 기록들을 충실하고 정확하게 작성하였는가", scores: { high: 10, mid: 6, low: 2 } },
];
// 심사위원별 AI 1차 채점 관점. 여기에 있는 심사위원은 자기 관점으로 따로 AI 제안을 받는다(aiScores/{projectId}__{judge}).
export const CONTEST_JUDGE_AI_LENS: Record<string, { label: string; prompt: string }> = {
  lsy: {
    label: "논리성·실현가능성·HCI·AI 주도성(엄격)·출처 관대",
    prompt: `[이 심사위원(기술 심사)의 관점 — 아래를 우선 적용한다. 전체적으로 타이트하게 채점하고, 특히 aiCollab은 가장 엄격하게 채점한다]
- 채점 분포 원칙: problem·design·userCentered·aiCollab은 기본값을 mid로 두고, 근거가 분명히 뛰어날 때만 high로 올린다. 대회 전체에서 이 네 항목의 high는 각각 상위 20~30% 정도만 받는다고 생각한다(aiCollab high는 상위 15% 이내). '무난하다/요건을 갖췄다'는 high가 아니라 mid다. 확신이 없으면 낮은 쪽을 고른다.
- problem(문제 정의): 논리성. 대상·상황·불편의 원인·해결이 서로 논리적으로 맞물리는지, 비약이나 모순이 없는지 본다. 주장만 있고 근거가 없으면 mid 이하.
- design(기획 및 설계): 실현 가능성. 중학생이 웹앱(HTML) 하나로 실제 구현·운영할 수 있는 범위인지, 핵심 기능과 데이터 흐름이 구체적이고 현실적인지 본다. 실제로 만들 수 없는 기술(특수 하드웨어, 실시간 인식 등)에 기대면서 시뮬레이션 같은 현실적 대안 설명이 없으면 낮게 준다.
- userCentered(사용자 중심 구현): HCI가 최종 HTML 코드에 실제로 구현됐는지 본다. 대상 사용자에 맞춘 글자 크기·색 대비·명확한 레이블, 조작에 대한 피드백, 일관성, 오류 방지와 되돌리기, 키보드·음성 등 접근성. 설명에만 있고 코드에 없으면 인정하지 않는다.
- aiCollab(AI 협업 과정, 가장 엄격): 채팅 기록에서 학생이 주도했는지 본다. high는 드물게 준다 — 학생이 스스로 목표와 기준을 정해 요청하고, AI 결과를 확인해 무엇이 왜 문제인지 지적하고, AI 제안을 거절하거나 바꾼 흔적이 여러 번 있을 때만. AI가 제안한 방향을 그대로 따라가거나, '좋아/계속/알아서 다 만들어줘'처럼 맡기기만 했거나, 오류 문구만 붙여넣고 고쳐 달라는 요청을 반복했다면 low. 요청이 적거나 막연하면 mid 이하. 채팅 기록이 길다는 이유만으로 높게 주지 않는다.
- ethics(디지털·AI 윤리): 후하게 준다. 출처를 적지 않았어도 감점하지 않는다(참고 자료가 없을 수 있다). 개인정보 노출, 타인 저작물 무단 사용, 차별적 표현 같은 명백한 문제가 없으면 high, 문제가 있을 때만 mid 또는 low.
- reasons에는 위 관점에서 본 구체적 근거(채팅 기록의 실제 요청 예, 코드의 실제 요소)를 적는다.`,
  },
};
export const CONTEST_JUDGES: { id: string; name: string; role: string }[] = [
  { id: "lsy", name: "이승엽", role: "기술 심사" },
  { id: "yhj", name: "양헌준", role: "기술 심사" },
  { id: "lby", name: "이병용", role: "내용 심사" },
];

export function trainingCohort(sessionCode: string): TrainingCohort | null {
  return TRAINING_COHORTS.find((c) => c.id === sessionCode) ?? null;
}
// 화면 표기용 라벨: "교사 연수 2기 (10/28)"
export function trainingLabel(sessionCode: string): string {
  const c = trainingCohort(sessionCode);
  return c ? `${c.label} (${c.date})` : "교사 연수";
}
// 기수의 트랙(간단형/개발형). 기수가 아니면 'simple'로 간주.
export function trainingTrack(sessionCode: string): TrainingTrack {
  return trainingCohort(sessionCode)?.track ?? "simple";
}
// 학부모 연수 여부(설문·성찰·피드백·안내 문구를 학부모용으로)
export function isParentLab(sessionCode: string): boolean {
  return trainingCohort(sessionCode)?.audience === "parent";
}

// 교사 연수 참가자(이름 로그인, id 'edu-')에게는 '친구'를 '동료'로 표기한다. 학생에겐 그대로.
export function peerText(studentId: string, text: string): string {
  return studentId.startsWith("edu-") ? text.replace(/친구/g, "동료") : text;
}

// ── 0단계(A) 수준 자가 진단 5문항 ────────────────────────────────
export interface DiagnosticQuestion {
  id: string;
  text: string;
  options: string[]; // 점수 0,1,2
}

export const DIAGNOSTIC_QUESTIONS: DiagnosticQuestion[] = [
  {
    id: "q1",
    text: "AI로 웹/앱을 만들어 본 적 있나요?",
    options: ["없다", "1~2번", "여러 번"],
  },
  {
    id: "q2",
    text: "\"프롬프트\"가 뭔지 친구에게 설명할 수 있나요?",
    options: ["아직 어렵다", "대충 안다", "자신 있다"],
  },
  {
    id: "q3",
    text: "캔바 코드 같은 도구를 써본 적 있나요?",
    options: ["없다", "1~2번", "여러 번"],
  },
  {
    id: "q4",
    text: "오늘 만들고 싶은 게 머릿속에 있나요?",
    options: ["아직 없다", "어렴풋이 있다", "확실히 있다"],
  },
  {
    id: "q5",
    text: "새로운 걸 배울 때 나는?",
    options: ["천천히 확실하게", "보통", "일단 빨리 해보는 편"],
  },
];

export function levelFromScore(score: number): Level {
  // 5문항 x 0~2점 = 0~10점
  if (score <= 3) return "seedling";
  if (score <= 7) return "growing";
  return "sharing";
}

// ── 교사 연수 사전 설문 ──────────────────────────────────────
// 학부모 연수 사전 설문의 '사용해 본 도구' 보기
export const TRAINING_TOOLS_PARENT: string[] = ["ChatGPT", "Gemini", "Claude", "Copilot", "뤼튼", "Canva AI"];

export const TRAINING_TOOLS: string[] = [
  "Canva AI",
  "Antigravity",
  "Claude Code",
  "Codex",
  "Lovable",
  "Replit",
  "Cursor",
];

export const VIBE_CODING_ONELINE =
  "바이브 코딩이란, 코드를 직접 작성하지 않고 AI에게 자연어로 요청해 앱·웹을 만들어내는 방식이에요.";

// 교사 연수(SDD): '나의 하네스(개발 원칙)' 작성 단계의 기본 예시. 참가자가 자유롭게 고치고 더한다.
// 핵심 원칙으로 'AI 1차 자가검증 → 사람 2차 검토'를 기본 포함한다.
export const DEFAULT_HARNESS = `· 작동 ≠ 완성 — AI가 1차로 스스로 점검하게 하고, 사람(나·동료)이 2차로 검토한다.
· 개인정보·평가 데이터는 프롬프트나 코드에 넣지 않는다.
· AI가 만든 결과는 그대로 믿지 않고, 한 번 더 확인하고 고친다.
· 한 번에 한 가지씩, 작게 만들고 바로 확인한다.`;

export function levelFromSurvey(s: {
  tools: string[];
  toolsOther: string;
  vibeExperience: "yes" | "no";
  vibeApps: string;
}): Level {
  if (s.vibeExperience === "no") return "seedling";
  const toolCount = s.tools.length + (s.toolsOther.trim() ? 1 : 0);
  if (toolCount >= 3 || s.vibeApps.trim()) return "sharing";
  return "growing";
}

// ── 0단계(B) AI 윤리 가이드 체크 서약 ────────────────────────────
export const ETHICS_PLEDGE_ITEMS: string[] = [
  "AI 결과를 그대로 믿지 않고 내가 한 번 더 확인할게요",
  "다른 사람의 개인정보(이름·사진·연락처)를 함부로 넣지 않을게요",
  "다른 사람의 이미지·글 출처를 지킬게요",
  "내 사이트가 누군가를 불편하게 하거나 차별하지 않는지 생각할게요",
  "AI는 나의 도구, 생각과 결정은 내가 해요",
];

// ── 스탬프 ────────────────────────────────────────────────────
export const STAMP_LABELS: Record<number, string> = {
  1: "① 의뢰 분석",
  2: "② 설계도 작성",
  3: "③ AI 검토",
  4: "④ 바이브 코딩",
  5: "⑤ 해결안 제출",
};

export const STAMP_NUMBERS = [1, 2, 3, 4, 5];

// ── 설계도(PRD) 10항목 정의 ───────────────────────────────────
export interface PrdFieldDef {
  id: string;
  label: string;
  hint: string; // 성장 코스용 정적 힌트
  deepQuestion: string; // 나눔 코스용 심화 유도 질문
}

export const PRD_FIELDS: PrdFieldDef[] = [
  { id: "problem", label: "1. 문제 상황", hint: "의뢰 분석에서 쓴 내용을 다시 확인해보세요.", deepQuestion: "이 문제, 정말 이 학교에서만 생기는 문제일까요?" },
  { id: "oneLiner", label: "2. 해결 아이디어 한 줄 소개", hint: "\"OO 하는 사람을 위한 OO 서비스\" 형식으로 써보세요.", deepQuestion: "한 문장으로 설명했을 때 친구가 바로 이해할 수 있나요?" },
  { id: "users", label: "3. 사용하는 사람", hint: "실제로 이 화면을 누를 사람을 구체적으로 떠올려보세요.", deepQuestion: "가장 불편해할 사용자와 가장 자주 쓸 사용자가 같은 사람일까요?" },
  { id: "coreFeatures", label: "4. 꼭 필요한 기능 3가지", hint: "없으면 서비스가 성립하지 않는 기능만 골라 순위를 매겨보세요.", deepQuestion: "이 3가지가 없으면 사용자는 어떤 대안을 쓸까요?" },
  { id: "niceToHave", label: "5. 있으면 좋은 기능", hint: "당장은 없어도 되지만 있으면 더 좋은 기능을 적어보세요.", deepQuestion: "이 기능은 나중에 심화 도전 때 추가해도 되지 않을까요?" },
  { id: "aiFeature", label: "6. AI 기능 넣기", hint: "AI가 꼭 필요한 지점인지 먼저 생각해보세요. 불필요도 정답일 수 있어요!", deepQuestion: "AI를 뺐을 때 서비스가 더 간단하고 정직해지지는 않나요?" },
  { id: "screen", label: "7. 화면 그리기", hint: "글로 설명하거나 손그림 사진을 올려도 좋아요.", deepQuestion: "처음 보는 친구가 이 화면만 보고 뭘 해야 할지 알 수 있나요?" },
  { id: "dataToStore", label: "8. 저장할 정보", hint: "이름·기록처럼 계속 남아야 하는 정보를 적어보세요.", deepQuestion: "이 정보 중 개인정보로 볼 수 있는 게 있나요? 꼭 저장해야 하나요?" },
  { id: "successMetric", label: "9. 성공의 기준", hint: "\"이렇게 되면 성공이다\"를 숫자나 상태로 표현해보세요.", deepQuestion: "한 달 뒤에도 이 기준으로 성공을 판단할 수 있을까요?" },
  { id: "ethicsCheck", label: "10. 지켜야 할 것(윤리 체크)", hint: "🔒개인정보 / ©️저작권 / 🤝공정성, 세 가지를 하나씩 확인해보세요.", deepQuestion: "이 중 우리 서비스에서 가장 지키기 어려운 건 무엇이고, 왜 그럴까요?" },
];

// ── 새싹 코스 프리필 예시 (의뢰별이 아닌 범용 예시 — 의뢰 제목으로 치환) ──
export const SEEDLING_ANALYZE_TEMPLATE = {
  who: "이 문제로 불편함을 겪는 학생들",
  when: "이 문제가 자주 발생하는 상황일 때",
  what: "필요한 정보를 빠르게 찾을 방법이 없어서",
  benefit: "필요한 정보를 쉽고 빠르게 확인할 수 있어요",
};

export const SEEDLING_PRD_TEMPLATE = {
  oneLiner: "불편함을 겪는 사람들을 위한 간단한 안내 서비스",
  usersNote: "이 문제를 직접 겪는 학생·선생님",
  niceToHave: "알림 기능이나 즐겨찾기 기능",
  screen: "제목 - 안내 목록 - 자세히 보기 버튼 순서로 화면을 구성해요.",
  dataToStore: "안내에 필요한 목록 정보(이름, 상태 등)",
  successMetric: "사용자가 원하는 정보를 3번 이내 클릭으로 찾을 수 있다.",
};

// ── 의뢰 게시판 초기 시드 데이터(교사 준비 공식 의뢰) ────────────
export const SEED_REQUESTS: { title: string; summary: string; difficulty: Level; directSubmit?: boolean }[] = [
  { title: "컴퓨터실 예약", summary: "여러 학급이 겹치지 않게 컴퓨터실을 예약할 수 있는 서비스", difficulty: "growing" },
  { title: "분실물 안내", summary: "학교에서 주운 분실물을 등록하고 찾아갈 수 있게 안내하는 서비스", difficulty: "seedling" },
  { title: "하트아이로봇 동아리 홍보·포트폴리오", summary: "동아리 활동을 소개하고 결과물을 모아 보여주는 포트폴리오 사이트", difficulty: "growing" },
  { title: "아리수 인식개선", summary: "학교 수돗물(아리수)에 대한 오해를 풀고 인식을 개선하는 안내 서비스", difficulty: "seedling" },
  { title: "학교 소식 알림이", summary: "학교의 새 소식을 놓치지 않게 모아서 보여주는 알림 서비스", difficulty: "growing" },
  { title: "급식 안내 + 잔반 줄이기", summary: "오늘 급식을 안내하고 잔반을 줄이기 위한 캠페인 서비스", difficulty: "seedling" },
  { title: "체육관/운동장 사용 신청", summary: "체육관과 운동장 사용 일정을 신청하고 확인하는 서비스", difficulty: "growing" },
  { title: "교과서/준비물 알리미", summary: "과목별로 챙겨야 할 교과서와 준비물을 알려주는 서비스", difficulty: "seedling" },
  { title: "도서관 희망도서 신청·투표", summary: "읽고 싶은 책을 신청하고 다른 학생들과 투표하는 서비스", difficulty: "growing" },
  { title: "학교 시설 불편 신고", summary: "고장나거나 불편한 학교 시설을 사진과 함께 신고하는 서비스", difficulty: "growing" },
  { title: "그린스마트 미래학교 의견함", summary: "학교 리모델링에 대한 학생 의견을 모으는 의견함 서비스", difficulty: "sharing" },
  { title: "분리수거 가이드·실천 랭킹", summary: "올바른 분리수거 방법을 안내하고 실천을 독려하는 서비스", difficulty: "growing" },
  { title: "다국어 가정통신문 변환기(이주배경 학생)", summary: "가정통신문을 여러 언어로 바꿔주는 서비스", difficulty: "sharing" },
  { title: "어려운 안내문을 쉬운 말로 바꿔주는 도우미", summary: "어려운 학교 안내문을 쉬운 말로 풀어주는 서비스", difficulty: "sharing" },
  { title: "단계별 그림 안내(느린 학습자)", summary: "복잡한 절차를 그림과 단계로 쉽게 안내하는 서비스", difficulty: "sharing" },
];

// 교사 연수용(sessions/training) 샘플 의뢰 — 행정 업무 중심. 학생용과 완전히 분리.
// 2기(10/28) 주제: 선생님 각자의 '교과 수업 플랫폼' 또는 '수행평가 도구'를 직접 만든다.
// 아래는 예시 주제로, 참가자는 하나를 고르거나 '+ 의뢰 등록 요청'으로 본인 교과 아이디어를 올려도 된다.
export const SEED_REQUESTS_TRAINING: { title: string; summary: string; difficulty: Level; directSubmit?: boolean }[] = [
  { title: "형성평가 퀴즈 앱", summary: "수업 중 교과 개념 퀴즈를 내고 학생 응답을 자동 채점·집계해 보여주는 도구", difficulty: "growing" },
  { title: "수행평가 루브릭 채점 도구", summary: "평가 기준(루브릭)별로 점수를 입력하면 합산·등급·피드백 문구를 만들어주는 도구", difficulty: "growing" },
  { title: "서술형 답안 자기점검 체크리스트", summary: "학생이 기준에 맞게 자기 답안을 점검하고 보완점을 확인하는 도구", difficulty: "seedling" },
  { title: "모둠활동 역할·진행 보드", summary: "모둠별 역할 분담과 활동 진행 상황을 함께 보고 기록하는 수업 보드", difficulty: "seedling" },
  { title: "차시별 수업자료·과제 안내 사이트", summary: "교과 차시별 학습자료·과제·링크를 모아 학생에게 안내하는 미니 사이트", difficulty: "seedling" },
  { title: "실시간 의견 수합(투표·워드클라우드)", summary: "수업 중 질문에 학생이 응답하면 실시간으로 모아 보여주는 참여 도구", difficulty: "growing" },
  { title: "개념 플래시카드 학습 도구", summary: "교과 핵심 개념을 카드로 익히고 스스로 점검하는 복습 도구", difficulty: "growing" },
  { title: "독서·탐구 활동 기록장", summary: "학생이 활동을 기록하고 교사가 피드백을 남기는 교과 활동 기록 도구", difficulty: "sharing" },
];

// ── 브리핑 슬라이드 자동 생성(단계별 교사 안내) ──────────────────
// 연구소 개소 시 자동으로 등록되어, 교사가 수정 없이 바로 브리핑할 수 있다.
export const SEED_SLIDES: string[] = [
  `# 🔬🤖 오늘의 문제해결연구소
- 우리는 오늘 **연구원**이 되어 장평중의 불편함(의뢰)을 해결해요.
- AI로 웹/앱을 뚝딱 만들어보는 **바이브 코딩** 수업이에요.
- 흐름: 의뢰 맡기 → 분석 → 설계도 → AI 검토 → 바이브 코딩 → 해결안 제출 → 해결 보고회`,

  `# 🛡️ 오늘 우리가 AI를 안전하게 쓰는 이유
- 학생 계정으로 직접 AI에 접속하지 않아요.
- 모든 AI 요청은 학교 서버를 통해서만 전달돼요.
- 이름·학번 같은 개인정보는 AI에게 보내지 않아요.
- 캔바 코드는 선생님이 초대한 관리된 계정에서만 사용해요.`,

  `# 🧭 플랫폼 메뉴 살펴보기
- **의뢰 게시판**: 해결할 의뢰를 고르는 곳
- **내 해결안**: 진행 중·완료한 의뢰 모아보기
- **신호등**: 🟢순조로워요 🟡조금 막혔어요 🔴도움이 필요해요
- **Help Me 버튼**: 막히면 눌러서 선생님께 도움 요청`,

  `# 🎖️ 연구원 등록
- **수준 자가 진단** 5문항 (등수·비교 없어요!)
- 결과로 🌱새싹 / 🌿성장 / 🌳나눔 코스 배정
- **AI 윤리 서약** 5가지를 읽고 체크하면 연구원증 발급`,

  `# 📌 의뢰 분석 (문제 정의)
- 맡은 의뢰를 **내 말로** 다시 정의해요.
- **누가 · 언제 · 무엇 때문에** 불편한지, 해결되면 **무엇이 좋아지는지**
- 4칸을 채우면 한 문장으로 자동 정리돼요.`,

  `# 📐 설계도 작성 (10항목)
1. 문제 상황  2. 한 줄 소개  3. 사용하는 사람
4. 꼭 필요한 기능 3가지  5. 있으면 좋은 기능  6. AI 기능(필요/불필요)
7. 화면 그리기  8. 저장할 정보  9. 성공의 기준
10. **지켜야 할 것**(🔒개인정보 ©️저작권 🤝공정성)`,

  `# 🔥 AI 검토란?
- AI 코치가 내 설계도의 **허점을 날카롭게 질문**해요(윤리 질문 1개 포함).
- 질문에 답한 뒤, 그 내용을 바탕으로 **설계도를 직접 다듬어요**.
- 목표는 정답 맞히기가 아니라 **설계를 더 탄탄하게** 만드는 것!`,

  `# 🧑‍💻 캔바 코드로 만들기 ①
**먼저 캔바에 로그인해요 (Pro 무료 사용!)**
- 아래 링크로 로그인하면 캔바 **Pro**를 쓸 수 있어요.
- 👉 [캔바 Pro 초대 링크 열기](https://www.canva.com/brand/join?token=SzX1bRZsMAJe5nNeK4T89g&brandingVariant=edu&referrer=team-invite)
- (그냥 가입해도 되지만, 이 링크로 들어와야 Pro 기능이 열려요.)

**그다음 프롬프트를 붙여넣어요**
- "코딩 프롬프트 만들기" 버튼 → 설계도가 자동으로 프롬프트가 돼요.
- **복사** 후 캔바 코드에 붙여넣으면 사이트가 만들어져요.
- 💡 캔바 코드가 기본이지만, 오늘은 **Gemini Canvas · Lovable · Replit** 계정도 열려 있어요. 같은 프롬프트를 그대로 붙여넣어 만들면 돼요!`,

  `# 🛠️ 캔바 코드, 이런 것도 돼요 ②
프롬프트만으로 설계도의 기능을 대부분 붙일 수 있어요!
- 💾 **데이터 저장(DB)** → **캔바 시트(Canva Sheets)** 로 정보를 저장해요.
- 🤖 **AI 기능** → **캔바 AI**를 프롬프트로 바로 추가해요.
- 🖼️ **사진 업로드** → 이미지를 올려서 화면에 넣을 수 있어요.
- 만들다 막히면 신호등·Help Me 버튼을 활용하세요.`,

  `# 🚀 해결안 제출
- 완성한 산출물의 **링크(URL)** 와 **한 줄 소개**를 제출해요.
- 제출하면 스탬프가 완성되고, **새 의뢰**를 맡을 수도 있어요.`,

  `# 🏆 해결 보고회
- 친구들의 해결안을 함께 보고 **이모지·댓글**로 응원해요.
- 서로의 아이디어에서 배우는 시간이에요.`,

  `# ✍️ 성찰 후기 작성
- ① 가장 뿌듯한 순간  ② 어려웠던 점
- ③ **AI가 만든 것 중 그대로 믿으면 안 됐던 부분? 어떻게 확인했나요?**
- ④ 실제 학교에서 쓰려면 무엇을 더 해야 할까요?
- 수료증을 인쇄하며 오늘을 마무리해요.`,
];

// ── 교사 연수 브리핑 슬라이드: 개발형(dev) — 내 교과 도구 만들기 + Codex/Claude Code + 배포(2기) ──
// 교사 대시보드 '브리핑 슬라이드'에서 버튼으로 불러온다. 공용 기본 슬라이드와 별도.
export const SEED_SLIDES_TRAINING_DEV: string[] = [
  `# 🔬🤖 교사 연수 — 내 교과 수업 도구 만들기
- 선생님이 **연구원**이 되어, **내 교과 수업 플랫폼** 또는 **수행평가 도구**를 직접 만들어요.
- 아이디어 → 설계도 → **GitHub 저장소** → AI 코딩으로 **MVP** → **Gemini API**(AI) → **Firestore**(DB) → **Vercel 배포**
- 도구는 **Codex 또는 Claude Code** 중 편한 것으로!`,

  `# 🧭 오늘의 전체 흐름 (한눈에)
1. 주제 정하기(의뢰) → 2. 의뢰 분석 → 3. 설계도(MVP 명세) → 4. AI 검토
5. **GitHub 저장소** 만들기 → 6. **Codex/Claude Code**로 MVP 구현(틈틈이 push)
7. **Gemini API**로 AI 기능 → 8. **Firestore**로 DB → 9. **Vercel** 배포 → 10. 제출·공유`,

  `# 🎯 오늘의 주제
- **내 교과 수업 플랫폼** 또는 **내 교과 수행평가 도구** 중 하나를 만들어요.
- 예: 형성평가 퀴즈 앱 · 수행평가 루브릭 채점 도구 · 실시간 의견 수합 · 플래시카드 · 활동 기록장
- 거창하지 않아도 돼요. **오늘 내 수업에 바로 쓸 작은 도구** 하나!`,

  `# ✅ 준비물 체크리스트(계정)
- 🧑‍💻 **AI 코딩 도구**: ChatGPT **Plus**(Codex) 또는 Claude **Pro or Max**(Claude Code) 중 하나
- 🐙 **GitHub** 계정 (저장소 만들기)
- 🔵 **Google** 계정 (Gemini API 키 + Firebase)
- ▲ **Vercel** 계정 (배포 — GitHub와 연동 가능)
- 로그인·가입이 막히면 바로 **🙋 도움 요청**하세요.`,

  `# 💻 오늘의 도구 — Codex 또는 Claude Code (택1)
- 본인이 **유료 구독 중인(편한) 것 하나**를 고르면 돼요.
- **Codex**(OpenAI, ChatGPT **Plus**): [https://chatgpt.com/ko-KR/download](https://chatgpt.com/ko-KR/download) 에서 ChatGPT 앱 설치 → Plus 계정 로그인 → **Codex** 열기
- **Claude Code**(Anthropic, Claude **Pro/Max**): [https://claude.com/ko/product/claude-code](https://claude.com/ko/product/claude-code) 에서 Claude Code 앱 설치 → Pro or Max 계정 로그인 → **Claude Code** 열기
- ⚠️ 공식 경로로만 설치. 설치가 막히면 **강사에게 요청** 🙋`,

  `# 🛡️ AI를 안전하게 쓰는 원칙
- 학생·학부모의 **개인정보·평가 데이터는 프롬프트/코드에 그대로 넣지 않기**
- **API 키·비밀번호는 공개 저장소에 올리지 않기**(.env, 환경변수 사용)
- AI 결과를 **그대로 믿지 않고 한 번 더 검토**, 저작권·공정성 고려`,

  `# 🎖️ 연구원 등록
- **성함만 입력**하면 입장할 수 있어요. (로그인 화면 → '이름으로 입장(연수)')
- 간단 자가진단 + AI 윤리 서약을 마치면 바로 활동 시작
- 수준(🌱새싹/🌿성장/🌳나눔)은 비교·평가가 아니라 안내용이에요.`,

  `# 📌 1단계 · 주제 고르기 + 의뢰 분석
- 의뢰 게시판에서 주제를 고르거나 **'+ 의뢰 등록 요청'** 으로 내 아이디어 등록
- **누가 · 언제 · 무엇 때문에** 필요한지, 만들면 **무엇이 좋아지는지**
- 막연한 생각을 **구체적인 문제/목표**로 좁혀요.`,

  `# 📐 2단계 · 설계도(MVP 명세) 작성
- 한 줄 소개 · 사용자 · **꼭 필요한 기능 3가지**(MVP) · AI 기능 · 화면 · 저장할 정보 · 성공 기준
- **MVP = 가장 작동하는 최소 버전**. 처음엔 기능 1~2개부터!
- **지켜야 할 것**: 🔒개인정보 ©️저작권 🤝공정성`,

  `# 🔥 3단계 · AI 검토
- AI 코치가 설계도의 **허점을 날카롭게 질문**해요(윤리 질문 포함).
- 질문에 답하면서 **설계도를 직접 더 탄탄하게** 다듬습니다.
- 여기서 다듬은 설계도가 그대로 **AI 코딩 프롬프트**가 됩니다.`,

  `# 🐙 4단계 · GitHub 저장소 만들기
- [https://github.com](https://github.com) → **New repository** 로 내 프로젝트 저장소를 만들어요.
- Codex/Claude Code에게 "이 저장소에서 작업해줘"라고 시키고, **틈틈이 커밋·push**!
- git을 쓰면 **되돌리기·공유·배포**가 쉬워져요. (오늘의 작업 기록이 남아요)`,

  `# ⚡ 5단계 · Codex/Claude Code로 MVP 구현
- 설계도(프롬프트)를 그대로 도구에 주고 **MVP부터** 만들어요.
- 실행해 보고 "버튼 크게", "목록으로 보여줘"처럼 **대화하듯** 고쳐요.
- 막히면 **오류 메시지를 그대로 붙여넣고 "이 오류 고쳐줘"**`,

  `# 🤖 6단계 · Gemini API로 AI 기능 붙이기
- **Google AI Studio**([https://aistudio.google.com](https://aistudio.google.com))에서 **Gemini API 키 발급**
- 도구에게 "이 키로 Gemini를 호출해서 요약/채점/추천 기능을 넣어줘"라고 요청
- ⚠️ **키는 .env(환경변수)에** 두고, GitHub에는 올리지 않기!`,

  `# 💾 7단계 · Firestore(DB)로 데이터 저장
- **Firebase 콘솔**([https://console.firebase.google.com](https://console.firebase.google.com))에서 프로젝트 생성 → **Firestore** 켜기
- "입력한 내용을 Firestore에 저장하고 목록으로 보여줘"처럼 요청
- 학생 개인정보·평가 데이터는 **최소한만**, 접근 규칙도 함께 설정`,

  `# ▲ 8단계 · Vercel로 배포 + 제출·공유
- **Vercel**([https://vercel.com](https://vercel.com))에 **GitHub 연동** → 내 저장소로 **New Project → Deploy**
- 환경변수(Gemini 키 등)는 Vercel 설정에 등록
- 완성된 **배포 링크 + 저장소 링크**를 제출하고, 해결 보고회에서 서로 피드백!`,

  `# ✍️ 성찰 · 내 수업 적용
- 오늘 만든 도구를 **내 수업·평가에 어떻게** 쓸 수 있을까요?
- AI가 만든 것 중 **꼭 확인·수정해야 했던 부분**은 무엇이었나요?
- 실제로 적용하려면 **무엇을 더** 해야 할까요?`,
];

// ── 교사 연수 브리핑 슬라이드: 간단형(simple) — 내 교과 도구 만들기 + Canva AI·Gemini·ChatGPT·Claude(3기 성수중) ──
// 프롬프트를 복사해 AI 도구에 붙여넣어 만드는 흐름. GitHub/배포 단계 없음.
export const SEED_SLIDES_TRAINING_SIMPLE: string[] = [
  `# 🔬🤖 교사 연수 — 내 교과 수업 도구 만들기
- 선생님이 **연구원**이 되어, **내 교과 수업 플랫폼** 또는 **수행평가 도구**를 직접 만들어요.
- 흐름: 주제 고르기 → 분석 → 설계도 → AI 검토 → 바이브 코딩(프롬프트 붙여넣기) → 제출 → 공유
- 도구는 **Canva AI · Gemini · ChatGPT · Claude** 중 편한 것으로!`,

  `# 🎯 오늘의 주제
- **내 교과 수업 플랫폼** 또는 **내 교과 수행평가 도구** 중 하나를 만들어요.
- 예: 형성평가 퀴즈 앱 · 수행평가 루브릭 채점 도구 · 실시간 의견 수합 · 플래시카드 · 활동 기록장
- 거창하지 않아도 돼요. **오늘 내 수업에 바로 쓸 작은 도구** 하나!`,

  `# 💻 오늘의 도구 — Canva AI · Gemini · ChatGPT · Claude
- 설치할 것 없이 **웹에서 바로** 쓰는 도구들이에요. 본인이 **편한 것 하나**를 고르면 돼요.
- **Canva AI**([https://www.canva.com](https://www.canva.com)) · **Gemini**([https://gemini.google.com](https://gemini.google.com)) · **ChatGPT**([https://chatgpt.com](https://chatgpt.com)) · **Claude**([https://claude.ai](https://claude.ai))
- 각자 **본인 계정으로 로그인**해 두세요. (로그인이 막히면 🙋 도움 요청)`,

  `# 🛡️ AI를 안전하게 쓰는 원칙
- 학생·학부모의 **개인정보·평가 데이터는 프롬프트에 넣지 않기**
- AI 결과를 **그대로 믿지 않고 한 번 더 검토**하기
- 타인의 글·이미지의 **저작권**과 **공정성** 고려하기`,

  `# 🎖️ 연구원 등록
- **성함만 입력**하면 입장할 수 있어요. (로그인 화면 → '이름으로 입장(연수)')
- 간단 사전 설문 + AI 윤리 서약을 마치면 바로 활동 시작
- 수준(🌱새싹/🌿성장/🌳나눔)은 비교·평가가 아니라 안내용이에요.`,

  `# 📌 1단계 · 주제 고르기 + 의뢰 분석
- 의뢰 게시판에서 주제를 고르거나 **'+ 의뢰 등록 요청'** 으로 내 아이디어 등록
- **누가 · 언제 · 무엇 때문에** 필요한지, 만들면 **무엇이 좋아지는지**
- 막연한 생각을 **구체적인 문제/목표**로 좁혀요.`,

  `# 📐 2단계 · 설계도 작성
- 한 줄 소개 · 사용자 · **꼭 필요한 기능 3가지** · AI 기능 · 화면 · 저장할 정보 · 성공 기준
- 처음엔 기능 **1~2개부터** 작게 시작!
- **지켜야 할 것**: 🔒개인정보 ©️저작권 🤝공정성`,

  `# 🔥 3단계 · AI 검토
- AI 코치가 설계도의 **허점을 날카롭게 질문**해요(윤리 질문 포함).
- 질문에 답하면서 **설계도를 직접 더 탄탄하게** 다듬습니다.
- 여기서 다듬은 설계도가 그대로 **코딩 프롬프트**가 됩니다.`,

  `# 🧑‍💻 4단계 · 바이브 코딩 (Canva AI·Gemini·ChatGPT·Claude)
- **"📋 프롬프트 복사하기"** → 설계도가 자동으로 프롬프트가 됩니다.
- 복사한 프롬프트를 **Canva AI · Gemini · ChatGPT · Claude** 중 편한 도구에 붙여넣으세요.
- 결과를 실행해 보고 "버튼 크게", "저장 기능 추가"처럼 **대화하듯** 고쳐요.`,

  `# 🛠️ AI 코딩, 이런 것도 돼요
프롬프트만으로 설계도의 기능을 대부분 붙일 수 있어요!
- 💾 데이터 저장 → "입력한 내용을 저장하고 목록으로 보여줘"
- 🤖 AI 기능 → "요약·추천·분류 기능을 넣어줘"
- 🖼️ 화면·디자인 → "표로 정리", "모바일에서도 잘 보이게"
- 막히면 결과/오류를 다시 붙여넣고 **"이 오류를 고쳐줘"**`,

  `# 🚀 해결안 제출 · 공유
- 완성한 산출물의 **링크(또는 파일)** 와 **한 줄 소개**를 제출해요.
- **해결 보고회**에서 서로의 결과물을 보고 이모지·댓글로 피드백해요.`,

  `# ✍️ 성찰 · 내 수업 적용
- 오늘 만든 도구를 **내 수업·평가에 어떻게** 쓸 수 있을까요?
- AI가 만든 것 중 **꼭 확인·수정해야 했던 부분**은 무엇이었나요?
- 실제로 적용하려면 **무엇을 더** 해야 할까요?`,
];

// ── 교사 연수 브리핑 슬라이드: Lovable 트랙(4기 11/11) — Lovable로 구현 + GitHub 백업 ──
export const SEED_SLIDES_TRAINING_LOVABLE: string[] = [
  `# 🔬🤖 교사 연수 — 내 교과 수업 도구 만들기 (Lovable)
- 선생님이 **연구원**이 되어, **내 교과 수업 플랫폼** 또는 **수행평가 도구**를 직접 만들어요.
- 흐름: 주제 → 분석 → 설계도 → AI 검토 → **Lovable로 구현** → DB·AI 연동 → 배포 → **GitHub 백업** → 공유
- 오늘의 도구: **Lovable** (설계까지는 ChatGPT·Claude·Gemini나 Lovable 채팅도 OK)`,

  `# 🧭 오늘의 전체 흐름 (한눈에)
1. 주제(의뢰) → 2. 분석 → 3. 설계도(MVP) → 4. AI 검토
5. **Lovable**에 설계도를 주고 구현 → (필요하면) **Lovable Cloud로 DB·보안·AI** 붙이기
6. 게시(배포) → 7. **GitHub 백업** → 8. 제출 · 발표회
- 💡 DB·AI는 **필요한 사람만**! 화면만 있는 간단한 도구로 끝내도 완성이에요.`,

  `# 🎯 오늘의 주제
- **내 교과 수업 플랫폼** 또는 **내 교과 수행평가 도구** 중 하나를 만들어요.
- 예: 형성평가 퀴즈 앱 · 수행평가 루브릭 채점 · 실시간 의견 수합 · 플래시카드 · 활동 기록장
- 거창하지 않아도 돼요. **오늘 내 수업에 바로 쓸 작은 도구** 하나!`,

  `# ✅ 준비물
- 🧡 **Lovable Pro 임시 계정** — 업체가 **1달치 제공**(연수 후 만료). 오늘 나눠드리는 계정으로 로그인
- 🐙 **GitHub 계정** — 내 프로젝트를 **백업**해 가져가기 위해 필요
- ⚠️ 임시 계정이라 **연수가 끝나면 꼭 백업**해야 내 작업이 남습니다(뒤에서 설명)`,

  `# 💻 오늘의 도구 — Lovable
- [https://lovable.dev](https://lovable.dev) 접속 → 나눠드린 **임시 Pro 계정으로 로그인**
- **채팅으로 요청하면** Lovable이 앱을 만들어 주고, **미리보기**로 바로 확인돼요.
- 설계 단계까지는 **ChatGPT·Claude·Gemini**로 아이디어를 다듬거나, **Lovable 채팅**을 바로 써도 됩니다.`,

  `# 🛡️ AI를 안전하게 쓰는 원칙
- 학생·학부모의 **개인정보·평가 데이터는 넣지 않기**(임시 계정/공용 환경이라 특히 주의)
- AI 결과를 **그대로 믿지 않고 한 번 더 검토**하기
- 타인의 글·이미지의 **저작권**과 **공정성** 고려하기`,

  `# 🎖️ 연구원 등록
- **성함만 입력**하면 입장할 수 있어요. (로그인 화면 → '이름으로 입장(연수)')
- 간단 사전 설문 + AI 윤리 서약을 마치면 바로 활동 시작
- 수준(🌱새싹/🌿성장/🌳나눔)은 비교·평가가 아니라 안내용이에요.`,

  `# 📌 1단계 · 주제 고르기 + 의뢰 분석
- 의뢰 게시판에서 주제를 고르거나 **'+ 의뢰 등록 요청'** 으로 내 아이디어 등록
- **누가 · 언제 · 무엇 때문에** 필요한지, 만들면 **무엇이 좋아지는지**
- 막연한 생각을 **구체적인 문제/목표**로 좁혀요.`,

  `# 📐 2단계 · 설계도(MVP 명세) 작성
- 한 줄 소개 · 사용자 · **꼭 필요한 기능 3가지** · AI 기능 · 화면 · 저장할 정보 · 성공 기준
- **MVP = 가장 작동하는 최소 버전**. 처음엔 기능 1~2개부터!
- 설계가 구체적일수록 Lovable 결과가 좋아져요.`,

  `# 🔥 3단계 · AI 검토
- AI 코치가 설계도의 **허점을 날카롭게 질문**해요(윤리 질문 포함).
- 질문에 답하면서 **설계도를 직접 더 탄탄하게** 다듬습니다.
- 다듬은 설계도가 그대로 **Lovable 요청 프롬프트**가 됩니다.`,

  `# ⚡ 4단계 · Lovable로 구현
- **"📋 프롬프트 복사하기"** → 설계도가 자동으로 프롬프트가 됩니다.
- Lovable 채팅에 붙여넣어 **MVP부터** 만들고, 미리보기를 보며 **대화하듯** 고쳐요.
- "버튼 크게", "목록으로 보여줘", "오류 고쳐줘"처럼 한국어로 그대로 요청!`,

  `# 🧩 (필요한 사람만) 기능 붙이기 — Lovable Cloud
- 모두가 DB·AI를 쓰는 건 아니에요. **내 도구에 필요한 기능만** 붙이면 됩니다.
- **Lovable Cloud** 하나에 **데이터 저장(DB) · 로그인/보안 · AI** 가 다 들어 있어요. 요청만 하면 Lovable이 붙여 줘요.
  - 💾 저장: "입력한 내용을 **저장하고 목록으로 보여줘**"
  - 🔐 로그인/보안: "**로그인해야** 쓸 수 있게 해줘"
  - 🤖 AI: "요약/채점/추천 기능 넣어줘" (모델: **Claude·ChatGPT·Gemini** 선택)
- 필요 없으면 **화면만 있는 간단한 도구**로 끝내도 완성! (개인정보·평가 데이터는 최소한만)`,

  `# 🚀 5단계 · 게시(배포) · 제출
- Lovable에서 **Publish(게시)** → 공개 링크가 생깁니다.
- 연구소에 **그 게시 링크**를 제출하세요. (HTML 파일은 선택)
- **해결 보고회**에서 강사가 작품들을 모아 함께 둘러봐요.`,

  `# 💾 6단계 · ⭐내 프로젝트 백업 (필수!)
- 임시 계정은 **1달 뒤 만료** → 그 전에 꼭 백업하세요!
- ① **GitHub 연동(추천)**: Lovable → GitHub 연결 → 내 저장소로 **지속 동기화**
- ② **코드 다운로드**: Code(코드) 탭 → **Download**(ZIP) 로 현재 코드 받기
- 둘 중 하나(가능하면 GitHub)로 **오늘 꼭** 백업!`,

  `# 🛠️ 7단계 · 집에서 이어서 유지보수
- 내 PC에서: GitHub **clone**(또는 ZIP 압축 해제) → \`npm install\` → \`npm run dev\`
  - (Node.js 설치 필요. React/Vite 프로젝트예요)
- ⚠️ **주의**: 코드(화면 + supabase 설정)는 백업되지만, **DB에 쌓인 데이터·로그인 사용자·Lovable AI**는 임시 계정(Lovable Cloud)에 묶여 있어요.
  - 로컬에서 끝까지 이어가려면 **본인 Supabase/AI 키 연결**이 필요해요(심화 — 추후 안내).`,

  `# ✍️ 성찰 · 내 수업 적용
- 오늘 만든 도구를 **내 수업·평가에 어떻게** 쓸 수 있을까요?
- AI가 만든 것 중 **꼭 확인·수정해야 했던 부분**은 무엇이었나요?
- 실제로 적용하려면 **무엇을 더** 해야 할까요?`,
];

export const HELP_CATEGORY_LABELS: Record<string, string> = {
  design: "설계",
  build: "구현",
  debug: "디버깅",
  etc: "기타",
};

export const REFLECTION_QUESTIONS = [
  { id: "proud", label: "① 가장 뿌듯한 순간은?" },
  { id: "hard", label: "② 어려웠던 점은?" },
  { id: "aiLiteracy", label: "③ AI가 만든 것 중 그대로 믿으면 안 됐던 부분은? 어떻게 확인했나요?" },
  { id: "next", label: "④ 실제 학교에서 쓰려면 무엇을 더 해야 할까요?" },
] as const;

// 교사 연수용 성찰 문항(3문항). ReflectionDoc 필드(proud/aiLiteracy/next)에 매핑.
export const REFLECTION_QUESTIONS_TRAINING = [
  { id: "proud", label: "① 오늘 연수에서 얻은 인사이트는?" },
  { id: "aiLiteracy", label: "② 생성형 인공지능을 사용할 때 사고의 외주화를 막는 아이디어는?" },
  { id: "next", label: "③ 향후 학교에 돌아가서 나의 다짐" },
] as const;

// 학부모 연수용 소감 문항(3문항). ReflectionDoc 필드(proud/aiLiteracy/next)에 매핑.
export const REFLECTION_QUESTIONS_PARENT = [
  { id: "proud", label: "① 오늘 직접 만들어 보며 새롭게 알게 된 점은?" },
  { id: "aiLiteracy", label: "② 자녀가 생성형 AI를 쓸 때, 생각을 AI에 맡기지 않도록 집에서 도울 수 있는 방법은?" },
  { id: "next", label: "③ 오늘 만든 도구로 아이와 해 보고 싶은 것" },
] as const;

export function reflectionQuestionsForLab(sessionCode: string) {
  if (isParentLab(sessionCode)) return REFLECTION_QUESTIONS_PARENT;
  return isTrainingLab(sessionCode) ? REFLECTION_QUESTIONS_TRAINING : REFLECTION_QUESTIONS;
}

// ── 교사 연수 5기(11/23 서울시교육청) — 코딩 수업 3단계 [블록·텍스트·바이브] 의뢰 3종 ──
// 주제는 셋이지만 설계 틀은 하나. 의뢰인의 하소연(사연)을 문제 정의 단계에서 파고든다.
export const SEED_REQUESTS_TRAINING_5: { title: string; summary: string; difficulty: Level; directSubmit?: boolean }[] = [
  {
    title: "🟩 [블록] 엔트리 단계형 과제 키트",
    summary: `의뢰인: 초등 5학년 담임
사연: "엔트리로 게임을 만들면 잘하는 아이는 10분 만에 끝내고, 어떤 아이는 첫 블록에서 멈춰 있어요. 모두가 자기 속도로 끝까지 가면서, 만든 걸 설명도 할 수 있었으면 좋겠어요."
산출물: 단계별 엔트리 과제 설계(예: 게임을 5단계로 업데이트, 또는 같은 과제를 상·중·하 난이도로) + 단계별 학생 활동지
범위: 엔트리 코드 생성은 선택. 단계 설계와 활동지까지가 목표.`,
    difficulty: "seedling",
  },
  {
    title: "🟦 [텍스트] 파이썬 힌트 도우미",
    summary: `의뢰인: 고1 정보 교사
사연: "에러가 나면 학생들이 코드를 통째로 AI에 붙여 넣고 정답 코드를 받아 가요. 고친 이유를 물어보면 모른다고 해요."
산출물: 학생이 코드를 제출하면 정답 대신 단계적 힌트를 주는 웹 도구(1단계 어느 줄 → 2단계 어떤 개념 → 3단계 비슷한 예시)
범위: 힌트 흐름 하나만. 문법 채점·학생 기록 누적은 제외.`,
    difficulty: "growing",
  },
  {
    title: "🟪 [바이브] 생각 단계가 있는 바이브 코딩 도구",
    summary: `의뢰인: 중2 정보 교사
사연: "'게임 만들어줘' 한 줄 치고 나온 결과를 그대로 내요. 뭘 만든 건지 물어보면 설명을 못 해요."
산출물: 학생이 문제 정의 → 조건 → 확인 기준을 다 써야 프롬프트가 만들어지는 웹 도구
범위: 단계 입력 화면과 프롬프트 조립까지. AI 피드백·로그인은 제외.`,
    difficulty: "growing",
  },
];

// 5기 브리핑 슬라이드 — 사고는 하나, 도구는 셋.
export const SEED_SLIDES_TRAINING_5: string[] = [
  `# 🔬🤖 파트 2 — 장평 문제해결연구소
- 학생들이 실제로 쓰는 이 플랫폼으로, 선생님이 **내 코딩 수업 도구**를 설계해요.
- 주제(의뢰)는 셋: 🟩 블록 · 🟦 텍스트 · 🟪 바이브 — 하지만 **설계 틀은 하나**
- 오늘의 결과물은 **설계도**, 프로토타입은 **보너스**!`,

  `# 🎖️ 입장하기
- 로그인 화면 → **이름으로 입장(연수)** → 별칭(가명) 입력
- ⚠️ 같은 이름이면 같은 계정이 돼요. **겹치지 않는 별칭**을 써 주세요 (예: 초등_별빛)
- 사전 설문 → AI 윤리 서약 → 나의 가치관을 마치면 의뢰 게시판이 열려요.`,

  `# 📋 의뢰 3종
- 🟩 **[블록] 엔트리 단계형 과제 키트** — 초등 5학년 담임
- 🟦 **[텍스트] 파이썬 힌트 도우미** — 고1 정보 교사
- 🟪 **[바이브] 생각 단계가 있는 바이브 코딩 도구** — 중2 정보 교사
- 의뢰 카드의 **사연**을 꼭 읽어 보세요. 문제 정의의 재료예요.`,

  `# 📌 ① 의뢰 분석 (AI 없이)
- **누가 · 언제 · 무엇 때문에** 불편한지, 해결되면 **무엇이 좋아지는지**
- 의뢰인의 하소연 속 **진짜 문제**를 내 말로 다시 정의해요.`,

  `# 📐 ② 설계도 작성
- 핵심 기능은 **딱 하나**만 — 프로토타입은 기능 하나면 충분해요.
- 화면 · 저장할 정보 · 지켜야 할 것(🔒개인정보 ©️저작권 🤝공정성)
- **✅ 수용 기준 3개**: "무엇이 되면 성공인가?" — 나중에 이걸로 검증해요.`,

  `# 🔥 ③ AI 검토
- AI 코치가 설계도의 **허점을 날카롭게 질문**해요.
- 답하면서 **설계도를 직접 다듬어요**. 판단은 사람이 — Human in the loop.`,

  `# ⚡ ④ 설계도로 AI 구현
- 코딩 단계의 3탭: **가치관(AGENTS.md) · 설계서(spec.md) · 프롬프트**
- 복사(또는 다운로드)해서 **Gemini · ChatGPT · Claude · Codex** 중 편한 도구에 붙여넣기
- 태스크를 **하나씩**: 구현 → AI 1차 자가점검 → 내가 2차 확인 → 다음`,

  `# ✅ ⑤ 확인 기준으로 검증 · 제출
- 설계도의 **수용 기준**으로 결과물을 체크해요. "작동 ≠ 완성"
- 결과 **링크 + HTML**을 제출하면 해결 보고회에서 함께 봐요.`,

  `# 🧠 사고는 하나, 도구는 셋
- 도구는 셋이었는데, **가장 오래 걸리고 어려웠던 건** 어디였나요?
- 블록·텍스트 코딩은 이제 **목표가 아닌 사고 훈련 도구**
- 중요한 건 문제를 발견·정의·계획해 내놓는 **프로덕트 엔지니어 역량**`,
];

// ── 교내 대회 시드 ────────────────────────────────────────────
// 주제는 '당일 공개'이므로 숨김(공개 대기)으로 만들고, 교사가 15:00에 「📢 주제 공개」를 누르면 게시판에 나타난다.
export interface SeedRequest { title: string; summary: string; difficulty: Level; directSubmit?: boolean; hidden?: boolean }
export const SEED_REQUESTS_CONTEST: SeedRequest[] = [
  {
    title: "🏆 배리어 프리 — 모두가 함께 쓰는 세상",
    summary: `대회 주제: 배리어 프리(Barrier Free)
장애·나이·언어·상황 때문에 생기는 '벽(barrier)'을 찾아, 누구나 쉽고 편리하게 쓸 수 있는 웹앱으로 해결하세요.
예) 시각·청각·지체·발달장애, 어르신, 다문화 친구, 다친 친구, 처음 온 방문객 …
규칙: 오픈북 · 생성형 AI는 학급 Canva AI만 사용 · 참고 자료는 출처 명시 · AI 결과는 검토·수정해서 사용`,
    difficulty: "growing",
    hidden: false, // 주제는 처음부터 공개(교사 요청)
  },
];

export const SEED_SLIDES_CONTEST: string[] = [
  `# 🏆 2026 인공지능 프로그래밍 대회
- 일시: 11. 30.(월) 15:00~17:00 · 장소: 미래관 2층 이룸
- 주어진 주제의 문제를 **문제 정의 → 기획·설계 → 바이브 코딩 구현 → 검토·개선** 으로 해결해요.
- 설계는 연구소에서, 구현은 **Canva AI**로! 마지막에 **HTML 코드 · 채팅 기록**을 제출해요.`,

  `# 📖 대회 규칙 (오픈북)
- 생성형 AI는 **학급 Canva AI만** 사용해요. (다른 AI 사용 금지)
- 인터넷 검색은 가능 — 참고한 자료는 **반드시 출처**를 적어요.
- AI 결과를 그대로 쓰지 말고, **확인하고 고친 이유**를 남겨요. (Human in the loop)
- 이름·전화번호 같은 **개인정보는 AI에 넣지 않아요.**`,

  `# 🧭 진행 순서 (100분)
1. 🔎 **문제 정의** — 누가 · 언제 · 무엇 때문에 불편한가
2. 📐 **기획·설계** — 핵심 기능 · 화면 · 수용 기준(성공 기준)
3. 🔥 **AI 검토** — AI 질문에 답하며 설계도 다듬기
4. 🎨 **Canva AI로 구현** — 설계서 붙여넣기 → 미리보기 확인 → 대화로 고치기
5. ✅ **제출** — HTML 코드 전체 · 채팅 기록 전체 → 감독 선생님 검사`,

  `# 🎨 Canva AI 사용법
- **canva.com/abc** 접속 → 구현 단계 화면에 나온 **사용자 이름·임시 비밀번호**로 로그인 → 새 비밀번호 설정
- Canva AI에서 **코드(Code)** 로 만들기 → 「세 파일 한 번에 복사」 내용을 붙여넣어 보내기
- 미리보기를 직접 눌러 확인하고, **작게·하나씩** 고쳐 달라고 요청해요.
- 왜 그렇게 고쳤는지가 **채팅 기록**에 남아요 → 심사 30점(AI 협업 과정)
- 완성하면 **코드 전체 · 채팅창 전체**를 복사해 제출해요. (게시 링크는 없어요)`,

  `# 📊 심사 기준 (100점)
- 문제 정의 20 · 기획 및 설계 20 · **AI 협업 과정 30** · 사용자 중심 구현 20 · 디지털·AI 윤리 10
- 구현 기술의 난이도(API·DB 등)는 심사하지 않아요.
- **문제 해결 과정과 AI 결과에 대한 비판적 검토**를 중심으로 심사해요.`,

  `# 📢 오늘의 주제: 배리어 프리
- 장애·나이·언어·상황 때문에 생기는 **'벽'** 을 찾아보세요.
- 누구를 위한 앱인가요? 그 사람은 지금 무엇이 불편한가요?
- **누구나 쉽고 편리하게** 쓸 수 있는 웹앱으로 해결해요.`,
];

// ── 학부모 연수(중원중 11/30) — 마음 교육: 부모·자녀 소통 + 사회정서 ──────────
export const SEED_REQUESTS_PARENT: SeedRequest[] = [
  { title: "😊 우리 아이 감정 날씨 일기", summary: "아이가 그날 기분을 날씨(☀️⛅🌧️⛈️)로 고르고 한 줄을 남기면, 부모는 한 주의 마음 흐름을 보며 대화를 시작할 수 있는 도구", difficulty: "growing" },
  { title: "🃏 저녁 식탁 가족 대화 카드", summary: "식탁에서 한 장씩 뽑아 가족이 함께 답하는 질문 카드. 아이 나이에 맞는 질문과 '오늘의 대화' 한 줄 기록", difficulty: "seedling" },
  { title: "💌 가족 칭찬·감사 릴레이", summary: "가족끼리 칭찬과 고마움을 쪽지로 주고받고, 한 달 동안 모인 마음을 함께 돌아보는 보드", difficulty: "seedling" },
  { title: "🗣️ '나 전달법' 대화 연습기", summary: "화가 날 때 하는 말을 '나 전달법(I-message)'으로 바꿔 보는 연습 도구 — 부모와 아이가 함께 써 보는 갈등 대화 연습", difficulty: "growing" },
  { title: "📱 우리 가족 디지털 사용 약속", summary: "스마트폰·게임 사용 약속을 가족이 함께 정하고, 지킨 날을 체크하며 서로 칭찬하는 도구", difficulty: "growing" },
  { title: "📖 마음 단어 사전", summary: "'짜증나' 하나로 끝내지 않고, 상황별로 내 마음에 꼭 맞는 감정 단어를 찾아 표현해 보는 사회정서 학습 도구", difficulty: "seedling" },
];

export const SEED_SLIDES_PARENT: string[] = [
  `# 👨‍👩‍👧 학부모도 이제 개발자!
- 오늘의 주제: **바이브코딩으로 마음 교육하기**
- 코드를 몰라도 괜찮아요. **말로 설명하면 AI가 만들어 주는** 시대예요.
- 오늘의 목표: **우리 가족 마음 교육 도구** 하나를 직접 만들어 공개 링크까지!`,

  `# 💬 바이브 코딩이란?
- 코드를 직접 쓰지 않고, AI에게 **자연어(우리말)로 요청해** 웹·앱을 만드는 방식이에요.
- 그런데 결과의 품질은 **무엇을, 누구를 위해 만들지 얼마나 잘 생각했는지**에 달려 있어요.
- 그래서 오늘은 **생각(설계) → 만들기** 순서로 가요.`,

  `# 🧭 오늘의 흐름 (2시간)
1. 입장 · 간단 설문 · 나의 가치관
2. 의뢰 고르기 — 우리 가족의 마음 고민
3. 의뢰 분석 → 설계도 → AI 검토
4. **ChatGPT 사이트 기능으로 만들기** → 저장(DB) → **퍼블리시(공개)**
5. 링크 제출 · 소감 나누기`,

  `# 🎖️ 입장하기
- 로그인 화면 → **이름으로 입장(연수)** → 이름(또는 별칭) 입력
- ⚠️ 같은 이름이면 같은 계정이 돼요. 겹치지 않게 적어 주세요.
- 다시 들어오면 하던 곳부터 이어서 할 수 있어요.`,

  `# 📋 의뢰 예시 — 마음 교육
- 😊 감정 날씨 일기 · 🃏 가족 대화 카드 · 💌 칭찬·감사 릴레이
- 🗣️ '나 전달법' 대화 연습기 · 📱 가족 디지털 사용 약속 · 📖 마음 단어 사전
- 우리 집만의 고민이 있다면 **'+ 의뢰 등록 요청'** 으로 올려 주세요!`,

  `# 🛡️ 안전하게 만들기
- 아이의 **실명·사진·학교·연락처**는 AI에 넣지 않아요.
- 마음 기록은 민감한 정보예요. **가족만 볼 수 있게** 만들어요(공개 범위 확인).
- AI가 만든 결과는 **그대로 믿지 말고** 한 번 더 확인해요.
- 걱정되는 마음 신호는 앱이 아니라 **선생님·전문가와 함께** 살펴요.`,

  `# 📐 설계도 → 🔥 AI 검토
- 누가 · 언제 · 무엇이 불편한지 → **꼭 필요한 기능** · 화면 · 성공 기준
- AI 코치의 날카로운 질문에 답하며 **설계도를 다듬어요**.
- 설계가 구체적일수록 결과가 좋아져요.`,

  `# ⚡ ChatGPT 사이트 기능으로 만들기
- 코딩 단계의 3탭(**가치관 · 설계서 · 프롬프트**)을 복사하거나 내려받아요.
- ChatGPT의 **사이트(웹앱) 만들기** 기능에 넣고 프롬프트를 보내요.
- 미리보기를 보며 "글씨 크게", "저장되게 해줘"처럼 **대화하듯** 고쳐요.
- 필요하면 **데이터 저장(DB)** 을 붙이고, 마지막에 **퍼블리시(공개)** 해 링크를 받아요.`,

  `# 🚀 제출 · 나눔
- **퍼블리시한 공개 링크**와 한 줄 소개를 제출해요.
- 오늘 만든 도구로 **아이와 무엇을 해 보고 싶은지** 소감을 남겨 주세요.`,
];

// lab(학생용/연수용/대회)에 맞는 시드 선택 — 기수·대회 전용 시드가 있으면 우선.
const COHORT_SEED_REQUESTS: Record<string, SeedRequest[]> = {
  training5: SEED_REQUESTS_TRAINING_5,
  [CONTEST_LAB_ID]: SEED_REQUESTS_CONTEST,
  parent1: SEED_REQUESTS_PARENT,
};
const COHORT_SEED_SLIDES: Record<string, string[]> = {
  training5: SEED_SLIDES_TRAINING_5,
  [CONTEST_LAB_ID]: SEED_SLIDES_CONTEST,
  parent1: SEED_SLIDES_PARENT,
};
export function seedRequestsForLab(sessionCode: string): SeedRequest[] {
  if (COHORT_SEED_REQUESTS[sessionCode]) return COHORT_SEED_REQUESTS[sessionCode];
  return isTrainingLab(sessionCode) ? SEED_REQUESTS_TRAINING : SEED_REQUESTS;
}
export function seedSlidesForLab(sessionCode: string) {
  if (COHORT_SEED_SLIDES[sessionCode]) return COHORT_SEED_SLIDES[sessionCode];
  if (!isTrainingLab(sessionCode)) return SEED_SLIDES;
  const track = trainingTrack(sessionCode);
  if (track === "dev") return SEED_SLIDES_TRAINING_DEV;
  if (track === "lovable") return SEED_SLIDES_TRAINING_LOVABLE;
  return SEED_SLIDES_TRAINING_SIMPLE;
}

// 플로우·스키마·태스크 설계 도구를 숨길 세션(대회 학생·학부모 연수: 수준상 어려움)
// 학부모 연수는 태스크만 다시 노출(DesignDiagrams 안에서 플로우·스키마 탭을 숨김).
export function hidesDesignDiagrams(sessionCode: string): boolean {
  return isContestLab(sessionCode);
}
