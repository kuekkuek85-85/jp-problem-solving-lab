"use client";

import { hidesDesignDiagrams, isContestLab } from "@/lib/constants";
import { useEffect, useRef, useState } from "react";
import { doc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { projectPath } from "@/lib/paths";
import { advanceProject } from "@/lib/actions";
import type { PrdData, ProjectDoc, StudentDoc } from "@/lib/types";
import { Button, Card, Field, Input, Textarea } from "@/components/ui";
import { StampCelebration } from "./StampCelebration";
import { DesignDiagrams } from "./DesignDiagrams";
import { USER_OPTIONS } from "./PrdStage";

const TYPE_LABEL: Record<string, string> = { feature: "기능", data: "데이터", ethics: "윤리" };

export function GrillmeStage({
  sessionCode,
  student,
  project,
}: {
  sessionCode: string;
  student: StudentDoc;
  project: ProjectDoc;
}) {
  // 답변(answer) → 설계도 다듬기(revise) 2단계 서브플로우
  const [phase, setPhase] = useState<"answer" | "revise">("answer");
  const [loading, setLoading] = useState(false);
  const [answers, setAnswers] = useState<string[]>(project.grillme.answers.length ? project.grillme.answers : []);
  const [celebrate, setCelebrate] = useState(false);
  const [error, setError] = useState("");

  const hasQuestions = project.grillme.questions.length > 0;

  async function startGrillme() {
    // 호출 시점에 이미 질문이 있었다면 '재도전'(질문이 바뀜) → 답을 비운다. 첫 호출이면 그사이 적은 답을 지키기.
    const isRetry = hasQuestions;
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/grillme", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sessionCode, studentId: student.studentId, projectId: project.id }),
      });
      const data = await res.json();
      if (!data.ok) {
        setError(data.error ?? "AI 검토 호출에 실패했어요.");
        return;
      }
      // 질문은 Firestore 스냅샷으로 먼저 화면에 뜰 수 있다. 그사이 학생이 적은 답을 지우지 않도록,
      // 첫 호출이면 이미 적은 칸은 그대로 두고, 재도전으로 질문이 바뀐 경우에만 비운다.
      setAnswers((prev) => data.questions.map((_: unknown, i: number) => (isRetry ? "" : prev[i] ?? "")));
    } finally {
      setLoading(false);
    }
  }

  function updateAnswer(i: number, value: string) {
    setAnswers((prev) => {
      const next = [...prev];
      next[i] = value;
      return next;
    });
  }

  async function saveAnswers() {
    await updateDoc(doc(db, projectPath(sessionCode, student.studentId, project.id)), {
      "grillme.answers": answers,
    });
  }

  const allAnswered = hasQuestions && answers.length === project.grillme.questions.length && answers.every((a) => a.trim());

  async function goToRevise() {
    if (!allAnswered) return;
    await saveAnswers();
    setPhase("revise");
  }

  if (phase === "revise") {
    return (
      <ReviseStage
        sessionCode={sessionCode}
        student={student}
        project={project}
        answers={answers}
        onBack={() => setPhase("answer")}
        onDone={() => setCelebrate(true)}
        celebrate={celebrate}
        onCelebrateDone={() => setCelebrate(false)}
      />
    );
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-6">
      <Card>
        <h2 className="mb-1 text-lg font-black">AI 검토</h2>
        <p className="mb-5 text-sm text-slate-500">
          AI 코치가 내 설계도의 허점을 날카롭게 질문해요. 답변한 다음, 그 내용을 설계도에 반영할 거예요. (호출 {project.grillme.callCount}/2회 사용)
        </p>

        {!hasQuestions && (
          <Button className="w-full" onClick={startGrillme} disabled={loading || project.grillme.callCount >= 2}>
            {loading ? "AI 검토 준비 중..." : "AI 검토 시작"}
          </Button>
        )}

        {error && <p className="mt-2 text-sm font-bold text-red-600">{error}</p>}

        {hasQuestions && (
          <div className="space-y-5">
            {project.grillme.questions.map((q, i) => (
              <div key={i} className={`rounded-xl border p-4 ${q.type === "ethics" ? "border-amber-300 bg-amber-50" : "border-slate-200"}`}>
                <div className="mb-2 flex items-center gap-2">
                  {q.type === "ethics" && <span title="윤리 질문">🛡️</span>}
                  <span className="text-xs font-bold text-slate-400">{TYPE_LABEL[q.type] ?? q.type}</span>
                </div>
                <p className="mb-2 font-bold text-slate-800">{q.text}</p>
                <Textarea rows={2} value={answers[i] ?? ""} onChange={(e) => updateAnswer(i, e.target.value)} placeholder="답변을 적어보세요" />
              </div>
            ))}

            <div className="flex gap-2">
              {project.grillme.callCount < 2 && (
                <Button variant="secondary" className="flex-1" onClick={startGrillme} disabled={loading}>
                  {loading ? "재도전 중..." : "다시 질문받기 (재도전)"}
                </Button>
              )}
              <Button className="flex-1" disabled={!allAnswered} onClick={goToRevise}>
                답변 완료 → 설계도 다듬기
              </Button>
            </div>
          </div>
        )}
      </Card>

      {celebrate && <StampCelebration stamp={3} onDone={() => setCelebrate(false)} />}
    </main>
  );
}

