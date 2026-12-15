"use client";

import { useEffect, useMemo, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { CONTEST_JUDGE_AI_LENS, CONTEST_JUDGES, CONTEST_RUBRIC, CONTEST_USE_VIBE_STUDIO, SEED_REQUESTS_CONTEST, SEED_SLIDES_CONTEST } from "@/lib/constants";
import { quickA11yCheck } from "@/lib/a11y-check";
import type { ContestScoreDoc, ProjectDoc, RequestDoc, SessionDoc, StudentDoc, SubmissionSummaryDoc, VibeLogDoc } from "@/lib/types";
import { Button, Card, Textarea } from "@/components/ui";
import { HtmlArtifactButton } from "@/components/HtmlArtifact";

type Level = "high" | "mid" | "low";
const LEVEL_LABEL: Record<Level, string> = { high: "상", mid: "중", low: "하" };

interface AiTotal {
  calls?: number;
  failures?: number;
  fallbacks?: number;
  by_openai?: number;
  by_gemini?: number;
  openaiInputTokens?: number;
  openaiOutputTokens?: number;
  geminiInputTokens?: number;
  geminiOutputTokens?: number;
}

interface AiScore {
  projectId: string;
  levels: Record<string, Level>;
  reasons: Record<string, string>;
  summary: string;
  createdAt: number;
}

async function contestApi(sessionCode: string, pin: string, body: Record<string, unknown>) {
  const res = await fetch("/api/teacher/contest", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionCode, pin, ...body }),
  });
  return res.json().catch(() => ({ ok: false, error: "응답 오류" }));
}

function totalOf(levels: Record<string, Level | undefined>): number {
  return CONTEST_RUBRIC.reduce((sum, r) => sum + (levels[r.id] ? r.scores[levels[r.id] as Level] : 0), 0);
}

