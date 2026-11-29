"use client";

import { useEffect, useState } from "react";
import { loadTeacherPin, saveTeacherPin } from "@/lib/local-auth";
import { LAB_ID, ACTIVE_TRAINING_LAB_ID, CONTEST_LAB_ID, CONTEST_LABEL, contestIsDefaultNow, parentIsDefaultNow, TRAINING_COHORTS, trainingLabel } from "@/lib/constants";
import { useHelpRequests, usePresentation, useRequests, useSession, useStudents, useSubmissions, useReflections } from "@/lib/hooks";
import { Button, Card, Input, Spinner } from "@/components/ui";
import { StageControlBar } from "@/components/teacher/StageControlBar";
import { RosterGrid } from "@/components/teacher/RosterGrid";
import { RequestManager } from "@/components/teacher/RequestManager";
import { HelpQueue } from "@/components/teacher/HelpQueue";
import { SlidesPanel } from "@/components/teacher/SlidesPanel";
import { ReflectionsPanel } from "@/components/teacher/ReflectionsPanel";
import { PresentationControl } from "@/components/teacher/PresentationControl";
import { PromptGuide } from "@/components/teacher/PromptGuide";
import { OfficeView } from "@/components/teacher/OfficeView";
import { AwardsPanel } from "@/components/teacher/AwardsPanel";
import { ContestControl, JudgingPanel } from "@/components/teacher/ContestPanels";

type Tab = "roster" | "requests" | "help" | "slides" | "present" | "reflections" | "prompt" | "awards" | "judging";
type Mode = "student" | "training" | "contest";

export default function TeacherPage() {
  const [pin, setPin] = useState<string | null>(() => loadTeacherPin());
  // 마지막으로 보던 모드(학생용/교사 연수용)를 기억해 새로고침해도 유지한다.
  // 11/30 대회 전에는 '🏆 대회', 대회 후~당일 밤(학부모 연수)에는 '교사 연수용'(기수 기본값=학부모 세션)으로 시작.
  // 그 외에는 마지막으로 보던 모드를 복원.
  const [mode, setModeState] = useState<Mode>(() => {
    if (contestIsDefaultNow()) return "contest";
    if (parentIsDefaultNow()) return "training";
    try {
      const v = localStorage.getItem("jp-teacher-mode");
      return v === "training" || v === "contest" ? v : "student";
    } catch {
      return "student";
    }
  });
  const setMode = (m: Mode) => {
    setModeState(m);
    try {
      localStorage.setItem("jp-teacher-mode", m);
    } catch {}
  };
  const [cohortId, setCohortId] = useState<string>(ACTIVE_TRAINING_LAB_ID); // 교사 연수 기수(기본: 현재 진행 기수)

  if (!pin) {
    return <PinGate onAuthed={setPin} />;
  }

  const sessionCode = mode === "training" ? cohortId : mode === "contest" ? CONTEST_LAB_ID : LAB_ID;
  return (
    <Dashboard
      key={sessionCode}
      sessionCode={sessionCode}
      pin={pin}
      mode={mode}
      setMode={setMode}
      cohortId={cohortId}
      setCohortId={setCohortId}
    />
  );
}

function PinGate({ onAuthed }: { onAuthed: (pin: string) => void }) {
  const [value, setValue] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      // 연구소가 없으면 개소, 있으면 그대로 입장(멱등). PIN 검증도 이 라우트에서 수행.
      const res = await fetch("/api/teacher/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: value }),
      });
      const data = await res.json();
      if (!data.ok) {
        setError(data.error ?? "PIN이 올바르지 않아요.");
        return;
      }
      saveTeacherPin(value);
      onAuthed(value);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex flex-1 items-center justify-center px-4">
      <Card className="w-full max-w-sm">
        <h2 className="mb-3 text-lg font-black">연구소장 인증</h2>
        <form onSubmit={submit} className="space-y-3">
          <Input type="password" value={value} onChange={(e) => setValue(e.target.value)} placeholder="PIN" autoFocus />
          {error && <p className="text-sm font-bold text-red-600">{error}</p>}
          <Button type="submit" disabled={loading} className="w-full">
            {loading ? "확인 중..." : "입장"}
          </Button>
        </form>
      </Card>
    </main>
  );
}