// ── 답변을 바탕으로 설계도 핵심 항목을 학생이 직접 수정하는 단계 ──────────
function ReviseStage({
  sessionCode,
  student,
  project,
  answers,
  onBack,
  onDone,
  celebrate,
  onCelebrateDone,
}: {
  sessionCode: string;
  student: StudentDoc;
  project: ProjectDoc;
  answers: string[];
  onBack: () => void;
  onDone: () => void;
  celebrate: boolean;
  onCelebrateDone: () => void;
}) {
  const [prd, setPrd] = useState<PrdData>(project.prd);
  const [saving, setSaving] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // 자동 저장(1.5초 디바운스) — 이탈해도 수정 내용이 유지되도록
  useEffect(() => {
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      updateDoc(doc(db, projectPath(sessionCode, student.studentId, project.id)), { prd }).catch(() => {});
    }, 1500);
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prd]);

  function setCore(i: number, value: string) {
    setPrd((prev) => {
      const next = [...prev.coreFeatures];
      next[i] = value;
      return { ...prev, coreFeatures: next };
    });
  }

  function setEthicsNote(key: "privacy" | "copyright" | "fairness", value: string) {
    setPrd((prev) => ({
      ...prev,
      ethicsCheck: { ...prev.ethicsCheck, [key]: { ...prev.ethicsCheck[key], note: value } },
    }));
  }

  const contest = isContestLab(sessionCode);

  async function finish() {
    setSaving(true);
    try {
      await advanceProject({
        sessionCode,
        studentId: student.studentId,
        projectId: project.id,
        stamp: 3,
        nextStep: "coding",
        projectFields: { prd },
      });
      onDone();
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="mx-auto max-w-2xl px-4 py-6">
      <Card>
        <h2 className="mb-1 text-lg font-black">설계도 다듬기</h2>
        <p className="mb-4 text-sm text-slate-500">
          AI 검토에서 답한 내용을 바탕으로 설계도를 조금 더 탄탄하게 고쳐보세요. 바뀐 설계도가 바이브 코딩에 그대로 쓰여요.
        </p>

        {/* 내 답변 참고 */}
        <div className="mb-5 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <p className="mb-2 text-xs font-bold text-slate-400">방금 내가 답한 내용</p>
          <ul className="space-y-2 text-sm text-slate-700">
            {project.grillme.questions.map((q, i) => (
              <li key={i}>
                <span className="font-bold">{q.type === "ethics" ? "🛡️ " : ""}Q.</span> {q.text}
                <div className="mt-0.5 text-slate-500">↳ {answers[i]}</div>
              </li>
            ))}
          </ul>
        </div>

        {/* 설계도 전체 항목을 다시 보여주고 고칠 수 있게(대회는 간소화한 7개 항목) */}
        <div className="space-y-4">
          <Field label="1. 문제 상황">
            <Textarea rows={2} value={prd.problem || project.analyze.what} onChange={(e) => setPrd({ ...prd, problem: e.target.value })} />
          </Field>

          <Field label="2. 해결 아이디어 한 줄 소개">
            <Input value={prd.oneLiner} onChange={(e) => setPrd({ ...prd, oneLiner: e.target.value })} />
          </Field>

          <Field label="3. 사용하는 사람">
            <div className="mb-2 flex flex-wrap gap-2">
              {USER_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() =>
                    setPrd({ ...prd, users: prd.users.includes(opt) ? prd.users.filter((u) => u !== opt) : [...prd.users, opt] })
                  }
                  className={`rounded-full border px-3 py-1 text-xs font-bold ${
                    prd.users.includes(opt) ? "border-brand-soft bg-brand/5 text-brand-deep" : "border-slate-200 text-slate-500"
                  }`}
                >
                  {opt}
                </button>
              ))}
            </div>
            <Input value={prd.usersNote} onChange={(e) => setPrd({ ...prd, usersNote: e.target.value })} placeholder="구체적으로 설명해주세요" />
          </Field>

          <Field label="4. 꼭 필요한 기능 3가지 (순위)">
            <div className="space-y-2">
              {[0, 1, 2].map((i) => (
                <Input key={i} value={prd.coreFeatures[i] ?? ""} onChange={(e) => setCore(i, e.target.value)} placeholder={`${i + 1}순위 기능`} />
              ))}
            </div>
          </Field>

          <Field label="5. 있으면 좋은 기능">
            <Input value={prd.niceToHave} onChange={(e) => setPrd({ ...prd, niceToHave: e.target.value })} />
          </Field>

          {!contest && (
            <Field label="6. AI 기능 넣기" hint="불필요도 정답일 수 있어요!">
              <div className="mb-2 flex gap-2">
                {(["yes", "no"] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setPrd({ ...prd, aiFeature: { ...prd.aiFeature, needed: v } })}
                    className={`flex-1 rounded-lg border px-3 py-2 text-sm font-bold ${
                      prd.aiFeature.needed === v ? "border-brand-soft bg-brand/5 text-brand-deep" : "border-slate-200 text-slate-500"
                    }`}
                  >
                    {v === "yes" ? "필요해요" : "불필요해요"}
                  </button>
                ))}
              </div>
              {prd.aiFeature.needed === "yes" && (
                <Input
                  value={prd.aiFeature.description}
                  onChange={(e) => setPrd({ ...prd, aiFeature: { ...prd.aiFeature, description: e.target.value } })}
                  placeholder="어떤 AI 기능인가요?"
                />
              )}
            </Field>
          )}

          <Field label={contest ? "6. 화면 묘사하기" : "7. 화면 그리기"}>
            <Textarea rows={3} value={prd.screen} onChange={(e) => setPrd({ ...prd, screen: e.target.value })} placeholder="화면 구성을 글로 설명해보세요" />
          </Field>

          <Field label={contest ? "7. 저장할 정보 (추후 캔바 시트를 활용해서 저장해 주세요.)" : "8. 저장할 정보"}>
            <Input value={prd.dataToStore} onChange={(e) => setPrd({ ...prd, dataToStore: e.target.value })} />
          </Field>

          {!contest && (
            <>
              <Field label="9. 성공의 기준">
                <Input value={prd.successMetric} onChange={(e) => setPrd({ ...prd, successMetric: e.target.value })} />
              </Field>

              <Field label="✅ 수용 기준 (완성 판단 체크리스트)" hint="한 줄에 하나씩, '검증 가능한' 문장으로.">
                <Textarea rows={4} value={prd.acceptanceCriteria ?? ""} onChange={(e) => setPrd({ ...prd, acceptanceCriteria: e.target.value })} />
              </Field>

              <Field label="10. 지켜야 할 것 (윤리 체크 보완)">
                <div className="space-y-2">
                  <Input value={prd.ethicsCheck.privacy.note} onChange={(e) => setEthicsNote("privacy", e.target.value)} placeholder="🔒 개인정보 — 어떻게 지킬까요?" />
                  <Input value={prd.ethicsCheck.copyright.note} onChange={(e) => setEthicsNote("copyright", e.target.value)} placeholder="©️ 저작권 — 어떻게 지킬까요?" />
                  <Input value={prd.ethicsCheck.fairness.note} onChange={(e) => setEthicsNote("fairness", e.target.value)} placeholder="🤝 공정성 — 어떻게 지킬까요?" />
                </div>
              </Field>
            </>
          )}
        </div>

        <div className="mt-6 flex gap-2">
          <Button variant="secondary" className="flex-1" onClick={onBack} disabled={saving}>
            ← 답변 다시 보기
          </Button>
          <Button className="flex-1" onClick={finish} disabled={saving}>
            {saving ? "반영 중..." : "설계도 반영 완료 → 다음 단계"}
          </Button>
        </div>
      </Card>

      {/* 교내 대회는 학생 수준을 고려해 플로우·스키마·태스크를 숨긴다 */}
      {!hidesDesignDiagrams(sessionCode) && prd.oneLiner.trim() && (
        <div className="mt-4">
          <DesignDiagrams sessionCode={sessionCode} studentId={student.studentId} project={project} />
        </div>
      )}

      {celebrate && <StampCelebration stamp={3} onDone={onCelebrateDone} />}
    </main>
  );
}