// ── 대회 운영 바: AI 사용 현황 · 긴급 중지 · 연결 테스트 · 주제 공개 ─────────────
export function ContestControl({
  sessionCode,
  pin,
  session,
  requests,
}: {
  sessionCode: string;
  pin: string;
  session: SessionDoc;
  requests: RequestDoc[];
}) {
  const [total, setTotal] = useState<AiTotal>({});

  // 구현 도구를 Canva AI로 바꾼 뒤, 이미 저장된 대회 슬라이드·의뢰 문구에 남은 '스튜디오' 안내를 한 번 자동 교체한다.
  // (교사 PIN으로 열린 대시보드에서만 실행 — 옛 문구가 있을 때만 쓰므로 반복 실행돼도 안전)
  useEffect(() => {
    if (CONTEST_USE_VIBE_STUDIO || !pin) return;
    const STALE = /바이브 코딩 스튜디오|플랫폼 AI 스튜디오/;
    // 슬라이드는 옛 문구가 든 장만 같은 순서의 기본 슬라이드로 바꾼다(직접 고친 다른 장은 그대로).
    const SLIDE_STALE = /바이브 코딩 스튜디오|플랫폼 AI 스튜디오|자동으로 기록·제출돼요|게시 링크 · HTML 코드|Microsoft로 계속하기|게시\(공유\) 링크/;
    const slides = session.slides ?? [];
    if (slides.some((sl, i) => SLIDE_STALE.test(sl.markdown) && SEED_SLIDES_CONTEST[i])) {
      const next = slides.map((sl, i) => (SLIDE_STALE.test(sl.markdown) && SEED_SLIDES_CONTEST[i] ? { ...sl, markdown: SEED_SLIDES_CONTEST[i] } : sl));
      fetch("/api/teacher/lecture", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionCode, pin, slides: next }),
      }).catch(() => {});
    }
    // 주제는 처음부터 공개: 숨김(공개 대기)인 공식 의뢰를 자동 공개
    for (const r of requests) {
      if (r.source === "official" && r.approvalStatus === "pending") {
        fetch("/api/teacher/requests", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionCode, pin, action: "approve", requestId: r.id }),
        }).catch(() => {});
      }
    }
    const seed = SEED_REQUESTS_CONTEST[0];
    for (const r of requests) {
      if (r.source === "official" && STALE.test(r.summary)) {
        fetch("/api/teacher/requests", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionCode,
            pin,
            action: "update",
            requestId: r.id,
            summary: r.summary.replace("플랫폼 AI 스튜디오만 사용", "생성형 AI는 학급 Canva AI만 사용").replace(/바이브 코딩 스튜디오/g, "Canva AI") || seed.summary,
          }),
        }).catch(() => {});
      }
    }
  }, [sessionCode, pin, session.slides, requests]);
  const [busy, setBusy] = useState(false);
  const [check, setCheck] = useState<string>("");
  const aiOn = session.aiEnabled !== false;
  const hiddenTopics = requests.filter((r) => r.source === "official" && r.approvalStatus === "pending");

  useEffect(() => {
    return onSnapshot(doc(db, `sessions/${sessionCode}/meta/aiTotal`), (snap) => setTotal((snap.data() as AiTotal) ?? {}));
  }, [sessionCode]);

  async function call(body: Record<string, unknown>) {
    const res = await fetch("/api/teacher/contest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionCode, pin, ...body }),
    });
    return res.json().catch(() => ({ ok: false, error: "응답 오류" }));
  }

  async function toggleAi() {
    if (aiOn && !confirm("참가자 전원의 AI 스튜디오 요청을 멈출까요? (다시 켤 수 있어요)")) return;
    setBusy(true);
    try {
      await call({ action: "aiToggle", enabled: !aiOn });
    } finally {
      setBusy(false);
    }
  }

  async function testAi() {
    setBusy(true);
    setCheck("확인 중…");
    try {
      const d = await call({ action: "aiCheck" });
      if (!d.ok) return setCheck(`실패: ${d.error}`);
      const fmt = (name: string, r: { ok: boolean; model?: string; ms: number; error?: string }) =>
        r.ok ? `✅ ${name} 정상 (${r.model}, ${(r.ms / 1000).toFixed(1)}초)` : `❌ ${name}: ${r.error}`;
      setCheck(`${fmt("OpenAI", d.openai)}\n${fmt("Gemini(예비)", d.gemini)}`);
    } finally {
      setBusy(false);
    }
  }

  async function reveal() {
    if (!confirm("대회 주제를 공개할까요? 참가자 의뢰 게시판에 바로 나타나요.")) return;
    for (const r of hiddenTopics) {
      await fetch("/api/teacher/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionCode, pin, action: "approve", requestId: r.id }),
      });
    }
  }

  const k = (n?: number) => ((n ?? 0) / 1000).toFixed(1) + "k";

  // Canva 임시 계정 등록(한 줄에 "학번 이름 사용자이름 임시비밀번호" — 탭·공백·'/' 구분 모두 허용)
  const [canvaText, setCanvaText] = useState("");
  const [canvaCount, setCanvaCount] = useState<number | null>(null);
  const [canvaMsg, setCanvaMsg] = useState("");
  useEffect(() => {
    if (CONTEST_USE_VIBE_STUDIO) return;
    call({ action: "canvaAccountCount" }).then((d) => d.ok && setCanvaCount(d.count));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionCode, pin]);
  const parsedCanva = canvaText
    .split(/\n/)
    .map((line) => line.trim().match(/^(\d{5})\s*[\/\s]\s*([가-힣A-Za-z]{2,10})\s+(\S+)\s+(\S+)$/))
    .filter((m): m is RegExpMatchArray => !!m)
    .map((m) => ({ no: m[1], name: m[2], username: m[3], password: m[4] }));
  async function saveCanva() {
    if (!parsedCanva.length) return;
    setBusy(true);
    try {
      const d = await call({ action: "canvaAccounts", accounts: parsedCanva });
      if (!d.ok) return setCanvaMsg(`실패: ${d.error}`);
      setCanvaCount(d.count);
      setCanvaText("");
      setCanvaMsg(`✅ ${d.saved}명 등록했어요.`);
    } finally {
      setBusy(false);
    }
  }

  // Canva AI 방식에서는 대회 운영 카드(주제 공개·AI 중지·사용량)가 필요 없어 숨기고, 계정 등록만 접어서 둔다.
  if (!CONTEST_USE_VIBE_STUDIO) {
    return (
      <details className="mb-3 rounded-lg border border-violet-200 bg-white p-2 text-xs">
            <summary className="cursor-pointer font-bold text-violet-800">
              🎨 Canva 임시 계정 {canvaCount == null ? "" : canvaCount > 0 ? `— ${canvaCount}명 등록됨` : "— 아직 등록 안 됨"}
            </summary>
            <p className="mt-1 text-slate-500">
              한 줄에 한 명씩 <code>학번 이름 사용자이름 임시비밀번호</code> (탭·띄어쓰기 구분). 학생은 구현 단계에서 학번·이름이 맞는 자기 계정만 봐요. 같은 학번을 다시 넣으면 덮어써요.
            </p>
            <Textarea rows={4} value={canvaText} onChange={(e) => setCanvaText(e.target.value)} placeholder={"10101\t홍길동\thappybluecat12\tsunnyredfox345"} className="mt-1 font-mono text-xs" />
            <div className="mt-1 flex items-center gap-2">
              <Button className="!px-3 !py-1.5 text-xs" disabled={busy || !parsedCanva.length} onClick={saveCanva}>
                {parsedCanva.length}명 등록
              </Button>
              {canvaMsg && <span className="font-bold text-slate-600">{canvaMsg}</span>}
            </div>
          </details>
    );
  }

  return (
    <Card className="mb-4 border-amber-200 bg-amber-50/60">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-black text-amber-800">🏆 대회 운영</span>
        {hiddenTopics.length > 0 ? (
          <Button className="!px-3 !py-1.5 text-xs" onClick={reveal}>
            📢 주제 공개 (지금은 숨김)
          </Button>
        ) : (
          <span className="rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-700">📢 주제 공개됨</span>
        )}
        <Button variant={aiOn ? "danger" : "primary"} className="!px-3 !py-1.5 text-xs" disabled={busy} onClick={toggleAi}>
          {aiOn ? "⏸ AI 긴급 중지" : "▶ AI 다시 켜기"}
        </Button>
        <Button variant="secondary" className="!px-3 !py-1.5 text-xs" disabled={busy} onClick={testAi}>
          🔌 AI 연결 테스트
        </Button>
        <span className={`text-xs font-bold ${aiOn ? "text-emerald-700" : "text-red-600"}`}>{aiOn ? "AI 켜짐" : "AI 멈춤"}</span>
      </div>
      <p className="mt-2 text-xs text-slate-600">
        AI 요청 <b>{total.calls ?? 0}</b>회 · OpenAI {total.by_openai ?? 0} · Gemini(예비) {total.by_gemini ?? 0} · 전환 {total.fallbacks ?? 0} · 실패 {total.failures ?? 0}
        {" · "}OpenAI 토큰 입력 {k(total.openaiInputTokens)} / 출력 {k(total.openaiOutputTokens)}
      </p>
      <p className="mt-0.5 text-[11px] text-slate-400">실제 비용은 OpenAI 대시보드(Usage)에서 확인하세요. 학생 화면 요청만 집계돼요.</p>
      {check && <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-white p-2 text-xs text-slate-700">{check}</pre>}
      {!CONTEST_USE_VIBE_STUDIO && (
        <details className="mt-2 rounded-lg bg-white p-2 text-xs">
          <summary className="cursor-pointer font-bold text-violet-800">
            🎨 Canva 임시 계정 {canvaCount == null ? "" : canvaCount > 0 ? `— ${canvaCount}명 등록됨` : "— 아직 등록 안 됨"}
          </summary>
          <p className="mt-1 text-slate-500">
            한 줄에 한 명씩 <code>학번 이름 사용자이름 임시비밀번호</code> (탭·띄어쓰기 구분). 학생은 구현 단계에서 학번·이름이 맞는 자기 계정만 봐요. 같은 학번을 다시 넣으면 덮어써요.
          </p>
          <Textarea rows={4} value={canvaText} onChange={(e) => setCanvaText(e.target.value)} placeholder={"10101\t홍길동\thappybluecat12\tsunnyredfox345"} className="mt-1 font-mono text-xs" />
          <div className="mt-1 flex items-center gap-2">
            <Button className="!px-3 !py-1.5 text-xs" disabled={busy || !parsedCanva.length} onClick={saveCanva}>
              {parsedCanva.length}명 등록
            </Button>
            {canvaMsg && <span className="font-bold text-slate-600">{canvaMsg}</span>}
          </div>
        </details>
      )}
    </Card>
  );
}

