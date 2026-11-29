// 장평 문제해결연구소 — 공용 타입 정의 (PRD 섹션 5 데이터 모델 기준)

export type Level = "seedling" | "growing" | "sharing"; // 🌱새싹 🌿성장 🌳나눔

export type Stage =
  | "onboarding" // 0
  | "board" // 0.5
  | "lecture" // 1
  | "analyze" // 2
  | "prd" // 3
  | "grillme" // 4
  | "coding" // 5
  | "submit" // 6
  | "gallery" // 7
  | "closing"; // 8

export const STAGE_ORDER: Stage[] = [
  "onboarding",
  "board",
  "lecture",
  "analyze",
  "prd",
  "grillme",
  "coding",
  "submit",
  "gallery",
  "closing",
];

export const STAGE_LABELS: Record<Stage, string> = {
  onboarding: "연구원 등록",
  board: "의뢰 게시판",
  lecture: "브리핑",
  analyze: "의뢰 분석",
  prd: "설계도 작성",
  grillme: "AI 검토",
  coding: "바이브 코딩",
  submit: "해결안 제출",
  gallery: "해결 보고회",
  closing: "수료·성찰",
};

export const LEVEL_LABELS: Record<Level, { emoji: string; name: string; tagline: string }> = {
  seedling: { emoji: "🌱", name: "새싹", tagline: "차근차근 함께 가요" },
  growing: { emoji: "🌿", name: "성장", tagline: "스스로 도전해요" },
  sharing: { emoji: "🌳", name: "나눔", tagline: "더 깊이 + 친구와 나눠요" },
};

export type TrafficLight = "red" | "yellow" | "green" | null;

export type Badge = "ready" | "helper" | "challenger";

export interface Slide {
  index: number;
  markdown: string;
  imageUrl?: string;
}

export interface SessionDoc {
  createdAt: number;
  teacherPinHash: string;
  currentStage: Stage;
  currentSlideIndex: number;
  lectureMode: boolean;
  presentingSubmissionId?: string | null;
  slides: Slide[];
  aiEnabled?: boolean; // 대회: 교사가 끄면 플랫폼 AI(바이브 코딩 스튜디오) 호출 중단(긴급 중지)
}

export type RequestDifficulty = Level;
export type RequestSource = "official" | "student";
export type RequestStatus = "in_progress"; // P2: "open" | "in_progress" | "done"
export type ApprovalStatus = "approved" | "pending" | "rejected";

export interface RequestDoc {
  id: string;
  title: string;
  summary: string;
  difficulty: RequestDifficulty;
  source: RequestSource;
  status: RequestStatus;
  approvalStatus: ApprovalStatus;
  proposedByStudentId?: string | null;
  proposedByStudentName?: string | null;
  rejectReason?: string | null;
  activeSolverIds: string[];
  submissionCount: number;
  createdAt: number;
  // true이면 단계(분석·설계도·AI 검토·코딩)를 생략하고 산출물만 내는 간단 제출 의뢰(예: 축제 부스).
  directSubmit?: boolean;
}

export interface DiagnosticAnswers {
  answers: number[]; // 5개 문항 점수(0~2)
  score: number;
}

// 교사 연수 참가자(이름 로그인)용 사전 설문
export interface TrainingSurvey {
  subject?: string; // 담당 교과
  tools: string[]; // 사용해 본 도구(복수)
  toolsOther: string; // 기타(주관식)
  paidTools?: string; // 실제 유료로 구독 중인 도구(주관식, 여러 개 — 예: ChatGPT, Claude, Gemini)
  vibeExperience: "yes" | "no"; // 바이브 코딩 경험
  vibeApps: string; // 만들어 본 앱(있다일 때, 콤마 구분)
  workIdea: string; // 오늘 만들고 싶은 업무 아이디어
  antiOutsourcing: string; // 사고의 외주화 방지 노력(선택) — 학부모: 자녀 AI 사용 관련 걱정·궁금한 점
  aiUsage?: "none" | "sometimes" | "often"; // 학부모: 평소 생성형 AI 사용 정도
  submittedAt: number;
}

export interface EthicsPledge {
  checkedAll: boolean;
  pledgedAt: number | null;
}

