import { CONTEST_LABEL, CONTEST_RUBRIC } from "@/lib/constants";

export const metadata = {
  title: "채점 기준 · 2026 인공지능 프로그래밍 대회",
};

// 대회 참가 학생이 작업하면서 새 탭으로 띄워 두고 보는 채점 기준표.
export default function ContestRubricPage() {
  const total = CONTEST_RUBRIC.reduce((s, r) => s + r.scores.high, 0);
  return (
    <main className="mx-auto w-full max-w-2xl flex-1 px-5 py-8">
      <p className="text-xs font-bold text-amber-700">{CONTEST_LABEL}</p>
      <h1 className="mt-1 text-2xl font-black text-slate-900">📊 채점 기준 ({total}점)</h1>
      <p className="mt-1 text-sm text-slate-500">이 탭을 열어 둔 채로 작업하면서 수시로 확인하세요.</p>

      <div className="mt-5 overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-xs text-slate-500">
            <tr>
              <th className="px-3 py-2 text-left">평가 항목</th>
              <th className="px-3 py-2 text-left">평가 내용</th>
              <th className="px-2 py-2 text-center">상</th>
              <th className="px-2 py-2 text-center">중</th>
              <th className="px-2 py-2 text-center">하</th>
            </tr>
          </thead>
          <tbody>
            {CONTEST_RUBRIC.map((r) => (
              <tr key={r.id} className="border-t border-slate-100 align-top">
                <td className="whitespace-nowrap px-3 py-3 font-black text-slate-900">
                  {r.label}
                  <div className="text-xs font-bold text-brand">{r.scores.high}점</div>
                </td>
                <td className="px-3 py-3 leading-relaxed text-slate-700">{r.desc}</td>
                <td className="px-2 py-3 text-center font-bold">{r.scores.high}</td>
                <td className="px-2 py-3 text-center">{r.scores.mid}</td>
                <td className="px-2 py-3 text-center">{r.scores.low}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className="mt-4 list-disc space-y-1 pl-5 text-sm text-slate-600">
        <li>구현 기술의 난이도(API·DB 등)는 심사하지 않아요.</li>
        <li>
          <b>문제 해결 과정</b>과 <b>AI 결과에 대한 비판적 검토</b>를 중심으로 심사해요. 제출한 Canva AI 채팅 기록이 &apos;AI 협업 과정&apos; 자료가 돼요.
        </li>
      </ul>
    </main>
  );
}
