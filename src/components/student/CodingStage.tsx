"use client";

import { useEffect, useState } from "react";
import { CONTEST_CANVA_LOGIN_URL, isContestLab, isTrainingLab, trainingTrack } from "@/lib/constants";
import { advanceProject } from "@/lib/actions";
import { buildAgentsMd, buildSpecMd, buildCodingPrompt, buildContestPrompt, type PromptMode, type PromptPace } from "@/lib/spec-export";
import type { ProjectDoc, StudentDoc } from "@/lib/types";
import { Button, Card, Textarea } from "@/components/ui";
import { StampCelebration } from "./StampCelebration";

type TabKey = "agents" | "spec" | "prompt";

const TABS: { key: TabKey; label: string; file: string }[] = [
  { key: "agents", label: "🧭 가치관", file: "AGENTS.md" },
  { key: "spec", label: "📄 설계서", file: "spec.md" },
  { key: "prompt", label: "⌨️ 프롬프트", file: "prompt.txt" },
];

function downloadText(filename: string, content: string) {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function CodingStage({
  sessionCode,
  student,
  project,
}: {
  sessionCode: string;
  student: StudentDoc;
  project: ProjectDoc;
}) {
  const lovable = isTrainingLab(sessionCode) && trainingTrack(sessionCode) === "lovable";
  // ChatGPT 사이트 기능(학부모 연수): 앱 빌더처럼 편하게 구현 + 퍼블리시 → '편하게 구현 + 제출용 HTML 별도'가 기본.
  const chatgptSite = isTrainingLab(sessionCode) && trainingTrack(sessionCode) === "chatgpt";
  const appLike = lovable || chatgptSite;
  // 교내 대회: 외부 Canva AI(학급 Pro)로 구현 — 한 파일 HTML, 한 번에 구현.
  const contest = isContestLab(sessionCode);

  // 대회는 가치관·설계서 탭 없이 "프롬프트 하나(설계서 + 구현 지시)"만.
  const [tab, setTab] = useState<TabKey>(contest ? "prompt" : "agents");
  // 러버블은 앱(멀티파일) 구조라 '편하게 구현 + 제출용 HTML 별도'(app)를, 그 외는 '단일 통합 HTML'(single)을 기본값으로.
  // 학부모 연수(ChatGPT 사이트)는 '하나의 통합 HTML' + '태스크마다 멈추고 확인'으로 고정(선택 UI 없음).
  const fixedPrompt = chatgptSite;
  const [promptMode, setPromptMode] = useState<PromptMode>(appLike && !fixedPrompt ? "app" : "single");

  // 세 파일 내용(편집 가능). 설계 데이터로부터 최초 1회 생성.
  const [agentsText, setAgentsText] = useState(() => buildAgentsMd(student));
  const [specText, setSpecText] = useState(() => buildSpecMd(project, { simple: contest }));
  // 진행 방식: 러버블은 태스크마다 멈추고 확인(stepwise), 그 외(시간이 짧은 연수 등)는 한 번에 구현 후 태스크별 점검 보고(oneshot).
  const [pace, setPace] = useState<PromptPace>(lovable || fixedPrompt ? "stepwise" : "oneshot");
  // 디자인 시스템을 미리 불러온 경우에만 [디자인] 지시를 넣는다.
  const [useDesignSystem, setUseDesignSystem] = useState(false);
  const [promptText, setPromptText] = useState(() =>
    contest ? buildContestPrompt(project) : buildCodingPrompt(project, appLike && !fixedPrompt ? "app" : "single", { pace: lovable || fixedPrompt ? "stepwise" : "oneshot", useDesignSystem: false })
  );

  const [copied, setCopied] = useState(false);
  const [copiedKey, setCopiedKey] = useState<"" | "user" | "pw">("");
  // Canva 임시 계정(교사가 등록한 명단에서 내 학번·이름으로 조회). undefined = 불러오는 중, null = 명단에 없음.
  const [canva, setCanva] = useState<{ username: string; password: string } | null | undefined>(contest ? undefined : null);
  const [canvaReason, setCanvaReason] = useState("");
  useEffect(() => {
    if (!contest) return;
    let alive = true;
    fetch("/api/contest/canva-account", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionCode, studentId: student.studentId }),
    })
      .then((r) => r.json())
      .then((d) => {
        if (!alive) return;
        setCanva(d.ok && d.found ? { username: d.username, password: d.password } : null);
        setCanvaReason(
          d.found && d.noMismatch
            ? `명단의 학번은 ${d.noMismatch}인데 ${student.studentNo || student.studentId}(으)로 입장했어요. 감독 선생님께 알려 주세요.`
            : d.reason === "name_mismatch"
            ? `학번 ${d.no} 명단의 이름과 입장할 때 쓴 이름(${student.name})이 달라요.`
            : d.reason === "no_account"
            ? `학번 ${d.no}이(가) Canva 계정 명단에 없어요.`
            : ""
        );
      })
      .catch(() => alive && setCanva(null));
    return () => {
      alive = false;
    };
  }, [contest, sessionCode, student.studentId, student.name, student.studentNo]);

  // Canva AI 채팅에는 파일 대신 한 번에 붙여넣기 — 세 파일을 하나로 묶어 복사.
  async function copyValue(key: "user" | "pw", value: string) {
    await navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(""), 2000);
  }
  const [celebrate, setCelebrate] = useState(false);

  const current = { agents: agentsText, spec: specText, prompt: promptText }[tab];
  const setCurrent = { agents: setAgentsText, spec: setSpecText, prompt: setPromptText }[tab];
  const currentFile = TABS.find((t) => t.key === tab)!.file;

  function rebuildPrompt(next: { mode?: PromptMode; pace?: PromptPace; useDesignSystem?: boolean }) {
    const m = next.mode ?? promptMode;
    const p = next.pace ?? pace;
    const d = next.useDesignSystem ?? useDesignSystem;
    setPromptMode(m);
    setPace(p);
    setUseDesignSystem(d);
    setPromptText(buildCodingPrompt(project, m, { pace: p, useDesignSystem: d }));
  }
  function selectPromptMode(mode: PromptMode) {
    rebuildPrompt({ mode });
  }

  // 현재 탭을 최신 설계 데이터 기준으로 다시 생성(편집 내용은 덮어씀).
  function regenerate() {
    if (tab === "agents") setAgentsText(buildAgentsMd(student));
    else if (tab === "spec") setSpecText(buildSpecMd(project, { simple: contest }));
    else setPromptText(contest ? buildContestPrompt(project) : buildCodingPrompt(project, promptMode, { pace, useDesignSystem }));
  }

  async function copyCurrent() {
    await navigator.clipboard.writeText(current);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function markFirstDone() {
    await advanceProject({
      sessionCode,
      studentId: student.studentId,
      projectId: project.id,
      stamp: 4,
      nextStep: "submit",
      projectFields: { codingFirstDone: true },
    });
    setCelebrate(true);
  }

  // 이미 1차 완성한 뒤 '← 이전 단계'로 돌아온 경우: 축하 없이 바로 제출 단계로 다시 이동.
  async function goToSubmit() {
    await advanceProject({
      sessionCode,
      studentId: student.studentId,
      projectId: project.id,
      stamp: 4,
      nextStep: "submit",
      projectFields: { codingFirstDone: true },
    });
  }

  return (
    <main className="mx-auto max-w-3xl px-4 py-6">
      {contest && (
        <Card className="mb-4 border-violet-200 bg-violet-50">
          <h2 className="mb-2 text-lg font-black text-violet-900">🎨 오늘은 Canva AI로 만들어요</h2>
          <ol className="space-y-2.5 text-sm text-slate-700">
            <li>
              <b>1. Canva 로그인</b> —{" "}
              <a href={CONTEST_CANVA_LOGIN_URL} target="_blank" rel="noopener noreferrer" className="font-bold text-violet-700 underline">
                canva.com/abc 열기 ↗
              </a>{" "}
              → 아래 <b>사용자 이름</b>과 <b>임시 비밀번호</b>를 넣고 → <b>새 비밀번호</b>로 바꿔요.
              <div className="mt-1.5 space-y-1.5 rounded-lg bg-white px-3 py-2 text-sm">
                {canva === undefined ? (
                  <p className="text-xs text-slate-400">내 계정을 불러오는 중…</p>
                ) : canva === null ? (
                  <p className="text-xs font-bold text-amber-700">
                    명단에서 내 계정을 찾지 못했어요. 감독 선생님께 손을 들어 알려 주세요.
                    {canvaReason && <span className="mt-0.5 block font-normal text-slate-500">({canvaReason})</span>}
                  </p>
                ) : (
                  <>
                    {([
                      ["user", "사용자 이름(ID)", canva.username],
                      ["pw", "임시 비밀번호(PW)", canva.password],
                    ] as const).map(([key, label, value]) => (
                      <div key={key} className="flex flex-wrap items-center gap-2">
                        <span className="w-32 text-xs text-slate-500">{label}</span>
                        <code className="rounded bg-slate-100 px-2 py-0.5 text-base font-bold tracking-wide text-slate-900">{value}</code>
                        <button type="button" onClick={() => copyValue(key, value)} className="rounded-md bg-violet-600 px-2.5 py-1 text-xs font-bold text-white">
                          {copiedKey === key ? "복사됨 ✅" : "복사"}
                        </button>
                      </div>
                    ))}
                    {canvaReason && <p className="text-[11px] font-bold text-amber-700">⚠️ {canvaReason}</p>}
                    <p className="text-[11px] text-slate-400">새 비밀번호는 잊지 않게 꼭 기억해 두세요. 이미 바꿨다면 새 비밀번호로 로그인해요.</p>
                  </>
                )}
              </div>
            </li>
            <li>
              <b>2. 프롬프트 넘기기</b> — Canva AI에서 <b>코드(Code)</b>로 만들기를 고르고, 아래 <b>구현 프롬프트</b>의 「📋 복사하기」를 눌러 채팅창에 붙여넣고 보내요. (설계서가 함께 들어 있어요. 먼저 고쳐도 돼요)
            </li>
            <li>
              <b>3. 대화로 고치기</b> — 미리보기를 직접 눌러 보며 &quot;이 부분은 이렇게 바꿔줘&quot;처럼 하나씩 요청해요. 오류가 보이면 그 오류 문구를 그대로 붙여넣고 고쳐 달라고 해요.
              AI가 만든 결과는 꼭 내가 확인하고 고쳐요(심사 ‘AI 협업 과정’).
            </li>
            <li>
              <b>4. 제출 준비</b> — 완성되면 ① <b>코드 전체</b>와 ② <b>Canva AI 채팅창 전체</b>를 복사해 제출 단계에 붙여넣어요. (게시 링크는 필요 없어요)
            </li>
          </ol>
          <div className="mt-3 rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-slate-700">
            <p className="mb-1.5 font-black text-amber-800">⚠️ 주의사항</p>
            <ul className="list-disc space-y-1.5 pl-5">
              <li>
                실제로 <b>구현이 불가능한 기능</b>(센서, 외부 서비스 연결 등)은 <b>시뮬레이션</b>으로 만들어 달라고 하세요. (예시 데이터로 동작하는 모습 보여주기)
              </li>
              <li>
                <b>대화창이 너무 길어지면</b>: 지금 코드를 전체 복사 → <b>새 대화창</b>을 열고 붙여넣은 뒤,
                <span className="mx-1 rounded bg-white px-1.5 py-0.5 font-bold text-slate-900">&quot;이 코드를 기반으로 웹 사이트를 제작해줘.&quot;</span>
                로 시작해서 다시 진행하세요. (앞 대화창의 채팅 기록도 제출해야 하니 따로 복사해 두세요)
              </li>
              <li>
                <b>데이터를 저장해야 할 때</b>는 <b>Canva 시트</b>를 활용해서 저장해 달라고 하세요.
              </li>
            </ul>
          </div>
        </Card>
      )}
      <Card>
        <h2 className="mb-1 text-lg font-black">{contest ? "구현 프롬프트" : "바이브 코딩 — 설계서 넘기기"}</h2>
        {contest ? (
          <p className="mb-4 text-sm text-slate-500">
            위쪽에 <b>내 설계서</b>, 아래쪽에 <b>구현 요청</b>이 하나로 묶여 있어요. 확인·수정한 뒤 통째로 Canva AI에 넘기면 돼요.
          </p>
        ) : (
        <p className="mb-4 text-sm text-slate-500">
          설계한 내용을 <b>3개의 파일</b>로 정리했어요. 내용을 확인·수정한 뒤, AI 도구에 그대로 넘겨 구현하면 됩니다.
          <br />
          <span className="text-xs text-slate-400">
            ① 가치관(AGENTS.md) = 지킬 원칙 · ② 설계서(spec.md) = 기획·설계·플로우 · ③ 프롬프트 = 구현 지시
          </span>
        </p>
        )}

        {/* 탭 */}
        <div className={`mb-3 flex gap-1 rounded-xl bg-slate-100 p-1 ${contest ? "hidden" : ""}`}>
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`flex-1 rounded-lg px-2 py-1.5 text-sm font-bold transition ${
                tab === t.key ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* 파일명 + 안내 */}
        <div className="mb-2 flex items-center justify-between">
          {contest ? <span /> : <code className="rounded bg-slate-900 px-2 py-0.5 text-xs font-bold text-slate-100">{currentFile}</code>}
          <button onClick={regenerate} className="text-xs font-bold text-slate-400 underline" title="설계 내용 기준으로 다시 만들기">
            ↻ 설계 기준으로 새로고침
          </button>
        </div>

        {tab === "agents" && (
          <p className="mb-2 text-xs text-amber-700">
            💡 내가 적은 「나의 가치관」이 그대로 들어있어요. Codex·Claude Code·Lovable 등은 <b>AGENTS.md</b> 파일을 원칙으로 읽습니다.
          </p>
        )}
        {tab === "spec" && (
          <p className="mb-2 text-xs text-slate-500">의뢰 분석 + 설계도 + 수용 기준 + 플로우 다이어그램을 한 파일로 모았어요.</p>
        )}
        {tab === "prompt" && !contest && !fixedPrompt && (
          <div className="mb-2">
            <p className="mb-1.5 text-xs text-slate-500">두 파일을 어떤 방식으로 구현할지 선택하세요. (텍스트는 자유롭게 수정 가능)</p>
            <div className="flex gap-1 rounded-lg bg-slate-100 p-1 text-xs">
              <button
                onClick={() => selectPromptMode("single")}
                className={`flex-1 rounded-md px-2 py-1.5 font-bold transition ${promptMode === "single" ? "bg-white shadow-sm" : "text-slate-500"}`}
              >
                하나의 통합 HTML로 구현
              </button>
              <button
                onClick={() => selectPromptMode("app")}
                className={`flex-1 rounded-md px-2 py-1.5 font-bold transition ${promptMode === "app" ? "bg-white shadow-sm" : "text-slate-500"}`}
              >
                편하게 구현 + 제출용 HTML 별도
              </button>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-400">
              {promptMode === "single"
                ? "제출·발표·AI 피드백이 바로 되는 index.html 한 파일로 완성합니다. (Gemini·ChatGPT·Claude·Codex 추천)"
                : "익숙한 구조로 먼저 구현하고, 제출·발표용 단일 HTML을 따로 만들게 합니다. (Lovable 등 앱 빌더 추천)"}
            </p>

            <p className="mb-1.5 mt-3 text-xs text-slate-500">태스크 진행 방식</p>
            <div className="flex gap-1 rounded-lg bg-slate-100 p-1 text-xs">
              <button
                onClick={() => rebuildPrompt({ pace: "oneshot" })}
                className={`flex-1 rounded-md px-2 py-1.5 font-bold transition ${pace === "oneshot" ? "bg-white shadow-sm" : "text-slate-500"}`}
              >
                한 번에 구현 → 태스크별 점검 보고
              </button>
              <button
                onClick={() => rebuildPrompt({ pace: "stepwise" })}
                className={`flex-1 rounded-md px-2 py-1.5 font-bold transition ${pace === "stepwise" ? "bg-white shadow-sm" : "text-slate-500"}`}
              >
                태스크마다 멈추고 확인
              </button>
            </div>
            <p className="mt-1.5 text-[11px] text-slate-400">
              {pace === "oneshot"
                ? "시간이 짧을 때 추천: AI가 전부 구현한 뒤 태스크별 자가점검 결과를 보고하고, 내가 2차로 확인해요."
                : "태스크 하나씩 구현 → AI 1차 자가점검 → 내가 2차 확인 후 '다음' — 꼼꼼하지만 왕복이 많아요."}
            </p>

            <label className="mt-3 flex cursor-pointer items-center gap-2 text-xs font-bold text-slate-600">
              <input type="checkbox" checked={useDesignSystem} onChange={(e) => rebuildPrompt({ useDesignSystem: e.target.checked })} />
              🎨 디자인 시스템을 미리 불러왔어요 (프롬프트에 디자인 적용 지시 추가)
            </label>
          </div>
        )}

        <Textarea
          rows={16}
          value={current}
          onChange={(e) => setCurrent(e.target.value)}
          className="font-mono text-[12px] leading-relaxed"
        />

        <div className="mt-3 flex gap-2">
          <Button className="flex-1" onClick={copyCurrent}>
            {copied ? "복사 완료! ✅" : "📋 복사하기"}
          </Button>
          {!contest && (
            <Button variant="secondary" className="flex-1" onClick={() => downloadText(currentFile, current)}>
              ⬇️ {currentFile} 다운로드
            </Button>
          )}
        </div>

        <p className="mt-3 text-xs text-slate-500">
          {contest ? (
            <>복사한 프롬프트를 <b>Canva AI</b> 채팅창에 붙여넣어 구현하세요.</>
          ) : chatgptSite ? (
            <>
              오늘은 <b>ChatGPT의 사이트(웹앱) 만들기 기능</b>에 세 파일을 올리고(또는 붙여넣고) 프롬프트를 보내보세요. 미리보기를 보며 대화로 고치고, 필요하면
              데이터 저장(DB)을 붙인 뒤 <b>퍼블리시(공개)</b>해 링크를 받으세요.
            </>
          ) : lovable ? (
            <>오늘은 <b>Lovable</b> 채팅에 세 파일을 함께 올리고(또는 붙여넣고) 프롬프트를 보내보세요.</>
          ) : isTrainingLab(sessionCode) && trainingTrack(sessionCode) === "dev" ? (
            <>오늘은 <b>Codex 또는 Claude Code</b>에 <code>AGENTS.md</code>·<code>spec.md</code>를 두고 프롬프트를 보내보세요.</>
          ) : (
            <>오늘은 <b>Gemini · ChatGPT · Claude</b> 중 편한 도구에 세 파일 내용을 붙여넣고 프롬프트를 보내보세요.</>
          )}
        </p>

        {tab === "prompt" && !contest && !fixedPrompt && (
          <details className="mt-4 rounded-xl border border-violet-200 bg-violet-50 p-3">
            <summary className="cursor-pointer text-sm font-black text-violet-800">
              🎨 (선택) 구현 전에 디자인 시스템 먼저 입히기
            </summary>
            <p className="mt-2 text-xs text-slate-600">
              결과물의 <b>디자인 완성도</b>를 높이려면, 코딩에 들어가기 전에 원하는 디자인을 먼저 하나의 <b>디자인 시스템</b>으로 정해두고 전체에 일관되게 적용하면 좋아요.
            </p>
            <ol className="mt-2 space-y-1.5 text-xs text-slate-700">
              <li>
                <b>1.</b>{" "}
                <a href="https://getdesign.md/" target="_blank" rel="noopener noreferrer" className="font-bold text-violet-700 underline">
                  getdesign.md
                </a>{" "}
                에서 마음에 드는 스타일을 골라 <b>디자인 .md 파일</b>을 내려받아요.
              </li>
              <li>
                <b>2.</b> {lovable ? "Lovable" : chatgptSite ? "ChatGPT" : "쓰는 AI 도구"}에서 그 디자인 .md로 <b>디자인 시스템을 먼저 만들어요</b>. (별도 프로젝트/대화로 토큰·컴포넌트 스타일을 잡아둠)
              </li>
              <li>
                <b>3.</b> 그 다음 <b>새 프로젝트를 만들고 디자인 시스템을 불러와</b>, 앞의 <code>AGENTS.md</code>·<code>spec.md</code>와 이 프롬프트로 구현하면 전체에 같은 디자인이 적용돼요.
              </li>
            </ol>
            <p className="mt-2 text-[11px] text-slate-400">
              디자인 시스템을 불러왔다면 위의 「🎨 디자인 시스템을 미리 불러왔어요」를 체크하세요. 프롬프트에 디자인 적용 지시가 추가돼요. 안 쓰면 이 단계는 건너뛰어도 됩니다.
            </p>
          </details>
        )}
      </Card>

      <div className="mt-4">
        {!project.codingFirstDone ? (
          <Button className="w-full" onClick={markFirstDone}>
            1차 완성! 다음 단계로
          </Button>
        ) : (
          <>
            {!contest && (
              <Card className="bg-emerald-50 border-emerald-200 text-center text-sm font-bold text-emerald-700">
                1차 완성 체크됐어요. 계속 다듬은 뒤 해결안을 제출해주세요!
              </Card>
            )}
            <Button className="mt-3 w-full" onClick={goToSubmit}>
              다음 단계: 해결안 제출하기 →
            </Button>
          </>
        )}
      </div>

      {celebrate && <StampCelebration stamp={5} onDone={() => setCelebrate(false)} />}
    </main>
  );
}
