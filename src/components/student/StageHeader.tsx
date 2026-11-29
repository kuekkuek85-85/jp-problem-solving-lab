"use client";

import { isContestLab, isTrainingLab } from "@/lib/constants";
import { LEVEL_LABELS, STAGE_LABELS, type Stage, type StudentDoc } from "@/lib/types";
import { peerText } from "@/lib/constants";
import { LevelBadge } from "@/components/ui";
import { ValuesChip } from "./ValuesChip";

export function StageHeader({
  student,
  stage,
  requestTitle,
  onGoToBoard,
  onBack,
  cohortLabel,
  sessionCode,
}: {
  student: StudentDoc;
  stage: Stage;
  requestTitle?: string | null;
  onGoToBoard?: () => void;
  onBack?: () => void; // 한 단계 뒤로(이전 단계로 되돌아가기)
  cohortLabel?: string; // 교사 연수 기수·날짜 표기(예: "교사 연수 2기 (10/28)")
  sessionCode?: string; // 연수: '나의 가치관' 보기·수정에 사용
}) {
  return (
    <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur px-4 py-3">
      <div className="mx-auto flex max-w-4xl items-center justify-between gap-3">
        {onBack && (
          <button
            onClick={onBack}
            className="shrink-0 rounded-full border-2 border-brand-soft bg-white px-3 py-1.5 text-xs font-bold text-brand-deep hover:bg-brand-soft/5"
            title="이전 단계로 돌아가기 (프롬프트 다시 복사 등)"
          >
            ← 이전 단계
          </button>
        )}
        {onGoToBoard && (
          <button
            onClick={onGoToBoard}
            className="shrink-0 rounded-full border-2 border-ink-deep bg-white px-3 py-1.5 text-xs font-bold text-ink-deep hover:bg-slate-50"
          >
            ← 의뢰 목록
          </button>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-black text-slate-900">{student.name}</span>
            <LevelBadge level={student.level} />
            {cohortLabel && (
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-800">{cohortLabel}</span>
            )}
            <span className="text-xs text-slate-400">{peerText(student.studentId, LEVEL_LABELS[student.level].tagline)}</span>
          </div>
          {requestTitle && <div className="text-xs text-slate-500 mt-0.5">맡은 의뢰: {requestTitle}</div>}
          {cohortLabel && sessionCode && isTrainingLab(sessionCode) && <ValuesChip sessionCode={sessionCode} student={student} />}
        </div>
        <div className="flex flex-col items-end gap-1 text-right">
          <div className="text-sm font-bold text-brand-deep">{STAGE_LABELS[stage]}</div>
          {sessionCode && isContestLab(sessionCode) && (
            <a
              href="/contest-rubric"
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-full bg-amber-100 px-2.5 py-1 text-xs font-bold text-amber-800 underline hover:bg-amber-200"
              title="새 탭에서 채점 기준 보기"
            >
              📊 채점 기준 ↗
            </a>
          )}
        </div>
      </div>
      <div className="mx-auto mt-2 flex max-w-4xl gap-1">
        {student.stamps.length > 0 &&
          [1, 2, 3, 4, 5].map((n) => (
            <span
              key={n}
              className={`h-1.5 flex-1 rounded-full ${student.stamps.includes(n) ? "bg-brand-soft" : "bg-slate-200"}`}
            />
          ))}
      </div>
    </header>
  );
}
