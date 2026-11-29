"use client";

import { useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { doc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { projectPath, studentPath } from "@/lib/paths";
import { loadStudentAuth } from "@/lib/local-auth";
import { LAB_ID, contestUsesStudio, isContestLab, isTrainingLab, labLabel } from "@/lib/constants";
import { useHelpRequests, useMyProjects, usePresentation, useProject, useRequests, useSession, useStudent, useStudents, useSubmissions } from "@/lib/hooks";
import type { ProjectStep, Stage } from "@/lib/types";
import { Spinner } from "@/components/ui";
import { StageHeader } from "@/components/student/StageHeader";
import { HelpWidget } from "@/components/student/HelpWidget";
import { PeerHelpWidget } from "@/components/student/PeerHelpWidget";
import { Onboarding } from "@/components/student/Onboarding";
import { NoCopyPaste } from "@/components/student/NoCopyPaste";
import { LectureOverlay } from "@/components/student/LectureOverlay";
import { PresentationOverlay } from "@/components/PresentationOverlay";
import { RequestBoard } from "@/components/student/RequestBoard";
import { AnalyzeStage } from "@/components/student/AnalyzeStage";
import { PrdStage } from "@/components/student/PrdStage";
import { GrillmeStage } from "@/components/student/GrillmeStage";
import { CodingStage } from "@/components/student/CodingStage";
import { VibeStudio } from "@/components/student/VibeStudio";
import { SubmitStage } from "@/components/student/SubmitStage";
import { SimpleSubmitStage } from "@/components/student/SimpleSubmitStage";
import { EditSolution } from "@/components/student/EditSolution";
import { ValuesStep } from "@/components/student/ValuesStep";
import { TrainingReviewPanel } from "@/components/student/TrainingReviewPanel";
import { ClosingStage } from "@/components/student/ClosingStage";
import { SubmissionGallery } from "@/components/gallery/SubmissionGallery";

const LOOP_STAGES: Stage[] = ["analyze", "prd", "grillme", "coding", "submit"];

export default function StudentPage() {
  const router = useRouter();
  const auth = useMemo(() => loadStudentAuth(), []);
  const sessionCode = auth?.lab ?? LAB_ID;

  useEffect(() => {
    if (!auth) {
      router.replace("/");
    }
  }, [auth, router]);

  const studentId = auth?.studentId ?? null;

  const { session, loading: sessionLoading } = useSession(sessionCode);
  const { student, loading: studentLoading } = useStudent(sessionCode, studentId);
  const students = useStudents(sessionCode);
  const requests = useRequests(sessionCode);
  const myProjects = useMyProjects(sessionCode, studentId);
  const { project } = useProject(sessionCode, studentId, student?.activeProjectId ?? null);
  const helpRequests = useHelpRequests(sessionCode);
  const presentation = usePresentation(sessionCode);
  const submissions = useSubmissions(sessionCode);

  // 프레즌스 하트비트 — 교사 "사무실 뷰"에서 접속 상태를 보여주기 위해 30초마다 lastActiveAt 갱신
  useEffect(() => {
    if (!studentId) return;
    const ref = doc(db, studentPath(sessionCode, studentId));
    const beat = () => {
      updateDoc(ref, { lastActiveAt: Date.now() }).catch(() => {});
    };
    beat();
    const id = setInterval(beat, 30_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") beat();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [sessionCode, studentId]);

  // 대회: 수준 자가 진단·윤리 서약 없이 바로 시작 — 서약 완료로 표시해 온보딩을 건너뛴다(교사 현황판 상태도 정상 표시).
  const skipOnboarding = isContestLab(sessionCode);
  const needsAutoPledge = skipOnboarding && !!student && !student.ethicsPledge.checkedAll;
  useEffect(() => {
    if (!needsAutoPledge || !studentId || !student) return;
    updateDoc(doc(db, studentPath(sessionCode, studentId)), {
      ethicsPledge: { checkedAll: true, pledgedAt: Date.now() },
      badges: student.badges.includes("ready") ? student.badges : [...student.badges, "ready"],
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsAutoPledge, sessionCode, studentId]);

  if (!studentId) return null;
  if (sessionLoading || studentLoading || !session || !student) {
    return (
      <main className="flex flex-1 items-center justify-center">
        <Spinner />
      </main>
    );
  }

  const solverNameLookup = Object.fromEntries(students.map((s) => [s.studentId, s.name]));
  const myOpenHelp = helpRequests.find((h) => h.requesterId === studentId && h.status !== "resolved");
  const cohortLabel = labLabel(sessionCode) || undefined;

  // 언제든 의뢰 목록으로 돌아가기 — 진행 중이던 의뢰는 "내 해결안 > 진행 중"에서 이어서 할 수 있다.
  async function goToBoard() {
    if (!studentId) return;
    await updateDoc(doc(db, studentPath(sessionCode, studentId)), {
      activeRequestId: null,
      activeProjectId: null,
      activeStep: null,
      editMode: false,
    });
  }

  // 한 단계 뒤로 — 프롬프트 복사를 놓치고 넘어간 경우 등, 이전 단계로 되돌아간다.
  // (스탬프는 arrayUnion이라 다시 진행해도 중복되지 않는다)
  const PREV_STEP: Partial<Record<ProjectStep, ProjectStep>> = {
    prd: "analyze",
    grillme: "prd",
    coding: "grillme",
    submit: "coding",
  };
  async function goBackStep() {
    if (!studentId || !student?.activeProjectId || !project) return;
    const prev = PREV_STEP[project.currentStep];
    if (!prev) return;
    await updateDoc(doc(db, projectPath(sessionCode, studentId, project.id)), { currentStep: prev });
    await updateDoc(doc(db, studentPath(sessionCode, studentId)), { activeStep: prev });
  }

  // 1) 윤리 서약 전에는 항상 온보딩(서약을 마치면 바로 활동에 들어간다)
  if (!student.ethicsPledge.checkedAll && !skipOnboarding) {
    return <Onboarding sessionCode={sessionCode} student={student} />;
  }

  // 2) 교사가 브리핑을 켜면 전원 강제 오버레이(교사가 끄면 학생도 활동으로 복귀)
  if (session.lectureMode) {
    return <LectureOverlay session={session} />;
  }

  // 3) 누군가 발표를 시작하면 전원 발표 화면으로 동기화(발표자/교사가 종료하면 복귀)
  if (presentation?.activeSubmissionId) {
    return (
      <PresentationOverlay
        sessionCode={sessionCode}
        presentation={presentation}
        meStudentId={studentId}
        meName={student.name}
        canControl={false}
      />
    );
  }

  // 4) 교사가 해결 보고회/마감을 선언하면 개인 진행과 무관하게 강제 전환
  if (session.currentStage === "gallery") {
    return (
      <div>
        <StageHeader student={student} stage="gallery" cohortLabel={cohortLabel} sessionCode={sessionCode} />
        {isTrainingLab(sessionCode) && (
          <TrainingReviewPanel sessionCode={sessionCode} student={student} submissions={submissions} />
        )}
        <SubmissionGallery sessionCode={sessionCode} canReact fromName={student.name} meStudentId={studentId} />
      </div>
    );
  }
  if (session.currentStage === "closing") {
    return <ClosingStage sessionCode={sessionCode} student={student} />;
  }

  // 4.5) 연수 참가자는 활동(기획) 시작 전에 '나의 가치관(원칙)'을 한 번 적는다. (윤리 서약 후 첫 단계)
  if (isTrainingLab(sessionCode) && !student.harness?.trim()) {
    return <ValuesStep sessionCode={sessionCode} student={student} />;
  }

  // 5) 그 외(board~submit)는 학생 개인 루프
  if (!student.activeProjectId || !project) {
    return (
      <div>
        <StageHeader student={student} stage="board" cohortLabel={cohortLabel} sessionCode={sessionCode} />
        <RequestBoard
          sessionCode={sessionCode}
          student={student}
          requests={requests}
          solverNameLookup={solverNameLookup}
          myProjects={myProjects}
          submissions={submissions}
        />
      </div>
    );
  }

  // 축제 부스형(간단 제출) 의뢰는 단계를 생략하고 1페이지 산출물 제출 화면만 보여준다.
  const activeRequest = requests.find((r) => r.id === project.requestId);
  if (activeRequest?.directSubmit) {
    return (
      <div>
        <StageHeader student={student} stage="submit" requestTitle={project.requestTitle} onGoToBoard={goToBoard} cohortLabel={cohortLabel} sessionCode={sessionCode} />
        <SimpleSubmitStage key={project.id} sessionCode={sessionCode} student={student} project={project} />
      </div>
    );
  }

  // 제출 완료한 단계형 해결안을 '내 해결안 > 수정하기'로 다시 열면 설계도·산출물 편집 화면을 보여준다.
  if (project.currentStep === "done" && student.editMode) {
    return (
      <div>
        <StageHeader student={student} stage="submit" requestTitle={project.requestTitle} onGoToBoard={goToBoard} cohortLabel={cohortLabel} sessionCode={sessionCode} />
        <EditSolution sessionCode={sessionCode} student={student} project={project} onDone={goToBoard} />
      </div>
    );
  }

  // 제출 완료(done) 직후에도 activeProjectId가 정리되기 전까지는 제출 화면(완료 상태)을 유지한다.
  const stage = (project.currentStep === "done" ? "submit" : project.currentStep) as Stage;

  return (
    <div>
      <StageHeader
        student={student}
        stage={stage}
        requestTitle={project.requestTitle}
        onGoToBoard={goToBoard}
        onBack={project.currentStep !== "done" && PREV_STEP[project.currentStep] ? goBackStep : undefined}
        cohortLabel={cohortLabel}
        sessionCode={sessionCode}
      />

      {/* 교내 대회: 제출 단계를 뺀 모든 단계에서 복사·붙여넣기·오른쪽 클릭 금지 */}
      {stage === "analyze" && (
        <NoCopyPaste enabled={skipOnboarding}>
          <AnalyzeStage sessionCode={sessionCode} student={student} project={project} />
        </NoCopyPaste>
      )}
      {stage === "prd" && (
        <NoCopyPaste enabled={skipOnboarding}>
          <PrdStage sessionCode={sessionCode} student={student} project={project} />
        </NoCopyPaste>
      )}
      {stage === "grillme" && (
        <NoCopyPaste enabled={skipOnboarding}>
          <GrillmeStage sessionCode={sessionCode} student={student} project={project} />
        </NoCopyPaste>
      )}
      {stage === "coding" &&
        (contestUsesStudio(sessionCode) ? (
          <VibeStudio key={project.id} sessionCode={sessionCode} student={student} project={project} />
        ) : (
          // 대회: 구현 단계도 직접 복사·붙여넣기 금지(프롬프트·계정은 「복사」 버튼으로만 복사)
          <NoCopyPaste enabled={skipOnboarding}>
            <CodingStage sessionCode={sessionCode} student={student} project={project} />
          </NoCopyPaste>
        ))}
      {stage === "submit" && <SubmitStage sessionCode={sessionCode} student={student} project={project} />}

      {/* 교내 대회: Help Me·동료 도와주기 없음(감독 교사가 직접 확인) */}
      {!skipOnboarding && LOOP_STAGES.includes(stage) && (
        <HelpWidget
          sessionCode={sessionCode}
          studentId={studentId}
          studentName={student.name}
          stage={stage}
          trafficLight={student.trafficLight}
          existingOpenHelpId={myOpenHelp?.id ?? null}
        />
      )}

      {isTrainingLab(sessionCode) && !skipOnboarding && LOOP_STAGES.includes(stage) && (
        <PeerHelpWidget sessionCode={sessionCode} meStudentId={studentId} meName={student.name} helpRequests={helpRequests} />
      )}
    </div>
  );
}