// ── 심사 패널 ────────────────────────────────────────────────
export function JudgingPanel({
  sessionCode,
  pin,
  submissions,
  students,
  judgeOnly = false,
}: {
  sessionCode: string;
  pin: string;
  submissions: SubmissionSummaryDoc[];
  students: StudentDoc[];
  judgeOnly?: boolean; // 심사위원 링크(/judge)로 연 경우 — 링크 발급 UI 숨김
}) {
  // 교사: 다른 심사위원에게 보낼 '심사 전용 링크' 발급(PIN 없이 심사만 가능)
  const [judgeLink, setJudgeLink] = useState("");
  const [linkCopied, setLinkCopied] = useState(false);
  async function makeJudgeLink(renew = false) {
    if (renew && !confirm("새 링크를 만들면 예전 링크는 더 이상 쓸 수 없어요. 계속할까요?")) return;
    const d = await contestApi(sessionCode, pin, { action: "judgeLink", renew });
    if (d.ok) setJudgeLink(`${window.location.origin}/judge?code=${d.token}`);
    else alert(d.error ?? "링크를 만들지 못했어요.");
  }
  async function copyJudgeLink() {
    await navigator.clipboard.writeText(judgeLink);
    setLinkCopied(true);
    setTimeout(() => setLinkCopied(false), 2000);
  }
  const [judge, setJudgeState] = useState<string>(() => {
    try {
      return localStorage.getItem("jp-contest-judge") ?? "";
    } catch {
      return "";
    }
  });
  const setJudge = (j: string) => {
    setJudgeState(j);
    try {
      localStorage.setItem("jp-contest-judge", j);
    } catch {}
  };
  const [view, setView] = useState<"judge" | "result">("judge");
  const [scores, setScores] = useState<ContestScoreDoc[]>([]);
  const [aiScores, setAiScores] = useState<Record<string, AiScore>>({});
  const [roster, setRoster] = useState<RosterEntry[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  // 심사위원별 관점이 있으면 그 심사위원 전용 AI 제안만, 없으면 공통 제안을 쓴다.
  const aiFor = (pid: string): AiScore | null => (CONTEST_JUDGE_AI_LENS[judge] ? aiScores[`${pid}__${judge}`] ?? null : aiScores[pid] ?? null);

  // 점수는 PIN 서버 경유로 읽는다(15초마다 갱신 — 다른 심사위원 점수 반영).
  async function refresh() {
    const d = await contestApi(sessionCode, pin, { action: "scores" });
    if (d.ok) {
      setScores(d.scores as ContestScoreDoc[]);
      setAiScores(d.aiScores as Record<string, AiScore>);
      setRoster((d.roster as RosterEntry[]) ?? []);
    }
  }
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 서버 목록을 불러와 반영
    refresh();
    const id = setInterval(refresh, 15000);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionCode, pin]);

  const ordered = useMemo(() => [...submissions].sort((a, b) => a.submittedAt - b.submittedAt), [submissions]);
  const sel = ordered.find((s) => s.projectId === selected) ?? null;
  const studentNo = (id: string) => students.find((s) => s.studentId === id)?.studentNo || id;

  return (
    <div className="space-y-3">
      {!judgeOnly && (
        <Card className="border-violet-200 bg-violet-50/60 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-black text-violet-900">🔗 심사위원 링크</span>
            <span className="text-xs text-slate-500">다른 심사위원에게 보내면 PIN 없이 이 심사 화면만 쓸 수 있어요.</span>
            {!judgeLink ? (
              <Button className="!px-3 !py-1.5 text-xs" onClick={() => makeJudgeLink(false)}>
                링크 보기
              </Button>
            ) : (
              <>
                <code className="max-w-full truncate rounded bg-white px-2 py-1 text-xs">{judgeLink}</code>
                <Button className="!px-3 !py-1.5 text-xs" onClick={copyJudgeLink}>
                  {linkCopied ? "복사됨 ✅" : "복사"}
                </Button>
                <button type="button" onClick={() => makeJudgeLink(true)} className="text-xs font-bold text-slate-400 underline">
                  새 링크로 바꾸기
                </button>
              </>
            )}
          </div>
        </Card>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-full bg-slate-200 p-1 text-xs font-bold">
          <button onClick={() => setView("judge")} className={`rounded-full px-4 py-1.5 ${view === "judge" ? "bg-white shadow" : "text-slate-500"}`}>
            🧑‍⚖️ 작품 심사
          </button>
          <button onClick={() => setView("result")} className={`rounded-full px-4 py-1.5 ${view === "result" ? "bg-white shadow" : "text-slate-500"}`}>
            📊 결과 집계
          </button>
        </div>
        <span className="ml-2 text-xs font-bold text-slate-500">심사위원</span>
        <div className="inline-flex rounded-full bg-amber-100 p-1 text-xs font-bold">
          {CONTEST_JUDGES.map((j) => (
            <button key={j.id} onClick={() => setJudge(j.id)} className={`rounded-full px-3 py-1.5 ${judge === j.id ? "bg-white text-amber-800 shadow" : "text-amber-700/70"}`}>
              {j.name} <span className="font-normal">({j.role})</span>
            </button>
          ))}
        </div>
        <span className="text-xs text-slate-400">제출 {ordered.length}건</span>
      </div>

      {view === "result" ? (
        <>
          <ResultTable submissions={ordered} scores={scores} studentNo={studentNo} roster={roster} />
          {!judgeOnly && <RosterEditor sessionCode={sessionCode} pin={pin} roster={roster} onSaved={refresh} />}
        </>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-[280px_1fr]">
          <Card className="max-h-[75vh] overflow-y-auto !p-2">
            {ordered.length === 0 && <p className="p-2 text-sm text-slate-400">아직 제출된 작품이 없어요.</p>}
            {ordered.map((s, i) => {
              const mine = scores.find((x) => x.projectId === s.projectId && x.judge === judge);
              const count = scores.filter((x) => x.projectId === s.projectId).length;
              return (
                <button
                  key={s.projectId}
                  onClick={() => setSelected(s.projectId)}
                  className={`mb-1 w-full rounded-lg px-3 py-2 text-left text-sm ${selected === s.projectId ? "bg-brand/10" : "hover:bg-slate-50"}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold">
                      {i + 1}. {s.studentName} <span className="text-xs font-normal text-slate-400">{studentNo(s.studentId)}</span>
                    </span>
                    <span className="text-[11px] font-bold">{mine ? <span className="text-emerald-600">✅ {mine.total}</span> : <span className="text-slate-300">미심사</span>}</span>
                  </div>
                  <p className="truncate text-xs text-slate-500">{s.oneLiner}</p>
                  <p className="text-[10px] text-slate-400">심사 {count}/{CONTEST_JUDGES.length} · {s.chatLogLength || s.chatLog ? `채팅 기록 ${(s.chatLogLength ?? s.chatLog?.length ?? 0).toLocaleString()}자` : `AI 요청 ${s.vibeCount ?? 0}회`}{aiFor(s.projectId) ? " · 🤖1차" : ""}</p>
                </button>
              );
            })}
          </Card>
          <div>
            {!sel ? (
              <Card className="text-sm text-slate-400">왼쪽에서 작품을 고르세요.</Card>
            ) : (
              <EntryDetail
                key={sel.projectId}
                sessionCode={sessionCode}
                pin={pin}
                sub={sel}
                judge={judge}
                myScore={scores.find((x) => x.projectId === sel.projectId && x.judge === judge) ?? null}
                aiScore={aiFor(sel.projectId)}
                onChanged={refresh}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function EntryDetail({
  sessionCode,
  pin,
  sub,
  judge,
  myScore,
  aiScore,
  onChanged,
}: {
  sessionCode: string;
  pin: string;
  sub: SubmissionSummaryDoc;
  judge: string;
  myScore: ContestScoreDoc | null;
  aiScore: AiScore | null;
  onChanged: () => void;
}) {
  const [project, setProject] = useState<ProjectDoc | null>(null);
  const [logs, setLogs] = useState<VibeLogDoc[]>([]);
  const [chatLog, setChatLog] = useState<string | null>(null);
  const [levels, setLevels] = useState<Record<string, Level | undefined>>(myScore?.levels ?? {});
  const [comment, setComment] = useState(myScore?.comment ?? "");
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiErr, setAiErr] = useState("");

  useEffect(() => {
    contestApi(sessionCode, pin, { action: "entry", projectId: sub.projectId, studentId: sub.studentId }).then((d) => {
      if (d.ok) {
        setProject(d.project as ProjectDoc);
        setLogs(d.logs as VibeLogDoc[]);
        setChatLog((d.chatLog as string | null) ?? null);
      }
    });
  }, [sessionCode, pin, sub.studentId, sub.projectId]);

  const html = project?.submission?.html ?? sub.html ?? "";
  const a11y = useMemo(() => quickA11yCheck(html), [html]);
  const complete = CONTEST_RUBRIC.every((r) => levels[r.id]);
  const reviewed = logs.filter((l) => l.review?.trim()).length;

  async function save() {
    if (!judge) return alert("먼저 위에서 심사위원을 선택하세요.");
    if (!complete) return;
    setSaving(true);
    try {
      const d = await contestApi(sessionCode, pin, {
        action: "saveScore",
        projectId: sub.projectId,
        studentId: sub.studentId,
        judge,
        levels,
        comment: comment.trim(),
      });
      if (!d.ok) {
        alert(d.error ?? "저장 실패");
        return;
      }
      onChanged();
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
    } finally {
      setSaving(false);
    }
  }

  async function runAi() {
    setAiBusy(true);
    setAiErr("");
    try {
      const res = await fetch("/api/teacher/contest-ai-score", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionCode, pin, studentId: sub.studentId, projectId: sub.projectId, judge }),
      });
      const d = await res.json().catch(() => ({ ok: false, error: "응답 오류" }));
      if (!d.ok) setAiErr(d.error ?? "실패");
      else onChanged();
    } finally {
      setAiBusy(false);
    }
  }

  if (!project) return <Card className="text-sm text-slate-400">불러오는 중…</Card>;
  const a = project.analyze;
  const prd = project.prd;

  return (
    <div className="space-y-3">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-lg font-black">{sub.studentName}</p>
            <p className="text-sm text-slate-600">{sub.oneLiner}</p>
          </div>
          <div className="flex items-center gap-3">
            {html && <HtmlArtifactButton html={html} title={`${sub.studentName} · ${sub.oneLiner}`} label="🖥️ 최종 작품 열기" className="text-sm font-bold text-brand underline" />}
            {sub.url && (
              <a href={sub.url} target="_blank" rel="noreferrer" className="text-sm font-bold text-brand underline">
                🔗 링크
              </a>
            )}
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
        <Card className="space-y-3 text-sm">
          <Section title="1. 문제 정의">
            누가: {a.who || "-"} / 언제: {a.when || "-"}
            <br />무엇 때문에: {a.what || "-"}
            <br />좋아지는 점: {a.benefit || "-"}
          </Section>
          <Section title="2. 기획·설계">
            한 줄 소개: {prd.oneLiner || "-"}
            <br />사용자: {prd.usersNote || "-"}
            <br />핵심 기능: {prd.coreFeatures.filter(Boolean).join(" / ") || "-"}
            <br />화면 묘사: {prd.screen || "-"}
            {prd.niceToHave && (<><br />있으면 좋은 기능: {prd.niceToHave}</>)}
            {prd.dataToStore && (<><br />저장할 정보: {prd.dataToStore}</>)}
            {/* 대회 설계도에서 뺀 항목(수용 기준·윤리)은 적혀 있을 때만 보인다 */}
            {prd.acceptanceCriteria?.trim() && (<><br />수용 기준: <span className="whitespace-pre-line">{prd.acceptanceCriteria}</span></>)}
            {(prd.ethicsCheck?.privacy?.note || prd.ethicsCheck?.copyright?.note || prd.ethicsCheck?.fairness?.note) && (
              <><br />윤리: 🔒{prd.ethicsCheck?.privacy?.note || "-"} ©️{prd.ethicsCheck?.copyright?.note || "-"} 🤝{prd.ethicsCheck?.fairness?.note || "-"}</>
            )}
          </Section>
          <Section title="AI 검토 Q&A">
            {(project.grillme?.questions ?? []).length === 0
              ? "-"
              : project.grillme.questions.map((q, i) => (
                  <div key={i} className="mb-1">
                    Q. {q.text}
                    <br />
                    <span className="text-slate-500">↳ {project.grillme.answers[i] || "-"}</span>
                  </div>
                ))}
          </Section>
          {project.submission?.contestReview && (
            <Section title="📝 오늘 대회 후기">
              <span className="whitespace-pre-line">{project.submission.contestReview}</span>
            </Section>
          )}
          <Section title="검토·개선 요약 / 출처">
            <span className="whitespace-pre-line">{project.submission?.reviewNote || "-"}</span>
            <br />
            📚 <span className="whitespace-pre-line">{project.submission?.sources || "-"}</span>
          </Section>
          {a11y.length > 0 && (
            <Section title={`♿ 간이 접근성 점검 (${a11y.filter((i) => i.ok).length}/${a11y.length}, 참고용)`}>
              {a11y.map((i) => (
                <div key={i.id} className={i.ok ? "text-emerald-700" : "text-amber-700"}>
                  {i.ok ? "✅" : "⚠️"} {i.label} <span className="text-slate-400">— {i.detail}</span>
                </div>
              ))}
            </Section>
          )}
        </Card>

        {chatLog ? (
          <Card className="max-h-[70vh] overflow-y-auto text-sm">
            <p className="mb-2 font-black">3. AI 협업 과정 — Canva AI 채팅 기록 ({chatLog.length.toLocaleString()}자)</p>
            <pre className="whitespace-pre-wrap break-words rounded-lg bg-slate-50 p-3 font-sans text-xs leading-relaxed text-slate-700">{chatLog}</pre>
          </Card>
        ) : (
        <Card className="max-h-[70vh] overflow-y-auto text-sm">
          <p className="mb-2 font-black">3. AI 협업 과정 — 스튜디오 요청 {logs.length}회 · 검토 메모 {reviewed}회</p>
          <ol className="space-y-2">
            {logs.map((l) => (
              <li key={l.id} className="rounded-lg border border-slate-200 p-2">
                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>
                    {l.n}번째 · {new Date(l.createdAt).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })} · {l.provider}
                  </span>
                  {l.html && <HtmlArtifactButton html={l.html} title={`${l.n}번째 버전`} label="이 버전 보기" className="font-bold text-brand underline" />}
                </div>
                <p className="mt-1 whitespace-pre-wrap rounded bg-slate-900 px-2 py-1 text-xs text-slate-100">🙋 {l.prompt}</p>
                <p className="mt-1 whitespace-pre-wrap text-xs text-slate-600">🤖 {l.explanation}</p>
                <p className={`mt-1 whitespace-pre-wrap text-xs ${l.review?.trim() ? "text-amber-800" : "text-slate-300"}`}>✍️ {l.review?.trim() || "(검토 메모 없음)"}</p>
              </li>
            ))}
            {logs.length === 0 && <li className="text-slate-400">스튜디오 기록이 없어요.</li>}
          </ol>
        </Card>
        )}
      </div>

      <Card>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="font-black">🧑‍⚖️ 채점 {judge ? `— ${CONTEST_JUDGES.find((j) => j.id === judge)?.name}` : "(위에서 심사위원 선택)"}</p>
          <div className="flex items-center gap-2">
            {aiScore && <span className="text-[11px] text-slate-400">🤖 AI 1차 제안 {new Date(aiScore.createdAt).toLocaleTimeString("ko-KR", { hour: "2-digit", minute: "2-digit" })}</span>}
            <Button variant="secondary" className="!px-3 !py-1.5 text-xs" disabled={aiBusy || !judge} onClick={runAi}>
              {aiBusy ? "AI 분석 중…" : aiScore ? "🤖 AI 1차 채점 다시" : "🤖 AI 1차 채점"}
            </Button>
            {aiScore && (
              <Button className="!px-3 !py-1.5 text-xs" onClick={() => setLevels({ ...aiScore.levels })} title="AI 제안을 상·중·하에 채운 뒤 직접 고쳐 저장하세요">
                🤖 제안 적용
              </Button>
            )}
          </div>
        </div>
        {judge && CONTEST_JUDGE_AI_LENS[judge] && (
          <p className="mb-2 text-[11px] text-slate-500">🤖 {CONTEST_JUDGES.find((j) => j.id === judge)?.name} 심사위원 관점으로 채점: {CONTEST_JUDGE_AI_LENS[judge].label}</p>
        )}
        {aiErr && <p className="mb-2 text-xs font-bold text-red-600">{aiErr}</p>}
        {aiScore?.summary && <p className="mb-2 rounded-lg bg-violet-50 px-3 py-2 text-xs text-violet-800">🤖 {aiScore.summary} (참고용 — 최종 판단은 심사위원)</p>}
        <div className="space-y-2">
          {CONTEST_RUBRIC.map((r) => (
            <div key={r.id} className="rounded-lg border border-slate-200 p-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-bold">
                    {r.label} <span className="text-xs font-normal text-slate-400">({r.scores.high}점)</span>
                  </p>
                  <p className="text-[11px] text-slate-500">{r.desc}</p>
                </div>
                <div className="flex gap-1">
                  {(["high", "mid", "low"] as Level[]).map((lv) => (
                    <button
                      key={lv}
                      onClick={() => setLevels((p) => ({ ...p, [r.id]: lv }))}
                      className={`rounded-lg px-3 py-1.5 text-xs font-bold ${levels[r.id] === lv ? "bg-brand text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"}`}
                    >
                      {LEVEL_LABEL[lv]} {r.scores[lv]}
                      {aiScore?.levels?.[r.id] === lv && <span className="ml-1">🤖</span>}
                    </button>
                  ))}
                </div>
              </div>
              {aiScore?.reasons?.[r.id] && <p className="mt-1 text-[11px] text-violet-700">🤖 {aiScore.reasons[r.id]}</p>}
            </div>
          ))}
        </div>
        <Textarea rows={2} className="mt-2" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="심사 의견(선택)" />
        <div className="mt-2 flex items-center justify-between">
          <span className="text-sm font-black">합계 {totalOf(levels)} / 100</span>
          <Button disabled={!complete || saving || !judge} onClick={save}>
            {saved ? "저장됨 ✅" : saving ? "저장 중…" : myScore ? "점수 수정 저장" : "점수 저장"}
          </Button>
        </div>
      </Card>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="mb-0.5 font-black text-slate-800">{title}</p>
      <div className="text-slate-600">{children}</div>
    </div>
  );
}

type RosterEntry = { no: string; name: string };

// 참가 신청 명단 붙여넣기(학번 이름 — 한 줄에 한 명, 엑셀 복사 가능). 교사만.
function RosterEditor({ sessionCode, pin, roster, onSaved }: { sessionCode: string; pin: string; roster: RosterEntry[]; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const parsed = text
    .split(/\r?\n/)
    .map((line) => {
      const no = line.match(/\b(\d{5})\b/)?.[1] ?? "";
      const name = line.replace(/\d+/g, " ").split(/\s+/).find((w) => /^[가-힣]{2,5}$/.test(w)) ?? "";
      return { no, name };
    })
    .filter((x) => x.no && x.name);
  async function save() {
    const d = await contestApi(sessionCode, pin, { action: "saveRoster", entries: parsed });
    if (d.ok) {
      setOpen(false);
      setText("");
      onSaved();
    } else alert(d.error ?? "저장하지 못했어요.");
  }
  return (
    <Card className="mt-3 text-sm">
      <button type="button" onClick={() => setOpen(!open)} className="font-bold text-slate-600">
        {open ? "▾" : "▸"} 참가 신청 명단 {roster.length ? `(${roster.length}명 등록됨)` : "(미등록)"}
      </button>
      {open && (
        <div className="mt-2 space-y-2">
          <p className="text-xs text-slate-500">한 줄에 한 명씩 「학번 이름」을 붙여넣으세요(엑셀 표 복사 가능, 전화번호 등 다른 칸은 무시). 저장하면 기존 명단을 바꿔요.</p>
          <textarea value={text} onChange={(e) => setText(e.target.value)} rows={6} className="w-full rounded-lg border border-slate-200 p-2 text-xs" placeholder={"10310 홍길동\n10325 김철수"} />
          <Button className="!px-3 !py-1.5 text-xs" disabled={!parsed.length} onClick={save}>
            {parsed.length}명 저장
          </Button>
        </div>
      )}
    </Card>
  );
}

function ResultTable({
  submissions,
  scores,
  studentNo,
  roster,
}: {
  submissions: SubmissionSummaryDoc[];
  scores: ContestScoreDoc[];
  studentNo: (id: string) => string;
  roster: RosterEntry[];
}) {
  type Row = { key: string; no: string; name: string; oneLiner: string; byJudge: Record<string, number | null>; avg: number | null; n: number; absent: boolean };
  const scored: (Row & { s: SubmissionSummaryDoc })[] = submissions.map((s) => {
    const mine = scores.filter((x) => x.projectId === s.projectId);
    const byJudge: Record<string, number | null> = {};
    CONTEST_JUDGES.forEach((j) => (byJudge[j.id] = mine.find((x) => x.judge === j.id)?.total ?? null));
    const vals = Object.values(byJudge).filter((v): v is number => v !== null);
    const avg = vals.length ? vals.reduce((a, b) => a + b, 0) / vals.length : null;
    return { s, key: s.projectId, no: studentNo(s.studentId), name: s.studentName, oneLiner: s.oneLiner, byJudge, avg, n: vals.length, absent: false };
  });
  // 명단이 있으면: 명단의 학생만 집계(테스트 제출 제외), 제출하지 않은 신청자는 불참 0점.
  // 학번이 달라도(로그인 학번 실수) 이름이 같으면 같은 학생으로 본다.
  let all: Row[] = scored;
  if (roster.length) {
    const used = new Set<string>();
    all = roster.map((r) => {
      const hit = scored.find((x) => !used.has(x.key) && (x.no === r.no || x.s.studentId === r.no)) ?? scored.find((x) => !used.has(x.key) && x.name === r.name);
      if (hit) {
        used.add(hit.key);
        return { ...hit, no: r.no, name: r.name };
      }
      const byJudge: Record<string, number | null> = {};
      CONTEST_JUDGES.forEach((j) => (byJudge[j.id] = 0));
      return { key: `absent-${r.no}`, no: r.no, name: r.name, oneLiner: "불참(미제출)", byJudge, avg: 0, n: 0, absent: true };
    });
  }
  const rows = all.sort((a, b) => (b.avg ?? -1) - (a.avg ?? -1));
  const absentCount = rows.filter((r) => r.absent).length;

  // 수상 인원: 참가 신청자 수의 20% 이내 → 금:은:동 ≈ 1:2:3 제안(최종 결정은 심사위원)
  const quota = Math.max(1, Math.floor(rows.length * 0.2));
  const gold = Math.max(1, Math.round(quota / 6));
  const silver = Math.max(0, Math.round((quota * 2) / 6));
  const bronze = Math.max(0, quota - gold - silver);
  const medal = (i: number, r: (typeof rows)[number]) => {
    if (r.avg === null || r.absent) return "";
    if (i < gold) return "🥇 금";
    if (i < gold + silver) return "🥈 은";
    if (i < gold + silver + bronze) return "🥉 동";
    return "";
  };

  function downloadCsv() {
    const head = ["순위", "학번", "이름", "작품", ...CONTEST_JUDGES.map((j) => j.name), "평균", "심사 수", "수상(제안)"];
    const lines = rows.map((r, i) => [
      i + 1,
      r.no,
      r.name,
      r.oneLiner,
      ...CONTEST_JUDGES.map((j) => r.byJudge[j.id] ?? ""),
      r.avg === null ? "" : r.avg.toFixed(2),
      r.n,
      medal(i, r),
    ]);
    const csv = [head, ...lines].map((row) => row.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "대회_심사결과.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <Card>
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-600">
          {roster.length ? `신청 ${rows.length}명(불참 ${absentCount}명 0점)` : `참가 ${rows.length}명`} · 수상 제안 {quota}명(20% 이내) = 금 {gold} · 은 {silver} · 동 {bronze} <span className="text-slate-400">(평균 점수 순 · 최종 결정은 심사위원)</span>
        </p>
        <Button variant="secondary" className="!px-3 !py-1.5 text-xs" onClick={downloadCsv}>
          ⬇️ CSV 다운로드
        </Button>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-slate-400">
            <tr>
              <th className="py-1 pr-3">순위</th>
              <th className="py-1 pr-3">이름(학번)</th>
              <th className="py-1 pr-3">작품</th>
              {CONTEST_JUDGES.map((j) => (
                <th key={j.id} className="py-1 pr-3">
                  {j.name}
                </th>
              ))}
              <th className="py-1 pr-3">평균</th>
              <th className="py-1 pr-3">수상(제안)</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={r.key} className={`border-t border-slate-100 ${r.absent ? "text-slate-400" : ""}`}>
                <td className="py-1.5 pr-3 font-bold">{r.avg === null ? "-" : i + 1}</td>
                <td className="py-1.5 pr-3 font-bold">
                  {r.name} <span className="text-xs font-normal text-slate-400">{r.no}</span>
                </td>
                <td className="max-w-[220px] truncate py-1.5 pr-3 text-slate-600">{r.oneLiner}</td>
                {CONTEST_JUDGES.map((j) => (
                  <td key={j.id} className="py-1.5 pr-3">
                    {r.byJudge[j.id] ?? <span className="text-slate-300">-</span>}
                  </td>
                ))}
                <td className="py-1.5 pr-3 font-black text-brand">{r.avg === null ? "-" : r.avg.toFixed(1)}</td>
                <td className="py-1.5 pr-3 font-bold">{medal(i, r)}</td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={5 + CONTEST_JUDGES.length} className="py-3 text-center text-slate-400">
                  아직 제출된 작품이 없어요.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
