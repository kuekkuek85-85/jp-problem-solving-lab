import type { ProjectDoc, StudentDoc } from "./types";

// 참가자의 '나의 가치관(harness)'을 AGENTS.md(에이전트 지침 파일)로. Lovable·Codex·Claude Code 등이 읽는다.
export function buildAgentsMd(student: StudentDoc): string {
  const h = student.harness?.trim() || "(아직 '나의 가치관'을 적지 않았어요. 작업 화면 상단 「🧭 나의 가치관」에서 적을 수 있어요.)";
  return `# AGENTS.md — 나의 가치관(개발 원칙)

> AI가 이 프로젝트를 도울 때 항상 지킬 원칙입니다. (Lovable·Codex·Claude Code 등이 이 파일을 참고합니다.)

${h}
`;
}

// 의뢰 분석 + 설계도(PRD) + 수용 기준 + 플로우 다이어그램을 하나의 spec.md로.
// simple = 교내 대회(Canva AI): AI 기능·성공 기준·수용 기준·윤리·플로우 없이 핵심 설계만.
export function buildSpecMd(project: ProjectDoc, opts: { simple?: boolean } = {}): string {
  const { analyze, prd, requestTitle, flowMermaid } = project;
  if (opts.simple) {
    const coreS = prd.coreFeatures.filter(Boolean).map((f, i) => `  ${i + 1}. ${f}`).join("\n") || "  (미작성)";
    return `# spec.md — ${requestTitle}

## 1. 문제 정의 (의뢰 분석)
- 누가: ${analyze.who || "-"}
- 언제: ${analyze.when || "-"}
- 무엇 때문에: ${analyze.what || "-"}
- 해결되면 좋은 점: ${analyze.benefit || "-"}

## 2. 설계도
- 한 줄 소개: ${prd.oneLiner || "-"}
- 사용자: ${prd.usersNote || "-"}
- 꼭 필요한 기능:
${coreS}
- 있으면 좋은 기능: ${prd.niceToHave || "-"}
- 화면 묘사: ${prd.screen || "-"}
- 저장할 정보: ${prd.dataToStore || "-"} (저장이 필요하면 Canva 시트를 활용해서 저장)
`;
  }
  const core = prd.coreFeatures.filter(Boolean).map((f, i) => `  ${i + 1}. ${f}`).join("\n") || "  (미작성)";
  const accept = (prd.acceptanceCriteria ?? "")
    .split("\n")
    .map((s) => s.replace(/^[\s\-·•*]+/, "").trim())
    .filter(Boolean)
    .map((s) => `- [ ] ${s}`)
    .join("\n") || "- (미작성)";
  // 플로우를 만들지 않았으면(학부모 연수처럼 숨긴 경우 포함) 섹션 자체를 뺀다.
  const flowSection = flowMermaid?.trim() ? "\n\n## 3. 플로우 다이어그램\n```mermaid\n" + flowMermaid.trim() + "\n```" : "";
  const schemaSection = project.schemaMermaid?.trim()
    ? `\n\n## 4. 데이터 스키마 (DB 설계)\n\`\`\`mermaid\n${project.schemaMermaid.trim()}\n\`\`\``
    : "";
  const tasks = project.tasks ?? [];
  const taskSection = tasks.length
    ? "\n\n## 5. 구현 태스크 (순서대로 · 각 태스크: 구현 → 1차 자가점검 → 2차 인간 점검)\n" +
      tasks
        .map((t, i) => {
          const checks = (t.checks ?? []).map((c) => `   - [ ] ${c}`).join("\n");
          return `${i + 1}. **${t.title}** — ${t.detail}${checks ? `\n   검증 기준:\n${checks}` : ""}`;
        })
        .join("\n")
    : "";

  return `# spec.md — ${requestTitle}

## 1. 문제 정의 (의뢰 분석)
- 누가: ${analyze.who || "-"}
- 언제: ${analyze.when || "-"}
- 무엇 때문에: ${analyze.what || "-"}
- 해결되면 좋은 점: ${analyze.benefit || "-"}

## 2. 설계도 (PRD)
- 한 줄 소개: ${prd.oneLiner || "-"}
- 사용자: ${prd.usersNote || "-"}
- 꼭 필요한 기능:
${core}
- 있으면 좋은 기능: ${prd.niceToHave || "-"}
- AI 기능: ${prd.aiFeature?.needed === "yes" ? prd.aiFeature.description : "없음"}
- 화면 구성: ${prd.screen || "-"}
- 저장할 정보: ${prd.dataToStore || "-"}
- 성공 기준: ${prd.successMetric || "-"}

### 수용 기준 (완성 판단 체크리스트)
${accept}

### 지켜야 할 것 (윤리)
- 🔒 개인정보: ${prd.ethicsCheck?.privacy.note || "-"}
- ©️ 저작권: ${prd.ethicsCheck?.copyright.note || "-"}
- 🤝 공정성: ${prd.ethicsCheck?.fairness.note || "-"}${flowSection}${schemaSection}${taskSection}
`;
}

export type PromptMode = "single" | "app";