function Dashboard({
  sessionCode,
  pin,
  mode,
  setMode,
  cohortId,
  setCohortId,
}: {
  sessionCode: string;
  pin: string;
  mode: Mode;
  setMode: (m: Mode) => void;
  cohortId: string;
  setCohortId: (id: string) => void;
}) {
  const [tab, setTab] = useState<Tab>("roster");
  const [rosterView, setRosterView] = useState<"office" | "card">("office");
  // 선택한 모드의 연구소(main/training)가 없으면 개소(해당 모드 시드 포함). 멱등.
  useEffect(() => {
    fetch("/api/teacher/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pin, sessionCode }),
    }).catch(() => {});
  }, [pin, sessionCode]);
  const { session, loading } = useSession(sessionCode);
  const students = useStudents(sessionCode);
  const requests = useRequests(sessionCode);
  const helpRequests = useHelpRequests(sessionCode);
  const reflections = useReflections(sessionCode);
  const presentation = usePresentation(sessionCode);
  const submissions = useSubmissions(sessionCode);

  async function closeLab() {
    if (!confirm(`[${modeLabel}] 연구소를 마감할까요? 해당 참가자 화면이 모두 수료증 화면으로 전환돼요.`)) return;
    await fetch("/api/teacher/close-lab", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionCode, pin }),
    });
  }

  const modeLabel = mode === "training" ? trainingLabel(sessionCode) : mode === "contest" ? CONTEST_LABEL : "수업";
  async function resetData() {
    if (!confirm(`[${modeLabel}] 참가자 데이터(참가자·설계도·제출물·발표·성찰·도움요청)를 모두 삭제할까요?\n\n공식 의뢰와 브리핑 슬라이드는 그대로 유지돼요. 다른 기수·학생용 데이터는 영향받지 않아요.`)) return;
    if (!confirm("정말 초기화할까요? 마지막 확인이에요.")) return;
    const res = await fetch("/api/teacher/reset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionCode, pin }),
    });
    const data = await res.json().catch(() => ({ ok: false, error: "응답을 읽지 못했어요." }));
    if (data.ok) {
      const d = data.deleted ?? {};
      alert(
        `[${modeLabel}] 초기화 완료!\n\n삭제: 참가자 ${d.students ?? 0}명 · 제출물 ${d.submissions ?? 0}건 · 반응 ${d.reactions ?? 0}건 · 성찰 ${d.reflections ?? 0}건 · 도움요청 ${d.helpRequests ?? 0}건 · 제보 의뢰 ${d.proposedRequests ?? 0}건`
      );
    } else {
      alert(`초기화 실패: ${data.error ?? "알 수 없는 오류"}`);
    }
  }

  if (loading || !session) {
    return (
      <main className="flex flex-1 items-center justify-center">
        <Spinner />
      </main>
    );
  }

  const openHelpCount = helpRequests.filter((h) => h.status !== "resolved").length;
  const redCount = students.filter((s) => s.trafficLight === "red").length;

  return (
    <div>
      <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 pt-3">
        <span className="text-xs font-bold text-slate-400">모드</span>
        <div className="inline-flex rounded-full bg-slate-200 p-1 text-xs font-bold">
          <button
            onClick={() => setMode("student")}
            className={`rounded-full px-4 py-1.5 ${mode === "student" ? "bg-white text-brand-deep shadow" : "text-slate-500"}`}
          >
            🎒 수업
          </button>
          <button
            onClick={() => setMode("training")}
            className={`rounded-full px-4 py-1.5 ${mode === "training" ? "bg-white text-amber-700 shadow" : "text-slate-500"}`}
          >
            🧑‍🏫 연수
          </button>
          <button
            onClick={() => setMode("contest")}
            className={`rounded-full px-4 py-1.5 ${mode === "contest" ? "bg-white text-amber-700 shadow" : "text-slate-500"}`}
          >
            🏆 대회
          </button>
        </div>
        {mode === "training" && (
          <div className="inline-flex rounded-full bg-amber-100 p-1 text-xs font-bold">
            {TRAINING_COHORTS.map((c) => (
              <button
                key={c.id}
                onClick={() => setCohortId(c.id)}
                className={`rounded-full px-3 py-1.5 ${cohortId === c.id ? "bg-white text-amber-800 shadow" : "text-amber-600/70"}`}
              >
                {c.short ?? `${c.no}기`} ({c.date})
              </button>
            ))}
          </div>
        )}
        <span className="text-xs text-slate-400">
          {mode === "training" ? `${trainingLabel(sessionCode)} · 이름 입장 데이터` : mode === "contest" ? `${CONTEST_LABEL} · 대회 참가 데이터` : "학생 데이터(학번 입장)"} — 서로 분리돼요
        </span>
      </div>

      <StageControlBar sessionCode={sessionCode} pin={pin} session={session} onCloseLab={closeLab} onReset={resetData} />

      <div className="mx-auto max-w-6xl px-4 py-4">
        <div className="mb-4 flex items-center justify-between">
          <div className="text-sm text-slate-500">{mode === "student" ? "연구원" : "참가자"} {students.length}명</div>
          {mode !== "contest" && (
            <a href={mode !== "student" ? `/gallery?lab=${sessionCode}` : "/gallery"} target="_blank" className="text-xs font-bold text-brand underline">
              참관자용 해결 보고회 링크 →
            </a>
          )}
        </div>

        {mode === "contest" && <ContestControl sessionCode={sessionCode} pin={pin} session={session} requests={requests} />}

        <div className="mb-4 flex flex-wrap gap-2 text-sm font-bold">
          <TabButton active={tab === "roster"} onClick={() => setTab("roster")}>
            연구원 현황 {redCount > 0 && <span className="ml-1 text-red-500">🔴{redCount}</span>}
          </TabButton>
          <TabButton active={tab === "requests"} onClick={() => setTab("requests")}>
            의뢰 관리
          </TabButton>
          {mode !== "contest" && (
          <TabButton active={tab === "help"} onClick={() => setTab("help")}>
            Help Me 큐 {openHelpCount > 0 && <span className="ml-1 text-amber-600">{openHelpCount}</span>}
          </TabButton>
          )}
          <TabButton active={tab === "slides"} onClick={() => setTab("slides")}>
            브리핑 슬라이드
          </TabButton>
          {mode !== "contest" && (
            <TabButton active={tab === "present"} onClick={() => setTab("present")}>
              발표회 {presentation?.activeSubmissionId && <span className="ml-1 text-brand">🎤</span>}
            </TabButton>
          )}
          {mode !== "contest" && (
            <TabButton active={tab === "reflections"} onClick={() => setTab("reflections")}>
              성찰 후기 ({reflections.length})
            </TabButton>
          )}
          {mode === "training" && (
            <TabButton active={tab === "prompt"} onClick={() => setTab("prompt")}>
              🧭 프롬프트 가이드
            </TabButton>
          )}
          {mode === "training" && (
            <TabButton active={tab === "awards"} onClick={() => setTab("awards")}>
              🎁 시상
            </TabButton>
          )}
          {mode === "contest" && (
            <TabButton active={tab === "judging"} onClick={() => setTab("judging")}>
              🏅 심사 ({submissions.length})
            </TabButton>
          )}
        </div>

        {tab === "roster" && (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="inline-flex rounded-full bg-slate-200 p-1 text-xs font-bold">
                <button
                  onClick={() => setRosterView("office")}
                  className={`rounded-full px-4 py-1.5 ${rosterView === "office" ? "bg-white text-brand-deep shadow" : "text-slate-500"}`}
                >
                  🏢 사무실
                </button>
                <button
                  onClick={() => setRosterView("card")}
                  className={`rounded-full px-4 py-1.5 ${rosterView === "card" ? "bg-white text-brand-deep shadow" : "text-slate-500"}`}
                >
                  🗂️ 카드
                </button>
              </div>
              {rosterView === "office" && (
                <a
                  href={mode !== "student" ? `/office?lab=${sessionCode}` : "/office"}
                  target="_blank"
                  className="text-xs font-bold text-brand underline"
                >
                  송출용 전체화면 →
                </a>
              )}
            </div>
            {rosterView === "office" ? (
              <OfficeView students={students} submissions={submissions} />
            ) : (
              <RosterGrid sessionCode={sessionCode} pin={pin} students={students} helpRequests={helpRequests} />
            )}
          </div>
        )}
        {tab === "requests" && <RequestManager sessionCode={sessionCode} pin={pin} requests={requests} students={students} submissions={submissions} />}
        {tab === "help" && mode !== "contest" && <HelpQueue sessionCode={sessionCode} helpRequests={helpRequests} />}
        {tab === "slides" && <SlidesPanel sessionCode={sessionCode} pin={pin} session={session} />}
        {tab === "present" && <PresentationControl sessionCode={sessionCode} presentation={presentation} />}
        {tab === "reflections" && <ReflectionsPanel sessionCode={sessionCode} reflections={reflections} students={students} />}
        {tab === "prompt" && <PromptGuide />}
        {tab === "awards" && <AwardsPanel students={students} submissions={submissions} reflections={reflections} />}
        {tab === "judging" && <JudgingPanel sessionCode={sessionCode} pin={pin} submissions={submissions} students={students} />}
      </div>
    </div>
  );
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      className={`rounded-full px-4 py-2 transition ${active ? "bg-brand text-white" : "bg-white text-slate-600 border border-slate-200"}`}
    >
      {children}
    </button>
  );
}