export interface StudentDoc {
  studentId: string; // 5자리 학번, doc id
  name: string;
  studentNo: string;
  grade: number;
  class: number;
  number: number;
  joinedAt: number;
  lastActiveAt: number;
  level: Level;
  diagnostic: DiagnosticAnswers | null;
  trainingSurvey?: TrainingSurvey | null; // 교사 연수 참가자 사전 설문(이름 로그인 시)
  ethicsPledge: EthicsPledge;
  trafficLight: TrafficLight;
  stamps: number[]; // 1..5
  badges: Badge[];
  activeRequestId: string | null;
  activeProjectId: string | null;
  activeStep: ProjectStep | null; // 현재 활성 프로젝트 진행 단계(교사 로스터 상황 표시용 비정규화)
  helperModeOn?: boolean;
  editMode?: boolean; // 제출 완료 해결안을 다시 열어 설계도·산출물을 수정 중일 때
  instructorFeedback?: { text: string; sentAt: number } | null; // 교사 연수: 강사(이승엽)가 보낸 피드백
  harness?: string; // 교사 연수(SDD): 각자 적는 '나의 개발 원칙(하네스)'
}

export interface AnalyzeData {
  who: string;
  when: string;
  what: string;
  benefit: string;
}

export interface EthicsCheckItem {
  checked: boolean;
  note: string;
}

export interface PrdData {
  problem: string; // 2단계 자동 불러오기
  oneLiner: string;
  users: string[];
  usersNote: string;
  coreFeatures: string[]; // 최대 3개, 순위
  niceToHave: string;
  aiFeature: { needed: "yes" | "no" | ""; description: string };
  screen: string;
  screenImageUrl?: string;
  dataToStore: string;
  successMetric: string;
  acceptanceCriteria?: string; // 수용 기준(검증 가능한 체크리스트) — 한 줄에 하나. 제출 전 자가 + 동료/강사 2차 검토에 사용.
  ethicsCheck: {
    privacy: EthicsCheckItem;
    copyright: EthicsCheckItem;
    fairness: EthicsCheckItem;
  };
}

export type GrillmeQuestionType = "feature" | "data" | "ethics";

export interface GrillmeQuestion {
  text: string;
  type: GrillmeQuestionType;
}

export interface GrillmeData {
  questions: GrillmeQuestion[];
  answers: string[];
  callCount: number;
}

export interface SubmissionData {
  url: string;
  html: string | null; // 학생이 URL 대신 업로드한 HTML 파일 내용(있으면 바로 렌더링)
  htmlFileName: string | null;
  oneLiner: string;
  usage?: string | null; // 간단 제출(축제 부스): 사용법 설명
  etc?: string | null; // 간단 제출: 기타 메모
  slidesHtml: string | null;
  submittedAt: number | null;
  sources?: string | null; // 대회: 참고 자료·출처(디지털·AI 윤리 심사)
  reviewNote?: string | null; // 대회: AI 결과를 검토·개선한 내용 요약
  chatLog?: string | null; // 대회(Canva AI): (예전 방식) 채팅 기록 — 지금은 chatLogs 저장소에 분리 저장
  chatLogLength?: number | null; // 대회(Canva AI): 채팅 기록 글자 수(본문은 서버 전용 chatLogs)
  contestReview?: string | null; // 대회: 오늘 대회 후기
}

export interface DeepDiveData {
  suggestions: string[];
  chosen: string | null;
  completed: boolean;
}

export type ProjectStep = "analyze" | "prd" | "grillme" | "coding" | "submit" | "done";

export interface ProjectDoc {
  id: string;
  requestId: string;
  requestTitle: string;
  startedAt: number;
  completedAt: number | null;
  currentStep: ProjectStep;
  analyze: AnalyzeData;
  prd: PrdData;
  prdHints: Record<string, number>;
  grillme: GrillmeData;
  codingNotes: string;
  codingFirstDone: boolean;
  submission: SubmissionData;
  deepDive: DeepDiveData;
  flowMermaid?: string; // 기획서 기반 자동 생성한 플로우 다이어그램(Mermaid flowchart 코드)
  schemaMermaid?: string; // '저장할 정보'가 있을 때 자동 생성한 데이터 스키마(Mermaid erDiagram 코드)
  tasks?: ImplTask[]; // 설계를 기반으로 AI가 쪼갠 구현 태스크(순서대로). 러버블 순환 사이클·프롬프트에 사용.
  // 대회: 플랫폼 안 바이브 코딩 스튜디오(모든 프롬프트·응답은 하위 컬렉션 vibeLog 에 저장)
  vibeCurrentId?: string | null; // 지금 고른(되돌린) 버전 id
  vibeCurrentHtml?: string | null; // 그 버전의 HTML(제출 화면 기본값)
  vibeCount?: number; // 스튜디오 요청 횟수
}

