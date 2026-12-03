"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { doc, getDoc, setDoc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { sessionPath, studentPath } from "@/lib/paths";
import { emptyStudent } from "@/lib/factories";
import { LAB_ID, ACTIVE_TRAINING_LAB_ID, CONTEST_LAB_ID, CONTEST_LABEL, contestIsDefaultNow, trainingLabel } from "@/lib/constants";
import { saveStudentAuth, saveTeacherPin } from "@/lib/local-auth";
import { Button, Card, Input } from "@/components/ui";
// 교장선생님 말씀(환영) 팝업은 2회차 수업부터 숨김. 다시 켜려면 아래 <WelcomePopup />를 복원.
// import { WelcomePopup } from "@/components/WelcomePopup";

export default function LandingPage() {
  // 대회 심사 기간: 첫 화면은 연구소장(교사) 탭이 기본(학생은 「연구원(학생)」을 눌러 입장).
  const [tab, setTab] = useState<"student" | "teacher">("teacher");

  return (
    <main className="flex flex-1 flex-col items-center justify-center px-4 py-10">
      <div className="mb-8 text-center">
        <div className="text-4xl mb-2">🔬🤖</div>
        <h1 className="text-2xl font-black text-slate-900">장평 문제해결연구소</h1>
        <p className="mt-1 text-sm text-slate-500">하트아이로봇 동아리 바이브 코딩 수업 플랫폼</p>
      </div>

      <div className="mb-4 inline-flex rounded-full bg-slate-200 p-1 text-sm font-bold">
        <button
          onClick={() => setTab("student")}
          className={`rounded-full px-5 py-2 transition ${tab === "student" ? "bg-white text-brand-deep shadow" : "text-slate-500"}`}
        >
          연구원(학생)
        </button>
        <button
          onClick={() => setTab("teacher")}
          className={`rounded-full px-5 py-2 transition ${tab === "teacher" ? "bg-white text-brand-deep shadow" : "text-slate-500"}`}
        >
          연구소장(교사)
        </button>
      </div>

      <Card className="w-full max-w-sm">{tab === "student" ? <StudentLogin /> : <TeacherLogin />}</Card>
    </main>
  );
}

// 이름만으로 입장(교사 연수 참가자용)할 때, 같은 이름이면 같은 계정으로 돌아오도록 이름에서 안정적인 ID를 만든다.
function idFromName(name: string): string {
  let h = 5381;
  for (let i = 0; i < name.length; i++) h = ((h << 5) + h + name.charCodeAt(i)) >>> 0;
  return "edu-" + h.toString(36);
}

