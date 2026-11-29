"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { doc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { projectPath } from "@/lib/paths";
import { CONTEST_AI_PER_STUDENT } from "@/lib/constants";
import { advanceProject } from "@/lib/actions";
import { buildSpecMd } from "@/lib/spec-export";
import { quickA11yCheck } from "@/lib/a11y-check";
import { withPreviewShims } from "@/lib/preview-html";
import type { ProjectDoc, StudentDoc, VibeLogDoc } from "@/lib/types";
import { Button, Card, Textarea } from "@/components/ui";
import { HtmlArtifactButton } from "@/components/HtmlArtifact";
import { StampCelebration } from "./StampCelebration";

// 대회용 '바이브 코딩 스튜디오' — 플랫폼 안에서 AI와 대화하며 단일 HTML 앱을 만든다.
// 모든 요청·응답·버전이 자동 저장되고(심사 근거), 학생은 각 응답에 '확인한 것·고친 이유'를 남긴다.
const STARTERS = [
  "설계도를 바탕으로 첫 화면을 만들어줘. 꼭 필요한 기능 1개만 먼저.",
  "글자를 더 크게 하고, 배경과 글자의 대비를 더 뚜렷하게 해줘.",
  "중요한 안내 문장을 소리로 읽어 주는 버튼을 넣어줘.",
];

