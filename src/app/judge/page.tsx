"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { CONTEST_LAB_ID, CONTEST_LABEL } from "@/lib/constants";
import { useStudents, useSubmissions } from "@/lib/hooks";
import { JudgingPanel } from "@/components/teacher/ContestPanels";

// 대회 심사위원 전용 페이지: 교사가 발급한 링크(/judge?code=...)로 들어와 '심사'만 한다. 교사 PIN 불필요.
function JudgeInner() {
  const code = useSearchParams().get("code") ?? "";
  const [checked, setChecked] = useState<"checking" | "ok" | "bad">("checking");
  const state = code ? checked : "bad";
  const submissions = useSubmissions(state === "ok" ? CONTEST_LAB_ID : null);
  const students = useStudents(state === "ok" ? CONTEST_LAB_ID : null);

  useEffect(() => {
    if (!code) return;
    fetch("/api/teacher/contest", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionCode: CONTEST_LAB_ID, pin: code, action: "judgeCheck" }),
    })
      .then((r) => r.json())
      .then((d) => setChecked(d.ok ? "ok" : "bad"))
      .catch(() => setChecked("bad"));
  }, [code]);

  return (
    <main className="flex-1">
      <header className="border-b border-slate-200 bg-white px-4 py-4">
        <div className="mx-auto max-w-6xl">
          <h1 className="font-black text-slate-900">🧑‍⚖️ 심사위원 채점 — {CONTEST_LABEL}</h1>
          <p className="text-xs text-slate-500">
            ① 위에서 본인 이름 선택 → ② 왼쪽 목록에서 작품 선택 → ③ 작품·과정 기록 확인 → ④ 기준별 상/중/하 선택 후 저장.{" "}
            <a href="/contest-rubric" target="_blank" rel="noopener noreferrer" className="font-bold text-brand underline">
              📊 채점 기준표 ↗
            </a>
          </p>
        </div>
      </header>
      <div className="mx-auto max-w-6xl px-4 py-4">
        {state === "checking" && <p className="text-sm text-slate-400">링크 확인 중…</p>}
        {state === "bad" && (
          <p className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm font-bold text-red-700">
            심사위원 링크가 올바르지 않거나 만료됐어요. 대회 담당 선생님께 새 링크를 받아 주세요.
          </p>
        )}
        {state === "ok" && <JudgingPanel sessionCode={CONTEST_LAB_ID} pin={code} submissions={submissions} students={students} judgeOnly />}
      </div>
    </main>
  );
}

export default function JudgePage() {
  return (
    <Suspense>
      <JudgeInner />
    </Suspense>
  );
}
