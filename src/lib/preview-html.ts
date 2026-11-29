// 학생 HTML 미리보기용 보정. 미리보기 iframe은 보안상 allow-same-origin 없이 띄우므로(교사 PIN 등 보호)
// 그 안에서는 localStorage/sessionStorage 접근이 막혀 앱이 멈출 수 있다. 막혀 있으면 메모리 저장소로 대신한다.
const SHIM_STORAGE = `<script>(function(){function mk(){var m={};return{getItem:function(k){return Object.prototype.hasOwnProperty.call(m,k)?m[k]:null},setItem:function(k,v){m[k]=String(v)},removeItem:function(k){delete m[k]},clear:function(){m={}},key:function(i){return Object.keys(m)[i]||null},get length(){return Object.keys(m).length}}}["localStorage","sessionStorage"].forEach(function(n){try{window[n].getItem("__t")}catch(e){try{Object.defineProperty(window,n,{value:mk(),configurable:true})}catch(_){}}})})();</script>`;

// 미리보기 안에서 난 자바스크립트 오류를 부모 창(스튜디오)에 알린다 → 학생이 '오류 고치기' 요청을 쓸 수 있게.
const ERROR_REPORTER = `<script>(function(){function send(m){try{parent.postMessage({type:"jp-preview-error",message:String(m||"").slice(0,300)},"*")}catch(_){}}window.addEventListener("error",function(e){send(e.message+(e.lineno?" (줄 "+e.lineno+")":""))});window.addEventListener("unhandledrejection",function(e){send("처리되지 않은 오류: "+(e.reason&&e.reason.message||e.reason))})})();</script>`;

const SHIM = ERROR_REPORTER + SHIM_STORAGE;

export function withPreviewShims(html: string): string {
  if (!html) return html;
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (m) => m + SHIM);
  if (/<html[^>]*>/i.test(html)) return html.replace(/<html[^>]*>/i, (m) => m + SHIM);
  return SHIM + html;
}