function StudentLogin() {
  const router = useRouter();
  // 대회 기간에는 '🏆 대회 참가'가 기본 탭.
  const [mode, setMode] = useState<"studentNo" | "nameOnly" | "contest">(() => (contestIsDefaultNow() ? "contest" : "nameOnly"));
  const imeEnterRef = useRef(false);
  const [name, setName] = useState("");
  const [studentNo, setStudentNo] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");

    const trimmedName = name.trim();
    const no = studentNo.trim();

    if (!trimmedName) {
      setError("이름을 입력해주세요.");
      return;
    }
    // 이름만 입장(연수)은 학번 검증 생략. ID는 이름에서 생성하고 학번은 비움.
    // 로그인 방식으로 소속 연구소를 가른다: 학번 → 학생용(main), 이름 → 현재 진행 중인 교사 연수 기수.
    // 대회 → 대회 세션(학번 1~3학년), 학번 → 학생용(main), 이름 → 현재 교사 연수 기수.
    const lab = mode === "nameOnly" ? ACTIVE_TRAINING_LAB_ID : mode === "contest" ? CONTEST_LAB_ID : LAB_ID;
    const id = mode === "nameOnly" ? idFromName(trimmedName) : no;
    const noForDoc = mode === "nameOnly" ? "" : no;
    if (mode !== "nameOnly" && (no.length !== 5 || !/^\d{5}$/.test(no))) {
      setError("학번 5자리(예: 20301)를 입력해주세요.");
      return;
    }
    if (mode === "contest" && !/^[1-3](0[1-9]|1[0-9])(0[1-9]|[1-3][0-9])$/.test(no)) {
      setError("학번을 다시 확인해 주세요. (학년 1~3 · 반 2자리 · 번호 2자리, 예: 20301)");
      return;
    }

    setLoading(true);
    try {
      const sessionSnap = await getDoc(doc(db, sessionPath(lab)));
      if (!sessionSnap.exists()) {
        setError(
          mode === "nameOnly"
            ? "아직 연수가 열리지 않았어요. 진행 선생님께 확인해주세요."
            : mode === "contest"
            ? "아직 대회장이 열리지 않았어요. 감독 선생님 안내를 기다려 주세요."
            : "아직 연구소가 열리지 않았어요. 선생님께 확인해주세요."
        );
        setLoading(false);
        return;
      }

      const studentRef = doc(db, studentPath(lab, id));
      const studentSnap = await getDoc(studentRef);
      const now = Date.now();
      if (studentSnap.exists()) {
        // 대회: 다른 사람이 같은 학번으로 들어오지 못하게, 이미 등록된 이름과 다르면 막는다.
        const prevName = (studentSnap.data()?.name as string | undefined)?.trim();
        if (mode === "contest" && prevName && prevName.replace(/\s/g, "") !== trimmedName.replace(/\s/g, "")) {
          setError("이미 다른 이름으로 참가 중인 학번이에요. 학번을 확인하거나 감독 선생님께 알려 주세요.");
          setLoading(false);
          return;
        }
        await updateDoc(studentRef, { lastActiveAt: now, name: trimmedName });
      } else {
        await setDoc(studentRef, emptyStudent({ studentId: id, name: trimmedName, studentNo: noForDoc, now }));
      }

      saveStudentAuth({ studentId: id, name: trimmedName, lab });
      router.push("/student");
    } catch (err) {
      console.error(err);
      setError("입장 중 문제가 발생했어요. 다시 시도해주세요.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="inline-flex w-full rounded-full bg-slate-200 p-1 text-xs font-bold">
        <button
          type="button"
          onClick={() => { setMode("contest"); setError(""); }}
          className={`flex-1 rounded-full px-2 py-1.5 ${mode === "contest" ? "bg-white text-amber-700 shadow" : "text-slate-500"}`}
        >
          🏆 대회 참가
        </button>
        <button
          type="button"
          onClick={() => { setMode("studentNo"); setError(""); }}
          className={`flex-1 rounded-full px-3 py-1.5 ${mode === "studentNo" ? "bg-white text-brand-deep shadow" : "text-slate-500"}`}
        >
          학번으로 입장
        </button>
        <button
          type="button"
          onClick={() => { setMode("nameOnly"); setError(""); }}
          className={`flex-1 rounded-full px-3 py-1.5 ${mode === "nameOnly" ? "bg-white text-brand-deep shadow" : "text-slate-500"}`}
        >
          이름으로 입장(연수)
        </button>
      </div>

      {mode === "contest" && (
        <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
          <b>{CONTEST_LABEL}</b> 참가자 입장이에요. 학번과 이름을 정확히 입력하세요. (다시 들어오면 이어서 진행돼요)
        </p>
      )}
      {mode !== "nameOnly" && (
        <div>
          <label className="mb-1 block text-sm font-bold text-slate-800">학번 (5자리)</label>
          <Input
            value={studentNo}
            onChange={(e) => setStudentNo(e.target.value.replace(/\D/g, "").slice(0, 5))}
            placeholder="예: 20301 (2학년 3반 1번)"
            inputMode="numeric"
          />
        </div>
      )}
      <div>
        <label className="mb-1 block text-sm font-bold text-slate-800">이름</label>
        <Input
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="홍길동"
          // 한글 입력(IME) 조합 중 Enter는 조합 확정에만 쓰여 제출되지 않으므로, 조합이 끝난 Enter에서 제출한다.
          onKeyDown={(e) => {
            if (e.key === "Enter" && e.nativeEvent.isComposing) imeEnterRef.current = true;
          }}
          onKeyUp={(e) => {
            if (e.key === "Enter" && imeEnterRef.current) {
              imeEnterRef.current = false;
              e.currentTarget.form?.requestSubmit();
            }
          }}
        />
      </div>
      {mode === "nameOnly" && (
        <p className="text-xs text-slate-400">
          <span className="font-bold text-amber-700">{trainingLabel(ACTIVE_TRAINING_LAB_ID)}</span> 참가자는 성함만 입력하면 입장할 수 있어요. (같은 이름으로 다시 들어오면 이어서 진행돼요)
        </p>
      )}
      {error && <p className="text-sm font-bold text-red-600">{error}</p>}
      <Button type="submit" disabled={loading} className="w-full">
        {loading ? "입장하는 중..." : "연구소 입장하기"}
      </Button>
    </form>
  );
}

function TeacherLogin() {
  const router = useRouter();
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!pin) {
      setError("PIN을 입력해주세요.");
      return;
    }
    setLoading(true);
    try {
      // 연구소가 없으면 개소, 있으면 그대로 입장(멱등). PIN 검증도 이 라우트에서 수행.
      const res = await fetch("/api/teacher/session", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin }),
      });
      const data = await res.json();
      if (!data.ok) {
        setError(data.error ?? "입장에 실패했어요.");
        setLoading(false);
        return;
      }
      saveTeacherPin(pin);
      router.push("/teacher");
    } catch (err) {
      console.error(err);
      setError("입장 중 문제가 발생했어요.");
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <p className="text-sm text-slate-500">
        처음 입장하면 연구소가 자동으로 열리고 공식 의뢰가 등록돼요. 다시 입장하면 이어서 진행돼요.
      </p>
      <div>
        <label className="mb-1 block text-sm font-bold text-slate-800">PIN</label>
        <Input type="password" value={pin} onChange={(e) => setPin(e.target.value)} placeholder="교사 PIN" autoFocus />
      </div>
      {error && <p className="text-sm font-bold text-red-600">{error}</p>}
      <Button type="submit" disabled={loading} className="w-full">
        {loading ? "입장 중..." : "연구소장으로 입장"}
      </Button>
    </form>
  );
}