// 대회 바이브 코딩 스튜디오의 한 번의 요청(프롬프트 → AI 응답 → 학생 검토)
export interface VibeLogDoc {
  id: string;
  n: number; // 몇 번째 요청인지(1부터)
  prompt: string;
  explanation: string;
  html: string;
  baseVersionId: string | null; // 어떤 버전을 바탕으로 고쳤는지
  provider: string;
  model: string;
  inputTokens?: number;
  outputTokens?: number;
  createdAt: number;
  review?: string; // 학생이 적은 '확인한 것·고친 이유'(AI 협업 과정 심사 근거)
  reviewedAt?: number | null;
}

// 대회 심사: 심사위원 1명이 작품 1개에 매긴 점수
export interface ContestScoreDoc {
  projectId: string;
  studentId: string;
  judge: string;
  levels: Record<string, "high" | "mid" | "low">; // 기준 id -> 상/중/하
  total: number;
  comment: string;
  updatedAt: number;
}

// AI가 설계도를 분석해 쪼갠 '구현 태스크' 하나. 순서대로 구현 → 1차 자가점검 → 2차 인간 점검 사이클에 사용.
export interface ImplTask {
  id: string; // t1, t2, ...
  title: string; // 짧은 제목
  detail: string; // 무엇을 구현하는지(한두 문장)
  checks: string[]; // 이 태스크의 검증 기준(체크리스트) — 1차 자가점검·2차 인간 점검에 공통 사용
}

// 해결 보고회(갤러리) 조회용 평면화된 제출물 요약 문서
export interface SubmissionSummaryDoc {
  projectId: string;
  requestId: string;
  requestTitle: string;
  studentId: string;
  studentName: string;
  level: Level;
  oneLiner: string;
  url: string;
  html: string | null;
  htmlFileName: string | null;
  usage?: string | null;
  etc?: string | null;
  acceptanceCriteria?: string | null; // 설계 단계에서 정한 수용 기준(동료·강사 2차 검토용)
  sources?: string | null; // 대회: 참고 자료·출처
  reviewNote?: string | null; // 대회: 검토·개선 요약
  chatLog?: string | null; // 대회(Canva AI): (예전 방식) 채팅 기록
  chatLogLength?: number | null; // 대회(Canva AI): 채팅 기록 글자 수
  contestReview?: string | null; // 대회: 오늘 대회 후기
  vibeCount?: number | null; // 대회: 스튜디오 요청 횟수
  slidesHtml: string | null;
  badges: Badge[];
  submittedAt: number;
}

export type HelpCategory = "design" | "build" | "debug" | "etc";
export type HelpStatus = "open" | "claimed" | "resolved";

export interface HelpRequestDoc {
  id: string;
  requesterId: string;
  requesterName: string;
  stage: Stage;
  category: HelpCategory;
  memo: string;
  status: HelpStatus;
  helperId: string | null;
  helperName: string | null;
  createdAt: number;
  resolvedAt: number | null;
  confirmedHelpful: boolean | null;
}

export interface ReactionDoc {
  id: string;
  targetProjectId: string;
  fromName: string;
  emoji?: string;
  comment?: string;
  // 교사 연수 동료 검토용(reactions 재사용)
  kind?: "peer";
  reviewerId?: string;
  good?: string;
  improve?: string;
  createdAt: number;
}

// 발표회(해결 보고회) 동기화 상태 — sessions/{lab}/meta/presentation 단일 문서
export interface PresentationState {
  activeSubmissionId: string | null; // 발표 중인 제출물(projectId), null이면 발표 없음
  slideIndex: number;
  presenterName: string | null;
  updatedAt: number;
}

export interface ReflectionDoc {
  studentId: string;
  proud: string;
  hard: string;
  aiLiteracy: string;
  next: string;
  submittedAt: number;
}
