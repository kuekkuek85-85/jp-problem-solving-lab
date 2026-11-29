"use client";

import { useRef, useState, type ReactNode, type SyntheticEvent } from "react";

// 감싼 영역에서 복사·잘라내기·붙여넣기·끌어놓기·마우스 오른쪽 메뉴를 막는다(키보드 단축키 포함 — 브라우저 이벤트 단계에서 차단).
// 교내 대회의 문제 정의·설계도 단계에서 학생이 직접 생각해 쓰도록.
export function NoCopyPaste({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const [msg, setMsg] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  if (!enabled) return <>{children}</>;

  function block(e: SyntheticEvent, what: string) {
    e.preventDefault();
    setMsg(`이 단계에서는 ${what}를 쓸 수 없어요. 내 생각을 직접 적어 주세요 ✍️`);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMsg(""), 2500);
  }

  return (
    <div
      onCopy={(e) => block(e, "복사")}
      onCut={(e) => block(e, "잘라내기")}
      onPaste={(e) => block(e, "붙여넣기")}
      onDrop={(e) => block(e, "끌어다 놓기")}
      onDragStart={(e) => block(e, "끌어오기")}
      onContextMenu={(e) => block(e, "마우스 오른쪽 메뉴")}
    >
      {children}
      {msg && (
        <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-sm font-bold text-white shadow-lg">
          {msg}
        </div>
      )}
    </div>
  );
}