// 구현 프롬프트. single = 하나의 통합 HTML 파일 / app = 편하게 구현 + 제출용 단일 HTML 별도 생성.
// 공통: '구현 태스크'를 순서대로 하나씩 — 구현 → 1차 자가점검 → 2차 인간 점검 요청 후 멈춤 → 다음 태스크(순환 사이클).
export type PromptPace = "stepwise" | "oneshot";
export interface PromptOptions {
  pace?: PromptPace; // stepwise = 태스크마다 멈추고 2차 확인 / oneshot = 한 번에 구현 후 태스크별 자가점검 보고
  useDesignSystem?: boolean; // 디자인 시스템을 미리 불러온 경우에만 [디자인] 지시 포함
}

// 교내 대회(Canva AI)용 프롬프트 하나 — 위에 설계서, 아래에 구현 지시(가치관·태스크·수용 기준 없음).
export function buildContestPrompt(project: ProjectDoc): string {
  const target = project.prd.oneLiner?.trim() || project.requestTitle;
  return `${buildSpecMd(project, { simple: true }).replace(/^# spec\.md — /, "# 설계서 — ")}
---

# 구현 요청

위의 **설계서**를 바탕으로 **${target}** 웹앱을 만들어줘.

- '꼭 필요한 기능' 1순위부터 차례로 넣고, '화면 묘사'대로 화면을 구성해줘.
- 하나의 HTML 파일로 동작하게 만들어줘. (CSS·JavaScript 포함)
- 누구나 쉽게 쓸 수 있게: 큰 글자와 버튼, 충분한 색 대비, 쉬운 말.
- 데이터를 저장해야 하면 **Canva 시트**를 활용해서 저장해줘.
- 실제로 구현이 불가능한 기능(센서·외부 서비스 연결 등)은 **시뮬레이션**으로 만들어줘. (예시 데이터로 동작하는 모습을 보여주기)
- 이름·전화번호 같은 개인정보는 넣지 마.
- 다 만들면 무엇을 만들었는지, 내가 직접 확인해 볼 점은 무엇인지 쉽게 알려줘.`;
}

export function buildCodingPrompt(project: ProjectDoc, mode: PromptMode, opts: PromptOptions = {}): string {
  const pace = opts.pace ?? "stepwise";
  const target = project.prd.oneLiner?.trim() || project.requestTitle;
  const tasks = project.tasks ?? [];
  const taskList = tasks.length
    ? tasks
        .map((t, i) => {
          const checks = (t.checks ?? []).map((c) => `   - [ ] ${c}`).join("\n");
          return `${i + 1}. ${t.title} — ${t.detail}${checks ? `\n   검증 기준:\n${checks}` : ""}`;
        })
        .join("\n")
    : "(spec.md의 '구현 태스크'를 순서대로 따른다)";

  const designLine = `[디자인] 미리 불러온 **디자인 시스템**(getdesign.md에서 고른 스타일)을 전체 화면에 일관되게 적용할 것. 색·타이포·간격·컴포넌트 스타일을 디자인 시스템에 맞춘다. (디자인 시스템이 없으면 깔끔하고 일관된 디자인으로.)`;
  const design = opts.useDesignSystem ? `${designLine}\n\n` : "";

  const cycle = pace === "oneshot"
    ? `아래 **구현 태스크를 순서대로 모두 구현**해줘.
구현이 끝나면 태스크별로 **1차 자가점검** — 각 태스크의 **검증 기준을 하나씩 전부** 확인해 통과 여부를 체크리스트로 보고한다.
그 다음 내가 **2차 점검(사람 확인)** 을 하고 고칠 부분을 알려줄게.

[구현 태스크]
${taskList}`
    : `아래 **구현 태스크를 순서대로 하나씩** 진행하자. 한 번에 전부 만들지 말 것.
각 태스크마다:
① 그 태스크만 구현한다.
② 스스로 **1차 자가점검** — 그 태스크의 **검증 기준을 하나씩 전부** 확인하고, 각 항목의 통과 여부를 체크리스트로 알려준다.
③ 나에게 **2차 점검(사람 확인)** 을 요청하고 멈춘다. 내가 "다음"이라고 하면 다음 태스크로 넘어간다.

[구현 태스크]
${taskList}`;

  if (mode === "single") {
    return `# 구현 요청

함께 제공한 **AGENTS.md**(지킬 원칙)와 **spec.md**(기획·설계·플로우·스키마·구현 태스크)를 기반으로 **${target}**을(를) 만들어줘.

${design}${cycle}

[최종 산출물] 모든 태스크가 끝나면 **하나의 통합 HTML 파일(index.html)** 로 정리한다. (외부 서버 없이 그 파일 하나만으로 동작, CSS·JS 인라인)
AGENTS.md의 원칙을 지키고, spec.md의 '수용 기준'을 모두 충족할 것.`;
  }
  return `# 구현 요청

함께 제공한 **AGENTS.md**(지킬 원칙)와 **spec.md**(기획·설계·플로우·스키마·구현 태스크)를 기반으로 **${target}**을(를) 만들어줘.

${design}${cycle}

[마무리] 모든 태스크가 끝나면, 발표·제출용으로 핵심 화면을 담은 **단일 HTML 파일(index.html)** 도 별도로 만들어줘. (외부 서버 없이 그 파일만으로 동작)
AGENTS.md의 원칙을 지키고, spec.md의 '수용 기준'을 충족할 것.`;
}
