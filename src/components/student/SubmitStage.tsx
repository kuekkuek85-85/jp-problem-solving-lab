"use client";

import { useEffect, useState } from "react";
import { arrayRemove, arrayUnion, doc, increment, setDoc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase/client";
import { projectPath, requestPath, studentPath, submissionPath } from "@/lib/paths";
import type { ProjectDoc, StudentDoc } from "@/lib/types";
import { Button, Card, Input, Textarea } from "@/components/ui";
import { HtmlArtifactButton } from "@/components/HtmlArtifact";
import { AcceptanceChecklist } from "./AcceptanceChecklist";
import { MAX_INLINE_HTML_BYTES, MAX_UPLOAD_BYTES, isHtmlFile, uploadSubmissionFile } from "@/lib/upload";
import { CHAT_LOG_MAX_CHARS, contestUsesStudio, isContestLab, isTrainingLab, trainingTrack } from "@/lib/constants";
import { StampCelebration } from "./StampCelebration";

export function SubmitStage({
  sessionCode,
  student,
  project,
  editMode,
  onDone,
}: {
  sessionCode: string;
  student: StudentDoc;
  project: ProjectDoc;
  editMode?: boolean;
  onDone?: () => void;
}) {
  const [mode, setMode] = useState<"url" | "file">(project.submission.html || project.submission.htmlFileName ? "file" : "url");
  const [url, setUrl] = useState(project.submission.url ?? "");
  // 대회: 스튜디오에서 마지막으로 고른 버전의 HTML을 기본값으로 쓴다.
  const [html, setHtml] = useState(project.submission.html ?? project.vibeCurrentHtml ?? "");
  const [sources, setSources] = useState(project.submission.sources ?? "");
  const [reviewNote, setReviewNote] = useState(project.submission.reviewNote ?? "");
  const [chatLog, setChatLog] = useState(project.submission.chatLog ?? "");
  const [contestReview, setContestReview] = useState(project.submission.contestReview ?? "");
  const [fileUrl, setFileUrl] = useState(project.submission.html ? "" : project.submission.url ?? "");
  const [fileName, setFileName] = useState(project.submission.htmlFileName ?? "");
  const [fileError, setFileError] = useState("");
  const [uploading, setUploading] = useState(false);
  const [oneLiner, setOneLiner] = useState(project.submission.oneLiner ?? "");
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState(0);
  const [phase, setPhase] = useState("");
  const [celebrate, setCelebrate] = useState(false);

  // 교사 연수용은 토글 없이 '링크 + HTML'을 받는다(HTML은 파일 또는 코드 붙여넣기).
  // Lovable 트랙은 게시 링크가 산출물이라 HTML은 선택. 그 외 연수는 링크+HTML 둘 다 필수.
  const training = isTrainingLab(sessionCode);
  // 대회: 산출물 HTML(스튜디오) + 출처 + 검토·개선 요약 필수, 링크는 선택.
  const contest = isContestLab(sessionCode);
  // 대회 구현 도구: 스튜디오(연구소 안) 또는 Canva AI(외부). Canva면 HTML 코드 + 채팅 기록 필수(게시 링크 없음 — 임시 계정이라 게시 불가).
  const studio = contestUsesStudio(sessionCode);
  const canva = contest && !studio;
  // Firestore 문서 1MB 제한 — HTML + 채팅 기록 합계가 너무 크면 제출 전에 막는다.
  // HTML은 작품 문서에 들어가므로 1MB 문서 제한 안쪽으로. 채팅 기록은 따로 조각 저장(최대 약 100만 자).
  const tooBig = canva && new Blob([html]).size > 850_000;
  const chatTooLong = canva && chatLog.length > CHAT_LOG_MAX_CHARS;
  const chatLogLength = chatLog.trim().length;
  // 수정 모드: 분리 저장된 채팅 기록을 불러와 채운다.
  useEffect(() => {
    if (!canva || chatLog || !project.submission.chatLogLength) return;
    fetch("/api/contest/chat-log", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "load", sessionCode, studentId: student.studentId, projectId: project.id }),
    })
      .then((r) => r.json())
      .then((d) => d.ok && d.chatLog && setChatLog(d.chatLog))
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  async function saveChatLogFirst(): Promise<boolean> {
    if (!canva) return true;
    try {
      const res = await fetch("/api/contest/chat-log", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "save", sessionCode, studentId: student.studentId, projectId: project.id, chatLog: chatLog.trim() }),
      });
      const d = await res.json().catch(() => ({ ok: false, error: "응답 오류" }));
      if (!d.ok) alert(d.error ?? "채팅 기록을 저장하지 못했어요. 다시 시도해 주세요.");
      return !!d.ok;
    } catch {
      alert("채팅 기록을 저장하지 못했어요. 인터넷 연결을 확인하고 다시 시도해 주세요.");
      return false;
    }
  }
  // 링크+HTML을 함께 저장하는 방식(연수·대회). 학생 수업은 링크/파일 중 하나.
  const both = training || contest;
  const lovable = training && trainingTrack(sessionCode) === "lovable";
  // 학부모 연수(ChatGPT 사이트): 퍼블리시 링크가 산출물이라 HTML은 선택.
  const chatgptSite = training && trainingTrack(sessionCode) === "chatgpt";
  const htmlRequired = training; // 연수(학부모 포함)는 사이트 링크 + HTML 모두 필수(발표자료 퀄리티)
  const artifactReady = mode === "url" ? !!url.trim() : !!html.trim() || !!fileUrl.trim();
  const complete = canva
    ? !!html.trim() && !!chatLog.trim() && !!oneLiner.trim() && !!contestReview.trim() && !!sources.trim() && !!reviewNote.trim() && !tooBig && !chatTooLong && !uploading
    : contest
    ? !!html.trim() && !!oneLiner.trim() && !!sources.trim() && !!reviewNote.trim() && !uploading
    : training
    ? !!url.trim() && (htmlRequired ? !!html.trim() : true) && !!oneLiner.trim() && !uploading
    : artifactReady && !!oneLiner.trim() && !uploading;

  // 확장자 제한 없음(학생). 교사 연수는 HTML 파일만. HTML은 인라인 저장, 그 외 파일은 Storage 업로드.
  async function onPickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setFileError("");
    setHtml("");
    setFileUrl("");
    setFileName("");

    if (training && !isHtmlFile(file)) {
      setFileError("HTML 파일(.html)을 올려주세요.");
      return;
    }

    if (isHtmlFile(file)) {
      if (file.size > MAX_INLINE_HTML_BYTES) {
        setFileError("HTML 파일이 너무 커요(최대 600KB). 이미지가 많다면 ZIP으로 올리거나 링크로 제출해주세요.");
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        setHtml(String(reader.result ?? ""));
        setFileName(file.name);
      };
      reader.onerror = () => setFileError("파일을 읽지 못했어요. 다시 시도해주세요.");
      reader.readAsText(file);
      return;
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      setFileError("파일이 너무 커요(최대 25MB). 더 작게 압축하거나 링크로 제출해주세요.");
      return;
    }
    setUploading(true);
    try {
      const { url: uploadedUrl, fileName: name } = await uploadSubmissionFile(sessionCode, student.studentId, project.id, file);
      setFileUrl(uploadedUrl);
      setFileName(name);
    } catch {
      setFileError("업로드에 실패했어요. 파일 크기를 줄이거나 링크로 제출해보세요.");
    } finally {
      setUploading(false);
    }
  }
  const willCompleteAllStamps = !student.stamps.includes(5) && [1, 2, 3, 4].every((n) => student.stamps.includes(n));

  // 제출 완료된 해결안의 '산출물'만 수정 저장(제출 건수·스탬프·슬라이드 재처리 없음).
  async function saveEdit() {
    if (!complete || saving) return;
    setSaving(true);
    try {
      if (!(await saveChatLogFirst())) return;
      const now = Date.now();
      const submittedHtml = both ? (html || null) : mode === "file" && html ? html : null;
      const submittedUrl = both ? url.trim() : mode === "url" ? url.trim() : submittedHtml ? "" : fileUrl.trim();
      const submittedFileName = both ? fileName || null : mode === "file" ? fileName || null : null;
      await updateDoc(doc(db, projectPath(sessionCode, student.studentId, project.id)), {
        submission: {
          url: submittedUrl,
          html: submittedHtml,
          htmlFileName: submittedFileName,
          oneLiner,
          usage: project.submission.usage ?? null,
          etc: project.submission.etc ?? null,
          slidesHtml: project.submission.slidesHtml ?? null,
          submittedAt: now,
          ...(contest ? { sources: sources.trim(), reviewNote: reviewNote.trim(), ...(canva ? { chatLog: null, chatLogLength, contestReview: contestReview.trim() } : {}) } : {}),
        },
      });
      await setDoc(
        doc(db, submissionPath(sessionCode, project.id)),
        { url: submittedUrl, html: submittedHtml, htmlFileName: submittedFileName, oneLiner, acceptanceCriteria: project.prd.acceptanceCriteria ?? null, submittedAt: now, ...(contest ? { sources: sources.trim(), reviewNote: reviewNote.trim(), vibeCount: project.vibeCount ?? 0, ...(canva ? { chatLog: null, chatLogLength, contestReview: contestReview.trim() } : {}) } : {}) },
        { merge: true }
      );
      onDone?.();
    } finally {
      setSaving(false);
    }
  }

  async function submit() {
    if (!complete) return;
    setSaving(true);
    setProgress(8);
    setPhase("해결안을 저장하고 있어요...");
    let timer: ReturnType<typeof setInterval> | null = null;
    try {
      if (canva) {
        setPhase("채팅 기록을 저장하고 있어요...");
        if (!(await saveChatLogFirst())) return;
        setPhase("해결안을 저장하고 있어요...");
      }
      const now = Date.now();
      // 교사 연수: 링크 + HTML 둘 다 저장. 학생: 토글(url 또는 파일) 중 하나.
      const submittedHtml = both ? (html || null) : mode === "file" && html ? html : null;
      const submittedUrl = both ? url.trim() : mode === "url" ? url.trim() : submittedHtml ? "" : fileUrl.trim();
      const submittedFileName = both ? fileName || null : mode === "file" ? fileName || null : null;
      const priorSlidesHtml: string | null = project.submission.slidesHtml ?? null;

      // 1) 프로젝트 문서를 제출 완료 상태로 저장.
      await updateDoc(doc(db, projectPath(sessionCode, student.studentId, project.id)), {
        submission: {
          url: submittedUrl,
          html: submittedHtml,
          htmlFileName: submittedFileName,
          oneLiner,
          slidesHtml: priorSlidesHtml,
          submittedAt: now,
          ...(contest ? { sources: sources.trim(), reviewNote: reviewNote.trim(), ...(canva ? { chatLog: null, chatLogLength, contestReview: contestReview.trim() } : {}) } : {}),
        },
        currentStep: "done",
        completedAt: now,
      });

      // 2) 해결 보고회(발표)에 반드시 뜨도록, 갤러리용 요약 문서를 "먼저" 저장한다.
      //    (슬라이드 생성·화면 전환보다 앞서 기록해, 중간에 끊겨도 발표에서 누락되지 않게 한다.)
      setProgress(30);
      setPhase(contest ? "제출을 등록하고 있어요..." : "해결 보고회에 등록하고 있어요...");
      await setDoc(doc(db, submissionPath(sessionCode, project.id)), {
        projectId: project.id,
        requestId: project.requestId,
        requestTitle: project.requestTitle,
        studentId: student.studentId,
        studentName: student.name,
        level: student.level,
        oneLiner,
        url: submittedUrl,
        html: submittedHtml,
        htmlFileName: submittedFileName,
        acceptanceCriteria: project.prd.acceptanceCriteria ?? null,
        ...(contest ? { sources: sources.trim(), reviewNote: reviewNote.trim(), vibeCount: project.vibeCount ?? 0, ...(canva ? { chatLog: null, chatLogLength, contestReview: contestReview.trim() } : {}) } : {}),
        slidesHtml: priorSlidesHtml,
        badges: student.badges,
        submittedAt: now,
      });
      await updateDoc(doc(db, requestPath(sessionCode, project.requestId)), {
        activeSolverIds: arrayRemove(student.studentId),
        submissionCount: increment(1),
      });

      // 3) 발표 슬라이드 자동 생성(실패해도 제출은 이미 완료 — 발표 화면에서 재생성 가능).
      //    교내 대회는 발표가 없으므로 건너뛴다(시간·AI 비용 절약).
      if (!contest) {
        setProgress(45);
        setPhase("발표 슬라이드를 만들고 있어요...");
        timer = setInterval(() => setProgress((p) => Math.min(p + 3, 90)), 250);
        try {
          const res = await fetch("/api/slides-gen", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ sessionCode, studentId: student.studentId, projectId: project.id }),
          });
          const data = await res.json();
          if (data.ok && data.slidesHtml) {
            // 슬라이드가 생성되면 요약 문서에도 반영(발표에서 슬라이드까지 보이도록).
            await setDoc(doc(db, submissionPath(sessionCode, project.id)), { slidesHtml: data.slidesHtml }, { merge: true });
          }
        } catch {
          // 무시 — 발표 슬라이드는 나중에 생성 가능
        }
        if (timer) {
          clearInterval(timer);
          timer = null;
        }
      }

      // 4) 마지막으로 스탬프 지급 + 활성 프로젝트 정리(이 순간 화면이 게시판으로 전환된다).
      setProgress(95);
      setPhase("마무리하고 있어요...");
      await updateDoc(doc(db, studentPath(sessionCode, student.studentId)), {
        stamps: arrayUnion(5),
        activeRequestId: null,
        activeProjectId: null,
        activeStep: null,
      });
      setProgress(100);
      setCelebrate(true);
    } finally {
      if (timer) clearInterval(timer);
      setSaving(false);
    }
  }

  async function goToBoard() {
    // 새 의뢰를 맡을 수 있도록 활성 프로젝트를 정리하면 자동으로 의뢰 게시판으로 전환된다.
    await updateDoc(doc(db, studentPath(sessionCode, student.studentId)), {
      activeRequestId: null,
      activeProjectId: null,
      activeStep: null,
    });
  }

  if (project.currentStep === "done" && !editMode) {
    return (
      <main className="mx-auto max-w-xl px-4 py-10 text-center">
        <Card>
          <div className="text-5xl">🎉</div>
          <h2 className="mt-3 text-lg font-black">해결안을 제출했어요!</h2>
          <p className="mt-1 text-sm text-slate-500">{project.requestTitle} 의뢰가 해결됐습니다.</p>

          {(project.submission.html || project.submission.url) && (
            <div className="mt-4 flex flex-wrap items-center justify-center gap-4">
              {project.submission.html && (
                <HtmlArtifactButton
                  html={project.submission.html}
                  title={project.submission.htmlFileName || project.requestTitle}
                  label="📄 화면 미리보기"
                  className="text-sm font-bold text-brand underline"
                />
              )}
              {project.submission.url && (
                <a href={project.submission.url} target="_blank" rel="noreferrer" className="text-sm font-bold text-brand underline">
                  🔗 링크 열기
                </a>
              )}
            </div>
          )}

          <Button className="mt-6 w-full" onClick={goToBoard}>
            의뢰 게시판으로 이동하기
          </Button>
          <p className="mt-3 text-sm text-slate-500">게시판에서 새 의뢰를 맡거나, 다음 브리핑을 기다려주세요.</p>
        </Card>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-xl px-4 py-6">
      <Card>
        <h2 className="mb-1 text-lg font-black">해결안 제출 · 배포</h2>
        <p className="mb-5 text-sm text-slate-500">
          {canva
            ? "Canva AI로 만든 작품의 HTML 코드 전체와 Canva AI 채팅 기록 전체를 붙여넣어 제출해요."
            : contest
            ? "스튜디오에서 만든 최종 화면(HTML)과 함께, AI 결과를 어떻게 검토·개선했는지와 참고 자료 출처를 적어 제출해요."
            : training
            ? chatgptSite
              ? "ChatGPT 사이트에서 퍼블리시(공개)한 링크와 HTML(파일 업로드 또는 코드 붙여넣기)을 모두 제출해 주세요. (둘 다 필수)"
              : lovable
              ? "Lovable 게시(배포) 링크와 발표용 HTML을 모두 제출해주세요. (둘 다 필수)"
              : "산출물 링크와 HTML(파일 업로드 또는 코드 붙여넣기)을 모두 제출해주세요. (둘 다 필수)"
            : "완성한 산출물의 링크를 내거나, 파일을 올려주세요."}
        </p>

        <div className="space-y-4">
          {canva ? (
            <>
              <div>
                <label className="mb-1 block text-sm font-bold text-slate-800">
                  💻 HTML 코드 <span className="text-red-500">*</span>
                </label>
                <Textarea
                  rows={5}
                  value={html}
                  onChange={(e) => { setHtml(e.target.value); setFileName(""); setFileError(""); }}
                  placeholder="Canva AI의 코드 보기에서 코드 전체를 복사해 붙여넣으세요."
                  className="font-mono text-xs"
                />
                {html.trim() && (
                  <div className="mt-1.5">
                    <HtmlArtifactButton html={html} title={project.requestTitle} label="👀 화면 미리보기" className="text-xs font-bold text-brand underline" />
                  </div>
                )}
              </div>
              <div>
                <label className="mb-1 block text-sm font-bold text-slate-800">
                  💬 Canva AI 채팅 기록 전체 <span className="text-red-500">*</span>
                </label>
                <Textarea
                  rows={6}
                  value={chatLog}
                  onChange={(e) => setChatLog(e.target.value)}
                  placeholder={"Canva AI 채팅창의 처음부터 끝까지를 모두 선택해 복사(Ctrl+A → Ctrl+C)한 뒤 붙여넣으세요.\n내가 보낸 요청과 AI의 답이 모두 들어가야 해요. 대화창을 여러 개 썼다면 차례대로 모두 이어 붙여 주세요. (심사 ‘AI 협업 과정’ 자료)"}
                  className="text-xs"
                />
                <p className="mt-1 text-[11px] text-slate-400">{chatLogLength ? `${chatLogLength.toLocaleString()}자 / 최대 ${CHAT_LOG_MAX_CHARS.toLocaleString()}자` : "아직 비어 있어요"}</p>
                {tooBig && (
                  <p className="mt-1 text-xs font-bold text-red-600">HTML 코드가 너무 커요(약 850KB 초과). 감독 선생님께 알려 주세요.</p>
                )}
                {chatTooLong && (
                  <p className="mt-1 text-xs font-bold text-red-600">
                    채팅 기록이 너무 길어요(최대 {CHAT_LOG_MAX_CHARS.toLocaleString()}자). AI가 보여준 코드 부분만 지우고(요청·설명은 남기기) 다시 붙여넣어 주세요.
                  </p>
                )}
              </div>
              <div>
                <label className="mb-1 block text-sm font-bold text-slate-800">
                  🔁 검토·개선 요약 <span className="text-red-500">*</span>
                </label>
                <Textarea rows={3} value={reviewNote} onChange={(e) => setReviewNote(e.target.value)} placeholder="AI가 만든 결과에서 무엇을 확인했고, 무엇을 왜 고쳤나요? 그대로 쓰지 않은 부분은?" />
              </div>
              <div>
                <label className="mb-1 block text-sm font-bold text-slate-800">
                  📚 참고 자료 · 출처 <span className="text-red-500">*</span>
                </label>
                <Textarea rows={2} value={sources} onChange={(e) => setSources(e.target.value)} placeholder={"사용한 생성형 AI와 참고한 자료의 제목·사이트·주소를 모두 적어요.\n예) 생성형 AI: Canva AI(코드 생성·수정)\n예) 보건복지부 장애인 편의시설 안내, https://..."} />
                <p className="mt-1 text-[11px] text-amber-700">⚠️ 사용한 <b>생성형 AI</b>(예: Canva AI)도 꼭 출처에 적어 주세요.</p>
              </div>
            </>
          ) : contest ? (
            <>
              <div>
                <label className="mb-1 block text-sm font-bold text-slate-800">
                  최종 화면(HTML) <span className="text-red-500">*</span>
                </label>
                {html.trim() ? (
                  <div className="flex flex-wrap items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm">
                    <span className="font-bold text-emerald-700">✅ {html === (project.vibeCurrentHtml ?? "") ? "스튜디오 '지금 버전'이 들어 있어요" : "HTML이 들어 있어요"}</span>
                    <HtmlArtifactButton html={html} title={project.requestTitle} label="👀 화면 확인" className="text-xs font-bold text-brand underline" />
                    {project.vibeCurrentHtml && html !== project.vibeCurrentHtml && (
                      <button type="button" onClick={() => setHtml(project.vibeCurrentHtml ?? "")} className="text-xs font-bold text-slate-500 underline">
                        스튜디오 지금 버전으로 바꾸기
                      </button>
                    )}
                  </div>
                ) : (
                  <p className="rounded-xl border border-dashed border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-700">
                    아직 스튜디오에서 만든 화면이 없어요. 「← 이전 단계」로 돌아가 바이브 코딩 스튜디오에서 만들어 주세요.
                  </p>
                )}
                <p className="mt-1 text-[11px] text-slate-400">다른 버전을 내고 싶으면 스튜디오에서 그 버전으로 「되돌리기」한 뒤 다시 오세요.</p>
              </div>
              <div>
                <label className="mb-1 block text-sm font-bold text-slate-800">
                  🔁 검토·개선 요약 <span className="text-red-500">*</span>
                </label>
                <Textarea
                  rows={3}
                  value={reviewNote}
                  onChange={(e) => setReviewNote(e.target.value)}
                  placeholder="AI가 만든 결과에서 무엇을 확인했고, 무엇을 왜 고쳤나요? 그대로 쓰지 않은 부분은?"
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-bold text-slate-800">
                  📚 참고 자료 · 출처 <span className="text-red-500">*</span>
                </label>
                <Textarea
                  rows={3}
                  value={sources}
                  onChange={(e) => setSources(e.target.value)}
                  placeholder={"검색하거나 참고한 자료의 제목·사이트·주소를 적어요. 없으면 '없음'\n예) 보건복지부 장애인 편의시설 안내, https://..."}
                />
              </div>
              <div>
                <label className="mb-1 block text-sm font-bold text-slate-800">
                  링크(URL) <span className="font-normal text-slate-400">(선택)</span>
                </label>
                <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://... (따로 배포했다면)" />
              </div>
            </>
          ) : training ? (
            <>
              <div>
                <label className="mb-1 block text-sm font-bold text-slate-800">{chatgptSite ? "ChatGPT 사이트 퍼블리시(공개) 링크(URL)" : lovable ? "Lovable 게시(배포) 링크(URL)" : "산출물 링크(URL)"} <span className="text-red-500">*</span></label>
                <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder={chatgptSite ? "https://... (퍼블리시한 공개 링크)" : lovable ? "https://... (Lovable Publish 링크)" : "https://... (배포 주소·공유 링크)"} />
              </div>
              <div>
                <label className="mb-1 block text-sm font-bold text-slate-800">HTML — 파일 업로드 또는 코드 붙여넣기 {htmlRequired ? <span className="text-red-500">*</span> : <span className="font-normal text-slate-400">(선택)</span>}</label>
                <label className="flex cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-sm font-bold text-slate-500 hover:border-brand-soft hover:bg-brand-soft/5">
                  <input type="file" accept=".html,.htm,text/html" onChange={onPickFile} className="hidden" />
                  {fileName ? `📄 ${fileName} (다시 선택하려면 클릭)` : "📄 .html 파일을 선택하세요"}
                </label>
                {fileError && <p className="mt-1.5 text-xs font-bold text-red-600">{fileError}</p>}
                <div className="my-2 flex items-center gap-2 text-xs text-slate-400">
                  <span className="h-px flex-1 bg-slate-200" /> 또는 코드 붙여넣기 <span className="h-px flex-1 bg-slate-200" />
                </div>
                <Textarea
                  rows={5}
                  value={html}
                  onChange={(e) => { setHtml(e.target.value); setFileName(""); setFileError(""); }}
                  placeholder="AI가 만든 HTML 코드를 복사해서 여기에 붙여넣으세요. (Canva·Gemini·ChatGPT·Claude 모두 코드 복사 가능)"
                  className="font-mono text-xs"
                />
                {html.trim() && (
                  <div className="mt-2">
                    <HtmlArtifactButton html={html} title={fileName || "산출물 미리보기"} label="👀 화면 미리보기" className="text-xs font-bold text-brand underline" />
                  </div>
                )}
                <p className="mt-1.5 text-xs text-slate-400">HTML은 강사 검토의 ‘설계–산출물 일치도’ 분석과 발표회 화면 표시에 쓰여요.</p>
              </div>
            </>
          ) : (
          <div>
            <div className="mb-2 inline-flex rounded-full bg-slate-200 p-1 text-xs font-bold">
              <button
                type="button"
                onClick={() => setMode("url")}
                className={`rounded-full px-4 py-1.5 ${mode === "url" ? "bg-white text-brand-deep shadow" : "text-slate-500"}`}
              >
                🔗 링크(URL)
              </button>
              <button
                type="button"
                onClick={() => setMode("file")}
                className={`rounded-full px-4 py-1.5 ${mode === "file" ? "bg-white text-brand-deep shadow" : "text-slate-500"}`}
              >
                📄 파일 업로드
              </button>
            </div>

            {mode === "url" ? (
              <div>
                <label className="mb-1 block text-sm font-bold text-slate-800">산출물 URL</label>
                <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://..." />
              </div>
            ) : (
              <div>
                <label className="mb-1 block text-sm font-bold text-slate-800">파일 업로드</label>
                <label className={`flex cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-4 py-6 text-sm font-bold ${uploading ? "border-slate-200 bg-slate-100 text-slate-400" : "border-slate-300 bg-slate-50 text-slate-500 hover:border-brand-soft hover:bg-brand-soft/5"}`}>
                  <input type="file" onChange={onPickFile} className="hidden" disabled={uploading} />
                  {uploading ? "⏳ 업로드 중..." : fileName ? `📄 ${fileName} (다시 선택하려면 클릭)` : "📄 파일을 선택하세요 (HTML·ZIP·이미지 등 무엇이든)"}
                </label>
                {fileError && <p className="mt-1.5 text-xs font-bold text-red-600">{fileError}</p>}
                {html.trim() && (
                  <div className="mt-2">
                    <HtmlArtifactButton
                      html={html}
                      title={fileName || "산출물 미리보기"}
                      label="👀 업로드한 화면 미리보기"
                      className="text-xs font-bold text-brand underline"
                    />
                  </div>
                )}
                {!html.trim() && fileUrl.trim() && (
                  <p className="mt-2 text-xs font-bold text-emerald-600">✅ 업로드 완료: {fileName}</p>
                )}
                <p className="mt-1.5 text-xs text-slate-400">HTML은 발표회에서 바로 화면으로 보여주고, ZIP 등 다른 파일은 다운로드 링크로 공유돼요. (최대 25MB)</p>
              </div>
            )}
          </div>
          )}
          <div>
            <label className="mb-1 block text-sm font-bold text-slate-800">한 줄 소개</label>
            <Input value={oneLiner} onChange={(e) => setOneLiner(e.target.value)} placeholder="어떤 문제를 어떻게 해결했나요?" />
          </div>

          {canva && (
            <div>
              <label className="mb-1 block text-sm font-bold text-slate-800">
                📝 오늘 대회 후기 <span className="text-red-500">*</span>
              </label>
              <Textarea
                rows={4}
                value={contestReview}
                onChange={(e) => setContestReview(e.target.value)}
                placeholder={"오늘 대회에서 가장 어려웠던 점, 새로 배운 점, AI와 함께 만들며 느낀 점을 자유롭게 적어 주세요."}
              />
            </div>
          )}

          {(training || contest) && (
            <AcceptanceChecklist
              criteria={project.prd.acceptanceCriteria}
              title="✅ 제출 전 자가 점검 (AI 1차 → 내가 2차 확인)"
              note={
                contest
                  ? "설계 단계에서 정한 수용 기준이에요. 실제로 되는지 하나씩 눌러보며 확인하고 제출하세요. (제출 후 감독 선생님이 다시 확인해요)"
                  : "설계 단계에서 정한 수용 기준이에요. 실제로 되는지 하나씩 눌러보며 확인하고 제출하세요. (발표회에서 동료·강사가 다시 확인해요)"
              }
            />
          )}
        </div>

        {editMode ? (
          <Button className="mt-6 w-full" disabled={!complete || saving} onClick={saveEdit}>
            {saving ? "저장 중..." : "산출물 수정 저장"}
          </Button>
        ) : (
          <Button className="mt-6 w-full" disabled={!complete || saving} onClick={submit}>
            {saving ? "제출 중..." : "해결안 제출하기"}
          </Button>
        )}
      </Card>

      {saving && !editMode && <SubmitProgress progress={progress} phase={phase} />}

      {celebrate && (
        <StampCelebration stamp={5} allDone={willCompleteAllStamps} onDone={() => setCelebrate(false)} />
      )}
    </main>
  );
}

function SubmitProgress({ progress, phase }: { progress: number; phase: string }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
      <Card className="w-full max-w-sm text-center">
        <div className="text-4xl">🚀</div>
        <p className="mt-3 font-black text-slate-800">해결안 제출 중</p>
        <p className="mt-1 text-sm text-slate-500">{phase}</p>
        <div className="mt-4 h-3 w-full overflow-hidden rounded-full bg-slate-200">
          <div
            className="h-full rounded-full bg-gradient-to-r from-brand-soft to-violet-500 transition-all duration-300"
            style={{ width: `${progress}%` }}
          />
        </div>
        <p className="mt-2 text-lg font-black text-brand">{progress}%</p>
      </Card>
    </div>
  );
}
