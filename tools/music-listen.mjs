// Страница прослушивания проб: node tools/music-listen.mjs [папка с list.txt] → qa/tmp/music/index.html (открыть двойным щелчком).
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from './bundle.mjs';
const dir = path.resolve(ROOT, process.argv[2] ?? 'qa/tmp/music'),
  rows = readFileSync(path.join(dir, 'list.txt'), 'utf8').trim().split('\n').map(l => l.match(/^(\d+) «(.+?)» (.+?), (\d+) уд\/мин.*?(\d+:\d+)/));
writeFileSync(
  path.join(dir, 'index.html'),
  `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Ночная поездка: десять песен</title>
<style>body{margin:0;background:#0e0b14;color:#f3e9dc;font:17px/1.5 system-ui,sans-serif}main{max-width:44rem;margin:0 auto;padding:24px 16px 120px}h1{color:#ffb457;margin:0 0 4px}
li{display:flex;gap:12px;align-items:center;padding:8px 0;border-bottom:1px solid #2a2433}ol{list-style:none;padding:0}button{font:inherit;color:inherit;background:#2a2433;border:0;border-radius:5px;min-height:44px;padding:0 16px;cursor:pointer}
button[aria-pressed=true]{background:#ffb457;color:#241503}small{color:#a99fae;display:block}footer{position:fixed;inset:auto 0 0;background:#1b1722;padding:12px 16px}footer div{max-width:44rem;margin:0 auto;display:flex;gap:12px;align-items:center}audio{flex:1;min-width:0}</style>
<main><h1>Десять песен подряд</h1><p>Вопрос один: какие хочется выключить? «Плёнка» переключается на ходу с того же места.</p><ol>
${rows.map(m => `<li><button data-n="${m[1]}" aria-label="Играть ${m[2]}">${m[1]}</button><span>${m[2]}<small>${m[3]}, ${m[4]} уд/мин, ${m[5]}</small></span></li>`).join('\n')}
</ol></main><footer><div><button id="t" aria-pressed="true">Плёнка</button><audio id="a" controls></audio></div></footer>
<script>const a=document.getElementById('a'),t=document.getElementById('t'),all=[...document.querySelectorAll('[data-n]')];let n=all[0].dataset.n,tape=true;
function load(at,go){a.src=n+(tape?'':'-clean')+'.mp3';a.onloadedmetadata=()=>{a.currentTime=at;if(go)a.play()};all.forEach(b=>b.setAttribute('aria-pressed',b.dataset.n===n))}
all.forEach(b=>b.onclick=()=>{n=b.dataset.n;load(0,true)});t.onclick=()=>{tape=!tape;t.setAttribute('aria-pressed',tape);load(a.currentTime,!a.paused)};
a.onended=()=>{const i=all.findIndex(b=>b.dataset.n===n)+1;if(i<all.length){n=all[i].dataset.n;load(0,true)}};load(0,false)</script></html>`,
);
console.log(path.join(dir, 'index.html'));