export function VibeStudio({
  sessionCode,
  student,
  project,
}: {
  sessionCode: string;
  student: StudentDoc;
  project: ProjectDoc;
}) {
  const [logs, setLogs] = useState<VibeLogDoc[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [prompt, setPrompt] = useState("");
  const [sending, setSending] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [left, setLeft] = useState<number | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [savedId, setSavedId] = useState<string | null>(null);
  const [celebrate, setCelebrate] = useState(false);
  const listEndRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  // 미리보기(지금 보는 버전)에서 난 앱 오류 — 학생이 '오류 고치기' 요청을 쓸 수 있게 보여준다.
  const [previewErrors, setPreviewErrors] = useState<string[]>([]);

  const projRef = projectPath(sessionCode, student.studentId, project.id);

  // 기록은 서버 경유로 읽는다(보안 규칙상 클라이언트 직접 읽기 불가). 내 요청 후·검토 저장 후에 다시 불러온다.
  async function loadLogs() {
    try {
      const res = await fetch("/api/vibe-studio/log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionCode, studentId: student.studentId, projectId: project.id, action: "list" }),
      });
      const d = await res.json();
      if (d.ok && Array.isArray(d.logs)) setLogs(d.logs as VibeLogDoc[]);
    } catch {
      // 네트워크 오류 시 기존 목록 유지
    }
  }
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 서버에서 기록을 처음 불러와 상태에 반영
    loadLogs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projRef]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [logs.length]);

  const currentId = project.vibeCurrentId ?? null;
  const shown = logs.find((l) => l.id === (selectedId ?? currentId)) ?? logs[logs.length - 1] ?? null;
  const shownHtml = shown?.html ?? "";

  // 미리보기 iframe이 보내는 오류 메시지를 받는다(지금 보는 미리보기에서 온 것만).
  useEffect(() => {
    function onMessage(e: MessageEvent) {
      if (e.source !== frameRef.current?.contentWindow) return;
      const d = e.data as { type?: string; message?: string } | null;
      if (d?.type !== "jp-preview-error" || !d.message) return;
      setPreviewErrors((prev) => (prev.includes(d.message!) || prev.length >= 5 ? prev : [...prev, d.message!]));
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);
  // 보는 버전이 바뀌면 오류 목록을 비운다.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- 버전 전환 시 이전 미리보기 오류 초기화
    setPreviewErrors([]);
  }, [shown?.id]);

  function writeFixPrompt() {
    setPrompt(
      `미리보기에서 이런 오류가 났어: "${previewErrors[0]}". 다른 기능과 화면은 그대로 두고 이 오류만 고쳐줘. 무엇이 원인이었는지도 쉽게 알려줘.`
    );
  }
  const a11y = useMemo(() => (shownHtml ? quickA11yCheck(shownHtml) : []), [shownHtml]);
  const remaining = left ?? Math.max(0, CONTEST_AI_PER_STUDENT - (project.vibeCount ?? logs.length));

  async function send() {
    const text = prompt.trim();
    if (!text || sending) return;
    setSending(true);
    setError("");
    setProgress(5);
    // 예상 소요(약 30~90초)를 따라 천천히 차오르는 진행 막대
    const timer = setInterval(() => setProgress((p) => Math.min(p + (p < 60 ? 2 : 0.5), 95)), 1000);
    try {
      const res = await fetch("/api/vibe-studio", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionCode, studentId: student.studentId, projectId: project.id, prompt: text, baseVersionId: currentId }),
      });
      const data = await res.json().catch(() => ({ ok: false, error: "응답을 읽지 못했어요." }));
      if (typeof data.left === "number") setLeft(data.left);
      if (data.ok) {
        setPrompt("");
        setSelectedId(null);
        await loadLogs();
      } else {
        setError(data.error ?? "요청에 실패했어요.");
      }
    } catch {
      setError("네트워크 오류가 발생했어요. 잠시 후 다시 시도해 주세요.");
    } finally {
      clearInterval(timer);
      setProgress(100);
      setSending(false);
      setTimeout(() => setProgress(0), 500);
    }
  }

  async function revertTo(v: VibeLogDoc) {
    if (!confirm(`${v.n}번째 버전으로 되돌릴까요? 다음 요청은 이 버전을 바탕으로 고쳐요.`)) return;
    await updateDoc(doc(db, projRef), { vibeCurrentId: v.id, vibeCurrentHtml: v.html });
    setSelectedId(null);
  }

  async function saveReview(v: VibeLogDoc) {
    const text = (drafts[v.id] ?? v.review ?? "").trim();
    const res = await fetch("/api/vibe-studio/log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionCode, studentId: student.studentId, projectId: project.id, action: "review", versionId: v.id, review: text }),
    });
    const d = await res.json().catch(() => ({ ok: false }));
    if (!d.ok) {
      alert("검토 메모를 저장하지 못했어요. 다시 눌러 주세요.");
      return;
    }
    setLogs((prev) => prev.map((x) => (x.id === v.id ? { ...x, review: text } : x)));
    setSavedId(v.id);
    setTimeout(() => setSavedId(null), 1500);
  }

  async function goNext() {
    await advanceProject({
      sessionCode,
      studentId: student.studentId,
      projectId: project.id,
      stamp: 4,
      nextStep: "submit",
      projectFields: { codingFirstDone: true },
    });
    if (!project.codingFirstDone) setCelebrate(true);
  }

  const reviewedCount = logs.filter((l) => l.review?.trim()).length;

  return (
    <main className="mx-auto max-w-7xl px-4 py-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-black">⚡ 바이브 코딩 스튜디오</h2>
          <p className="text-xs text-slate-500">
            작게, 단계적으로 요청하고 → 미리보기로 직접 확인하고 → <b>확인한 것·고친 이유</b>를 남겨요. 모든 요청은 자동 저장되고 선생님이 볼 수 있어요.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs font-bold">
          <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-600">요청 {logs.length}회 · 남은 {remaining}회</span>
          <span className={`rounded-full px-3 py-1 ${reviewedCount === logs.length && logs.length ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>
            검토 메모 {reviewedCount}/{logs.length}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* 왼쪽: 대화 기록 + 요청 입력 */}
        <div className="flex min-h-0 flex-col gap-3">
          <Card className="max-h-[60vh] overflow-y-auto">
            {logs.length === 0 ? (
              <div className="text-sm text-slate-500">
                <p className="mb-2 font-bold text-slate-700">아직 요청이 없어요. 이렇게 시작해 보세요 👇</p>
                <div className="flex flex-col gap-1.5">
                  {STARTERS.map((s) => (
                    <button key={s} onClick={() => setPrompt(s)} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-left text-xs hover:border-brand-soft">
                      {s}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-[11px] text-slate-400">눌러도 바로 보내지지 않아요. 내 말로 고쳐서 보내세요.</p>
              </div>
            ) : (
              <ol className="space-y-4">
                {logs.map((l) => {
                  const isCurrent = l.id === currentId;
                  const isShown = shown?.id === l.id;
                  return (
                    <li key={l.id} className={`rounded-xl border p-3 ${isShown ? "border-brand-soft bg-brand/5" : "border-slate-200"}`}>
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="text-xs font-black text-slate-500">
                          {l.n}번째 요청 {isCurrent && <span className="ml-1 rounded bg-brand px-1.5 py-0.5 text-[10px] text-white">지금 버전</span>}
                        </span>
                        <div className="flex gap-2 text-[11px] font-bold">
                          {!isShown && (
                            <button onClick={() => setSelectedId(l.id)} className="text-brand underline">
                              👀 미리보기
                            </button>
                          )}
                          {!isCurrent && (
                            <button onClick={() => revertTo(l)} className="text-slate-500 underline">
                              ↩ 이 버전으로 되돌리기
                            </button>
                          )}
                        </div>
                      </div>
                      <p className="whitespace-pre-wrap rounded-lg bg-slate-900 px-3 py-2 text-xs text-slate-100">🙋 {l.prompt}</p>
                      <p className="mt-2 whitespace-pre-wrap text-xs leading-relaxed text-slate-700">🤖 {l.explanation}</p>
                      <div className="mt-2">
                        <label className="mb-1 block text-[11px] font-bold text-amber-700">✍️ 내가 확인한 것 · 고친(고칠) 이유</label>
                        <Textarea
                          rows={2}
                          value={drafts[l.id] ?? l.review ?? ""}
                          onChange={(e) => setDrafts((d) => ({ ...d, [l.id]: e.target.value }))}
                          placeholder="예: 버튼을 눌러 보니 소리가 나왔다. 글씨가 작아서 다음 요청에서 키우기로 했다."
                          className="text-xs"
                        />
                        <div className="mt-1 flex justify-end">
                          <button onClick={() => saveReview(l)} className="rounded-full bg-amber-500 px-3 py-1 text-[11px] font-bold text-white">
                            {savedId === l.id ? "저장됨 ✅" : "검토 메모 저장"}
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
                <div ref={listEndRef} />
              </ol>
            )}
          </Card>

          <Card>
            <label className="mb-1 block text-sm font-black">이번 요청</label>
            <Textarea
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="무엇을 만들거나 고칠지 구체적으로 적어요. 예: '시작' 버튼을 더 크게 하고, 누르면 안내 문장을 소리로 읽어줘."
              disabled={sending}
            />
            {sending && (
              <div className="mt-2">
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                  <div className="h-full rounded-full bg-gradient-to-r from-brand-soft to-violet-500 transition-all duration-700" style={{ width: `${progress}%` }} />
                </div>
                <p className="mt-1 text-center text-[11px] text-slate-400">AI가 화면을 만들고 있어요… (30초~1분 30초)</p>
              </div>
            )}
            {error && <p className="mt-2 text-sm font-bold text-red-600">{error}</p>}
            <div className="mt-2 flex items-center justify-between gap-2">
              <p className="text-[11px] text-slate-400">⚠️ 이름·전화번호 같은 개인정보는 적지 마세요.</p>
              <Button onClick={send} disabled={sending || !prompt.trim() || remaining <= 0}>
                {sending ? "만드는 중..." : "AI에게 요청 ▶"}
              </Button>
            </div>
          </Card>

          <details className="rounded-xl border border-slate-200 bg-white p-3 text-xs">
            <summary className="cursor-pointer font-bold text-slate-600">📄 AI가 함께 보는 내 설계서(spec.md)</summary>
            <pre className="mt-2 max-h-72 overflow-auto whitespace-pre-wrap text-[11px] text-slate-600">{buildSpecMd(project)}</pre>
          </details>
        </div>

        {/* 오른쪽: 미리보기 */}
        <div className="lg:sticky lg:top-4 lg:self-start">
          <Card className="flex flex-col">
            <div className="mb-2 flex items-center justify-between gap-2">
              <p className="text-sm font-black">
                🖥️ 미리보기 {shown ? <span className="font-normal text-slate-400">· {shown.n}번째 버전{shown.id === currentId ? " (지금 버전)" : ""}</span> : null}
              </p>
              {shown?.html && <HtmlArtifactButton html={shown.html} title={`${project.requestTitle} · ${shown.n}번째 버전`} label="↗ 크게 보기" className="text-xs font-bold text-brand underline" />}
            </div>
            {shown?.html ? (
              <iframe
                ref={frameRef}
                key={shown.id}
                title="미리보기"
                srcDoc={withPreviewShims(shown.html)}
                sandbox="allow-scripts allow-forms allow-modals"
                className="h-[60vh] w-full rounded-xl border border-slate-200 bg-white"
              />
            ) : (
              <div className="flex h-[60vh] items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50 text-sm text-slate-400">
                첫 요청을 보내면 여기에 화면이 나타나요.
              </div>
            )}
            {previewErrors.length > 0 && (
              <div className="mt-2 rounded-lg border border-red-200 bg-red-50 p-2 text-xs text-red-700">
                <p className="font-bold">⚠️ 미리보기에서 앱 오류가 났어요 ({previewErrors.length})</p>
                <ul className="mt-1 list-inside list-disc">
                  {previewErrors.map((m) => (
                    <li key={m} className="break-all">{m}</li>
                  ))}
                </ul>
                <button onClick={writeFixPrompt} className="mt-1.5 rounded-full bg-red-600 px-3 py-1 text-[11px] font-bold text-white">
                  🛠 오류 고치기 요청 쓰기
                </button>
                <span className="ml-2 text-[11px] text-red-500">요청 칸에 채워져요. 확인하고 직접 보내세요.</span>
              </div>
            )}
                        {a11y.length > 0 && (
              <details className="mt-2 rounded-lg bg-slate-50 p-2 text-xs" open>
                <summary className="cursor-pointer font-bold text-slate-600">
                  ♿ 간이 접근성 점검 ({a11y.filter((i) => i.ok).length}/{a11y.length}) — 자동 점검은 참고용, 직접 써 보며 확인해요
                </summary>
                <ul className="mt-1 space-y-0.5">
                  {a11y.map((i) => (
                    <li key={i.id} className={i.ok ? "text-emerald-700" : "text-amber-700"}>
                      {i.ok ? "✅" : "⚠️"} {i.label} <span className="text-slate-400">— {i.detail}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </Card>

          <div className="mt-3">
            <Button className="w-full" disabled={logs.length === 0} onClick={goNext}>
              {project.codingFirstDone ? "다음 단계: 검토·개선하고 제출하기 →" : "이 버전으로 마무리 → 검토·개선 & 제출"}
            </Button>
            <p className="mt-1 text-center text-[11px] text-slate-400">제출 화면에서도 언제든 이전 단계로 돌아와 더 고칠 수 있어요.</p>
          </div>
        </div>
      </div>

      {celebrate && <StampCelebration stamp={5} onDone={() => setCelebrate(false)} />}
    </main>
  );
}
