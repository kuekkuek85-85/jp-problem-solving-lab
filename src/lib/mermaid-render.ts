// Mermaid 렌더링 공용 도우미(브라우저 전용).
// - suppressErrorRendering: 문법 오류 시 Mermaid가 '폭탄' 오류 그림을 페이지 본문에 남기지 않게 한다.
// - 그리기 전에 parse로 문법을 먼저 검사하고, 렌더 후 Mermaid가 만든 임시 요소를 정리한다.
import type { MermaidConfig } from "mermaid";

async function load(config: MermaidConfig) {
  const mermaid = (await import("mermaid")).default;
  mermaid.initialize({ startOnLoad: false, ...config, suppressErrorRendering: true });
  return mermaid;
}

export async function isValidMermaid(code: string, config: MermaidConfig = {}): Promise<boolean> {
  if (!code.trim()) return false;
  const mermaid = await load(config);
  return !!(await mermaid.parse(code, { suppressErrors: true }));
}

// 성공하면 SVG 문자열, 문법 오류·렌더 실패면 null.
export async function renderMermaid(code: string, config: MermaidConfig = {}): Promise<string | null> {
  const mermaid = await load(config);
  if (!(await mermaid.parse(code, { suppressErrors: true }))) return null;
  const id = "mmd-" + Math.random().toString(36).slice(2);
  try {
    const { svg } = await mermaid.render(id, code);
    return svg;
  } catch {
    return null;
  } finally {
    document.getElementById(id)?.remove();
    document.getElementById("d" + id)?.remove();
  }
}
