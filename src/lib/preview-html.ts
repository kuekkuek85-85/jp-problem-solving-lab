// 학생 HTML 미리보기용 보정. 미리보기 iframe은 보안상 allow-same-origin 없이 띄우므로(교사 PIN 등 보호)
// 그 안에서는 localStorage/sessionStorage 접근이 막혀 앱이 멈출 수 있다. 막혀 있으면 메모리 저장소로 대신한다.
const SHIM = `<script>(function(){function mk(){var m={};return{getItem:function(k){return Object.prototype.hasOwnProperty.call(m,k)?m[k]:null},setItem:function(k,v){m[k]=String(v)},removeItem:function(k){delete m[k]},clear:function(){m={}},key:function(i){return Object.keys(m)[i]||null},get length(){return Object.keys(m).length}}}["localStorage","sessionStorage"].forEach(function(n){try{window[n].getItem("__t")}catch(e){try{Object.defineProperty(window,n,{value:mk(),configurable:true})}catch(_){}}})})();</script>`;

export function withPreviewShims(html: string): string {
  if (!html) return html;
  if (/<head[^>]*>/i.test(html)) return html.replace(/<head[^>]*>/i, (m) => m + SHIM);
  if (/<html[^>]*>/i.test(html)) return html.replace(/<html[^>]*>/i, (m) => m + SHIM);
  return SHIM + html;
}
