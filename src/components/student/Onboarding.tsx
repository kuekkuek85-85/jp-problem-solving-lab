"use client";

import { useState } from "react";
import { doc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { studentPath } from "@/lib/paths";
import {
  DIAGNOSTIC_QUESTIONS,
  ETHICS_PLEDGE_ITEMS,
  TRAINING_TOOLS,
  TRAINING_TOOLS_PARENT,
  VIBE_CODING_ONELINE,
  isParentLab,
  levelFromScore,
  levelFromSurvey,
  peerText,
} from "@/lib/constants";
import { LEVEL_LABELS, type StudentDoc } from "@/lib/types";
import { Button, Card, Input, LevelBadge, Textarea } from "@/components/ui";

export function Onboarding({ sessionCode, student }: { sessionCode: string; student: StudentDoc }) {
  // 이름으로 입장한 교사 연수 참가자는 사전 설문(survey), 학생은 기존 자가진단(diagnostic)을 거친다.
  const isTraining = student.studentId.startsWith("edu-");
  // 학부모 연수는 설문 문구를 학부모용으로(담당 교과 → 자녀 학교급, 수업 도구 → 마음 교육 도구).
  const parent = isParentLab(sessionCode);
  const firstDone = isTraining ? !!student.trainingSurvey : !!student.diagnostic;
  const [step, setStep] = useState<"intro" | "ethics" | "ready">(firstDone ? "ethics" : "intro");

  // 학생 자가진단
  const [answers, setAnswers] = useState<number[]>(Array(DIAGNOSTIC_QUESTIONS.length).fill(-1));
  // 연수 설문
  const [subject, setSubject] = useState("");
  const [tools, setTools] = useState<string[]>([]);
  const [toolsOther, setToolsOther] = useState("");
  const [paidTools, setPaidTools] = useState("");
  const [vibeExperience, setVibeExperience] = useState<"yes" | "no" | "">("");
  const [vibeApps, setVibeApps] = useState("");
  const [workIdea, setWorkIdea] = useState("");
  const [antiOutsourcing, setAntiOutsourcing] = useState("");
  // 학부모: 평소 생성형 AI 사용 정도
  const [aiUsage, setAiUsage] = useState<"none" | "sometimes" | "often" | "">("");

  const [checked, setChecked] = useState<boolean[]>(Array(ETHICS_PLEDGE_ITEMS.length).fill(false));
  const [saving, setSaving] = useState(false);

  function toggleTool(t: string) {
    setTools((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
  }

  async function submitDiagnostic() {
    if (answers.some((a) => a < 0)) return;
    setSaving(true);
    const score = answers.reduce((a, b) => a + b, 0);
    await updateDoc(doc(db, studentPath(sessionCode, student.studentId)), {
      diagnostic: { answers, score },
      level: levelFromScore(score),
    });
    setSaving(false);
    setStep("ethics");
  }

  // 학부모: 바이브 코딩 경험 + 생성형 AI 사용 정도만 필수. 교사: 교과·경험·아이디어 필수.
  const surveyComplete = parent ? !!vibeExperience && !!aiUsage : !!subject.trim() && !!vibeExperience && !!workIdea.trim();
  async function submitSurvey() {
    if (!surveyComplete) return;
    setSaving(true);
    const survey = {
      subject: subject.trim(),
      tools,
      toolsOther: toolsOther.trim(),
      paidTools: paidTools.trim(),
      vibeExperience: vibeExperience as "yes" | "no",
      vibeApps: !parent && vibeExperience === "yes" ? vibeApps.trim() : "",
      workIdea: workIdea.trim(),
      antiOutsourcing: antiOutsourcing.trim(),
      ...(parent && aiUsage ? { aiUsage } : {}),
      submittedAt: Date.now(),
    };
    await updateDoc(doc(db, studentPath(sessionCode, student.studentId)), {
      trainingSurvey: survey,
      level: levelFromSurvey(survey),
    });
    setSaving(false);
    setStep("ethics");
  }

  async function submitEthics() {
    if (!checked.every(Boolean)) return;
    setSaving(true);
    await updateDoc(doc(db, studentPath(sessionCode, student.studentId)), {
      ethicsPledge: { checkedAll: true, pledgedAt: Date.now() },
      badges: student.badges.includes("ready") ? student.badges : [...student.badges, "ready"],
    });
    setSaving(false);
    setStep("ready");
  }

  return (
    <main className="mx-auto flex max-w-lg flex-1 flex-col justify-center px-4 py-10">
      {step === "intro" && !isTraining && (
        <Card>
          <h2 className="mb-1 text-lg font-black">연구원 등록 — 수준 자가 진단</h2>
          <p className="mb-5 text-sm text-slate-500">부담 갖지 말고 솔직하게 답해주세요. 등수나 비교는 없어요!</p>
          <div className="space-y-5">
            {DIAGNOSTIC_QUESTIONS.map((q, qi) => (
              <div key={q.id}>
                <p className="mb-2 text-sm font-bold text-slate-800">{q.text}</p>
                <div className="flex gap-2">
                  {q.options.map((opt, oi) => (
                    <button
                      key={oi}
                      onClick={() => setAnswers((prev) => prev.map((v, i) => (i === qi ? oi : v)))}
                      className={`flex-1 rounded-lg border px-2 py-2 text-xs font-bold transition ${
                        answers[qi] === oi
                          ? "border-brand-soft bg-brand/5 text-brand-deep"
                          : "border-slate-200 text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {opt}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <Button className="mt-6 w-full" disabled={saving || answers.some((a) => a < 0)} onClick={submitDiagnostic}>
            {saving ? "저장 중..." : "다음: AI 윤리 서약"}
          </Button>
        </Card>
      )}

      {step === "intro" && isTraining && parent && (
        <Card>
          <h2 className="mb-1 text-lg font-black">연수 참가 등록 — 사전 설문</h2>
          <p className="mb-5 text-sm text-slate-500">편하게 답해 주세요. 정답은 없어요. (1~2분)</p>

          <div className="space-y-6">
            <div>
              <p className="mb-2 text-sm font-bold text-slate-800">
                1. 자녀의 학교급·학년을 적어 주세요. <span className="font-normal text-slate-400">(선택)</span>
              </p>
              <Input value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="예: 중학교 1학년 / 초등 5학년 (이름은 적지 마세요)" />
            </div>

            <div>
              <p className="mb-1 text-sm font-bold text-slate-800">2. 바이브 코딩을 해 본 적이 있나요?</p>
              <p className="mb-2 text-xs text-slate-400">💡 {VIBE_CODING_ONELINE}</p>
              <div className="flex gap-2">
                {([
                  ["no", "아니요, 처음이에요"],
                  ["yes", "네, 해 본 적 있어요"],
                ] as const).map(([v, label]) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setVibeExperience(v)}
                    className={`flex-1 rounded-lg border px-2 py-2 text-xs font-bold transition ${
                      vibeExperience === v ? "border-brand-soft bg-brand/5 text-brand-deep" : "border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <p className="mb-2 text-sm font-bold text-slate-800">3. 평소 ChatGPT·Gemini 같은 생성형 AI를 얼마나 쓰시나요?</p>
              <div className="flex gap-2">
                {([
                  ["none", "아직 안 써 봤어요"],
                  ["sometimes", "가끔 써요"],
                  ["often", "자주 써요(주 1회 이상)"],
                ] as const).map(([v, label]) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setAiUsage(v)}
                    className={`flex-1 rounded-lg border px-2 py-2 text-xs font-bold transition ${
                      aiUsage === v ? "border-brand-soft bg-brand/5 text-brand-deep" : "border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {aiUsage && aiUsage !== "none" && (
              <div>
                <p className="mb-2 text-sm font-bold text-slate-800">4. 써 본 생성형 AI를 모두 골라 주세요. (복수 선택)</p>
                <div className="flex flex-wrap gap-2">
                  {TRAINING_TOOLS_PARENT.map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => toggleTool(t)}
                      className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                        tools.includes(t) ? "border-brand-soft bg-brand/5 text-brand-deep" : "border-slate-200 text-slate-600 hover:bg-slate-50"
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                <Input className="mt-2" value={toolsOther} onChange={(e) => setToolsOther(e.target.value)} placeholder="그 밖에 써 본 AI가 있다면 (선택)" />
              </div>
            )}

            <div>
              <p className="mb-2 text-sm font-bold text-slate-800">
                {aiUsage && aiUsage !== "none" ? 5 : 4}. 자녀가 생성형 AI를 쓸 때 걱정되거나 궁금한 점이 있나요?{" "}
                <span className="font-normal text-slate-400">(선택)</span>
              </p>
              <Textarea rows={2} value={antiOutsourcing} onChange={(e) => setAntiOutsourcing(e.target.value)} placeholder="예: 숙제를 AI에 다 맡길까 걱정돼요 / 어떻게 쓰게 해야 할지 궁금해요" />
            </div>

            <div>
              <p className="mb-2 text-sm font-bold text-slate-800">
                {aiUsage && aiUsage !== "none" ? 6 : 5}. 오늘 아이와의 소통·마음 교육을 위해 만들어 보고 싶은 것이 있나요?{" "}
                <span className="font-normal text-slate-400">(선택 — 의뢰 예시에서 골라도 돼요)</span>
              </p>
              <Textarea rows={2} value={workIdea} onChange={(e) => setWorkIdea(e.target.value)} placeholder="예: 아이와 매일 기분을 나누는 감정 일기 / 저녁 식탁 가족 대화 카드" />
            </div>
          </div>

          <Button className="mt-6 w-full" disabled={saving || !surveyComplete} onClick={submitSurvey}>
            {saving ? "저장 중..." : "다음: AI 윤리 서약"}
          </Button>
          {!surveyComplete && <p className="mt-2 text-center text-xs text-slate-400">2번(바이브 코딩 경험)·3번(생성형 AI 사용)은 꼭 답해 주세요.</p>}
        </Card>
      )}

      {step === "intro" && isTraining && !parent && (
        <Card>
          <h2 className="mb-1 text-lg font-black">연수 참가자 등록 — 사전 설문</h2>
          <p className="mb-5 text-sm text-slate-500">간단한 사전 설문이에요. 편하게 답해주세요.</p>

          <div className="space-y-6">
            <div>
              <p className="mb-2 text-sm font-bold text-slate-800">
                {parent ? (
                  <>
                    1. 자녀의 학교급·학년을 적어 주세요. <span className="font-normal text-slate-400">(선택)</span>
                  </>
                ) : (
                  "1. 담당 교과를 적어 주세요."
                )}
              </p>
              <Input
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                placeholder={parent ? "예: 중학교 1학년 / 초등 5학년 (이름은 적지 마세요)" : "예: 국어 / 수학 / 과학 / 영어 / 사회 / 음악 ..."}
              />
            </div>

            <div>
              <p className="mb-2 text-sm font-bold text-slate-800">2. 사용해 본 도구를 모두 골라 주세요. (복수 선택 가능)</p>
              <div className="flex flex-wrap gap-2">
                {(parent ? TRAINING_TOOLS_PARENT : TRAINING_TOOLS).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => toggleTool(t)}
                    className={`rounded-full border px-3 py-1.5 text-xs font-bold transition ${
                      tools.includes(t)
                        ? "border-brand-soft bg-brand/5 text-brand-deep"
                        : "border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {tools.includes(t) ? "✓ " : ""}
                    {t}
                  </button>
                ))}
              </div>
              <Input
                className="mt-2"
                value={toolsOther}
                onChange={(e) => setToolsOther(e.target.value)}
                placeholder="기타 — 사용해 본 다른 도구를 적어주세요 (선택)"
              />
            </div>

            <div>
              <p className="mb-1 text-sm font-bold text-slate-800">3. 실제로 유료 구독 중인 도구를 적어 주세요. <span className="font-normal text-slate-400">(선택)</span></p>
              <p className="mb-2 text-xs text-slate-400">여러 개면 쉼표(,)로 구분 — 예: ChatGPT Plus, Claude Pro, Gemini Advanced</p>
              <Textarea
                rows={2}
                value={paidTools}
                onChange={(e) => setPaidTools(e.target.value)}
                placeholder="예: ChatGPT Plus, Claude Pro, Gemini Advanced"
              />
            </div>

            <div>
              <p className="mb-2 text-sm font-bold text-slate-800">4. 바이브 코딩을 해 본 적 있나요?</p>
              <div className="flex gap-2">
                {(["yes", "no"] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setVibeExperience(v)}
                    className={`flex-1 rounded-lg border px-3 py-2 text-sm font-bold transition ${
                      vibeExperience === v
                        ? "border-brand-soft bg-brand/5 text-brand-deep"
                        : "border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {v === "yes" ? "있다" : "없다"}
                  </button>
                ))}
              </div>
            </div>

            {vibeExperience === "yes" && (
              <div>
                <p className="mb-2 text-sm font-bold text-slate-800">5. 바이브 코딩으로 만들어 본 앱을 적어 주세요.</p>
                <Textarea
                  rows={2}
                  value={vibeApps}
                  onChange={(e) => setVibeApps(e.target.value)}
                  placeholder="콤마(,)로 여러 개 작성 가능 — 예: 설문 집계 앱, 좌석 배치 도구"
                />
              </div>
            )}

            <div>
              <p className="mb-1 text-sm font-bold text-slate-800">{vibeExperience === "yes" ? 6 : 5}. {parent ? "오늘 만들고 싶은 마음 교육·가족 소통 도구 아이디어를 적어 주세요." : "오늘 만들고 싶은 교과 수업 플랫폼 / 수행평가 도구 아이디어를 적어 주세요."}</p>
              <p className="mb-2 text-xs text-slate-400">💡 {VIBE_CODING_ONELINE}</p>
              <Textarea
                rows={3}
                value={workIdea}
                onChange={(e) => setWorkIdea(e.target.value)}
                placeholder={parent ? "예: 아이와 매일 기분을 나누는 감정 일기 / 저녁 식탁 가족 대화 카드" : "예: 수업 중 개념 퀴즈를 내고 자동 채점·집계하는 웹 / 수행평가 루브릭 채점 도구"}
              />
            </div>

            <div>
              <p className="mb-2 text-sm font-bold text-slate-800">
                {vibeExperience === "yes" ? 7 : 6}.{" "}
                {parent
                  ? "자녀가 생성형 AI를 쓸 때 걱정되는 점이나, 생각을 AI에 맡기지 않도록 돕는 방법이 있다면?"
                  : "학생들이 생성형 AI를 사용할 때, 사고의 외주화를 막기 위해 어떤 노력을 하나요?"}{" "}
                <span className="font-normal text-slate-400">(선택)</span>
              </p>
              <Textarea
                rows={2}
                value={antiOutsourcing}
                onChange={(e) => setAntiOutsourcing(e.target.value)}
                placeholder={parent ? "가정에서의 생각을 자유롭게 적어 주세요 (선택)" : "평소 수업에서의 생각이나 방법을 자유롭게 적어주세요 (선택)"}
              />
            </div>
          </div>

          <Button className="mt-6 w-full" disabled={saving || !surveyComplete} onClick={submitSurvey}>
            {saving ? "저장 중..." : "다음: AI 윤리 서약"}
          </Button>
          {!surveyComplete && (
            <p className="mt-2 text-center text-xs text-slate-400">
              {parent ? "바이브 코딩 경험과 오늘 만들고 싶은 아이디어는 꼭 답해 주세요." : "1번(교과)·4번(경험)·6번(아이디어)은 꼭 답해주세요."}
            </p>
          )}
        </Card>
      )}

      {step === "ethics" && (
        <Card>
          <h2 className="mb-1 text-lg font-black">AI 윤리 가이드 체크 서약</h2>
          <p className="mb-5 text-sm text-slate-500">하나씩 읽고 체크해주세요. 전부 체크해야 다음으로 갈 수 있어요.</p>
          <div className="space-y-3">
            {ETHICS_PLEDGE_ITEMS.map((item, i) => (
              <label
                key={i}
                className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3 hover:bg-slate-50"
              >
                <input
                  type="checkbox"
                  checked={checked[i]}
                  onChange={(e) => setChecked((prev) => prev.map((v, idx) => (idx === i ? e.target.checked : v)))}
                  className="mt-0.5 h-4 w-4"
                />
                <span className="text-sm text-slate-800">✅ {item}</span>
              </label>
            ))}
          </div>
          <Button className="mt-6 w-full" disabled={saving || !checked.every(Boolean)} onClick={submitEthics}>
            {saving ? "저장 중..." : "서약하고 연구원증 받기"}
          </Button>
        </Card>
      )}

      {step === "ready" && (
        <Card className="text-center">
          <div className="text-5xl">🎖️</div>
          <h2 className="mt-3 text-lg font-black">연구원증 발급 완료!</h2>
          <div className="mt-3 flex justify-center">
            <LevelBadge level={student.level} />
          </div>
          <p className="mt-3 text-sm text-slate-500">{peerText(student.studentId, LEVEL_LABELS[student.level].tagline)}</p>
          <p className="mt-4 text-sm text-slate-500">잠시 후 의뢰 게시판이 열려요. {parent ? "강사의 안내를 기다려 주세요." : "선생님의 안내를 기다려주세요."}</p>
        </Card>
      )}
    </main>
  );
}
