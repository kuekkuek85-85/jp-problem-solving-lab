// 배리어 프리 대회용 '간이 접근성 점검'(브라우저 전용). 자동으로 확인 가능한 기본기만 본다.
// 명도 대비·실제 사용성은 사람이 직접 확인해야 한다(심사위원 2차 확인).
export interface A11yItem {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
}

export function quickA11yCheck(html: string): A11yItem[] {
  if (!html || typeof DOMParser === "undefined") return [];
  const d = new DOMParser().parseFromString(html, "text/html");
  const items: A11yItem[] = [];

  const lang = d.documentElement.getAttribute("lang");
  items.push({ id: "lang", label: "페이지 언어(lang) 지정", ok: !!lang, detail: lang ? `lang="${lang}"` : "화면 읽기 프로그램이 언어를 알 수 있게 <html lang=\"ko\">" });

  const imgs = Array.from(d.querySelectorAll("img"));
  const noAlt = imgs.filter((i) => !i.hasAttribute("alt"));
  items.push({ id: "alt", label: "이미지 대체 텍스트", ok: noAlt.length === 0, detail: imgs.length ? `이미지 ${imgs.length}개 중 대체 텍스트 없음 ${noAlt.length}개` : "이미지 없음" });

  const btns = Array.from(d.querySelectorAll("button, [role='button']"));
  const emptyBtn = btns.filter((b) => !(b.textContent?.trim() || b.getAttribute("aria-label") || b.getAttribute("title")));
  items.push({ id: "button", label: "버튼 이름", ok: emptyBtn.length === 0, detail: btns.length ? `버튼 ${btns.length}개 중 이름 없는 버튼 ${emptyBtn.length}개` : "버튼 없음" });

  const inputs = Array.from(d.querySelectorAll("input:not([type='hidden']):not([type='button']):not([type='submit']), select, textarea"));
  const unlabeled = inputs.filter((el) => {
    const id = el.getAttribute("id");
    if (id && d.querySelector(`label[for="${CSS.escape(id)}"]`)) return false;
    if (el.closest("label")) return false;
    return !(el.getAttribute("aria-label") || el.getAttribute("aria-labelledby") || el.getAttribute("title"));
  });
  items.push({ id: "label", label: "입력칸 이름표(label)", ok: unlabeled.length === 0, detail: inputs.length ? `입력칸 ${inputs.length}개 중 이름표 없음 ${unlabeled.length}개` : "입력칸 없음" });

  const viewport = !!d.querySelector("meta[name='viewport']");
  items.push({ id: "viewport", label: "모바일 화면 맞춤(viewport)", ok: viewport, detail: viewport ? "있음" : "<meta name=\"viewport\" ...> 없음" });

  const tiny = Array.from(html.matchAll(/font-size\s*:\s*(\d+(?:\.\d+)?)px/gi)).map((m) => Number(m[1])).filter((n) => n < 14);
  items.push({ id: "font", label: "작은 글씨(14px 미만) 사용", ok: tiny.length === 0, detail: tiny.length ? `작은 글씨 지정 ${tiny.length}곳(최소 ${Math.min(...tiny)}px)` : "없음" });

  const speech = /speechSynthesis|SpeechRecognition|webkitSpeechRecognition/.test(html);
  items.push({ id: "speech", label: "음성 기능(읽어주기·받아쓰기)", ok: speech, detail: speech ? "사용함" : "사용 안 함(필수는 아님)" });

  return items;
}
