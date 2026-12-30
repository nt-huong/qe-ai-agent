// @ts-nocheck
/* eslint-disable */
// The design of the UI test report. writePage() writes one HTML file that needs nothing from the internet.
import * as fs from 'node:fs';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const time = ms => { const s = ms / 1000; return s < 10 ? `${s.toFixed(1)} s` : s < 60 ? `${Math.round(s)} s` : s < 3600 ? `${Math.floor(s / 60)} min ${Math.round(s % 60)} s` : `${Math.floor(s / 3600)} h ${Math.round(s % 3600 / 60)} min`; };
const many = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const pill = (kind, text) => `<span class="pill ${kind}">${{ no: '✕', off: '–' }[kind] ?? '✓'} ${esc(text)}</span>`;

export function writePage(file, { options, rows, errors, start, end, logo, font, note, pictures, shown, step: showStep }) {
  const zone = options.timeZone || undefined;
  const when = (t, dateStyle = 'medium') => `${new Intl.DateTimeFormat('en-GB', { dateStyle, timeStyle: 'short', timeZone: zone }).format(t)} ${new Intl.DateTimeFormat('en-GB', { timeZoneName: 'short', timeZone: zone }).formatToParts(t).find(p => p.type === 'timeZoneName').value}`;
  const count = (list, state) => list.filter(r => r.state === state).length;
  const n = rows.length, bad = count(rows, 'failed'), again = count(rows, 'retry'), off = count(rows, 'skipped'), ok = n - bad - off;
  const twice = rows.every(r => r.state !== 'retry' || r.tries === 2), several = key => new Set(rows.map(r => r[key]).filter(Boolean)).size > 1;
  const same = new Map(); for (const r of rows) { const k = `${r.group}|${r.sub}|${r.id}|${r.name}`; same.set(r, k); }
  const repeated = new Set(); { const seen = new Set(); for (const k of same.values()) seen.has(k) ? repeated.add(k) : seen.add(k); }
  const word = r => r.state === 'skipped' ? r.skip : r.state === 'failed' ? 'Failed' : r.state === 'retry' ? (r.tries === 2 ? 'Passed, second try' : `Passed after ${r.tries} tries`) : r.expectedFailure ? 'Passed, known failure' : 'Passed';
  const kind = r => ({ failed: 'no', skipped: 'off' })[r.state] ?? '';
  const groups = [...new Set(rows.map(r => r.group))].map((name, i) => { const all = rows.filter(r => r.group === name).sort((a, b) => (a.id || a.name).localeCompare(b.id || b.name, 'en', { numeric: true }));
    return { name, id: `f-${i + 1}`, all, bad: count(all, 'failed'), off: count(all, 'skipped') }; }).sort((a, b) => b.bad - a.bad || a.name.localeCompare(b.name));
  const tally = (g, total) => [g.bad ? `<span class="t-bad">✕ ${g.bad} failed</span>` : '', g.all.length - g.bad - g.off ? `<span class="t-ok">${g.bad || g.off ? '' : '✓ '}${total && !g.bad && !g.off && g.all.length > 1 ? 'All ' : ''}${g.all.length - g.bad - g.off} passed</span>` : '', g.off ? `<span class="soft">${g.off} skipped</span>` : ''].filter(Boolean).join(', ');
  const envs = [...new Set(rows.map(r => r.env).filter(Boolean))];

  const checks = s => s.checks.length ? `<table class="chk"><thead><tr><th>Check</th><th>Expected</th><th>Actual</th><th>Result</th></tr></thead><tbody>${s.checks.map(c => `<tr class="${c.ok ? '' : 'no'}"><td>${esc(c.name)}</td><td data-l="Expected">${esc(c.expected)}</td><td data-l="Actual">${esc(c.actual)}</td><td><span class="${c.ok ? 't-ok' : 't-bad'}">${c.ok ? '✓ Passed' : '✕ Failed'}</span></td></tr>`).join('')}</tbody></table>` : '';
  const stepRow = (r, s, i) => `<li class="step ${s.failed ? 'no' : ''}"><b>${i + 1}</b><div><h4>${esc(s.title)}</h4>${pill(s.failed ? 'no' : '', s.failed ? 'Failed' : 'Passed')}${s.time === undefined ? '' : `<span class="soft">${time(s.time)}</span>`}${s.reason ? `<p class="why"><b>Reason:</b> ${esc(s.reason)}</p>` : ''}${s.notes?.length ? `<div class="vfy"><span>Verify</span><ul>${s.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul></div>` : ''}${checks(s)}${s.logs.length ? `<div class="log"><span>Log</span><pre>${esc(s.logs.join('\n'))}</pre></div>` : ''}</div>${
    shown(r) && (!showStep || showStep(s)) ? `<div class="pics">${[...new Set(s.shots.filter(f => pictures.has(f)).map(f => pictures.get(f)))].map(p => `<button type="button" data-p="${p.id}" data-a="${esc(`Step ${i + 1}: ${s.title}`)}" aria-label="Enlarge screenshot of step ${i + 1}"></button>`).join('')}</div>` : ''}</li>`;
  const fact = (name, value) => value ? `<div><dt>${name}</dt><dd>${esc(value)}</dd></div>` : '';
  // No annotations in the spec: no list at all.
  const notes = r => r.notes.length ? `<dl class="notes">${r.notes.map(a => `<div><dt>${esc(a.type)}</dt>${a.texts.map(t => `<dd>${esc(t)}</dd>`).join('')}</div>`).join('')}</dl>` : '';
  const testRow = r => {
    const extra = [r.sub, repeated.has(same.get(r)) && [several('env') && r.env, several('browser') ? r.browser.replace(/ [\d.]+$/, '') : !several('env') && r.project].filter(Boolean).join(', '), r.why].filter(Boolean).join(' · ');
    const line = `<span class="id">${esc(r.id)}</span><span class="nm">${esc(r.name)}${extra ? `<span class="soft">${esc(extra)}</span>` : ''}</span>${pill(kind(r), word(r))}`;
    if (r.state === 'skipped') return `<div class="case"><div class="row"><span></span>${line}</div></div>`;
    return `<details class="case ${r.state}"><summary>${line}</summary><template><div class="in"><dl>${fact('Test environment', r.env || 'Not set')}${fact('Browser', r.browser)}${fact('Date run', when(r.start))}${fact('Time taken', time(r.time))}</dl>${notes(r)}${r.steps.length ? `<div class="cols"><span>Step</span><span>Action</span><span>Screenshot</span></div><ol>${r.steps.map((s, i) => stepRow(r, s, i)).join('')}</ol>` : '<p class="soft">This test has no named steps.</p>'}</div></template></details>`;
  };

  const out = fs.openSync(file, 'w');
  const w = text => fs.writeSync(out, text);
  w(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(options.title)}</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>
@font-face{font-family:Archivo;src:url(data:font/woff2;base64,${font('archivo-latin.woff2')}) format("woff2");font-weight:100 900}
@font-face{font-family:Archivo;src:url(data:font/woff2;base64,${font('archivo-vietnamese.woff2')}) format("woff2");font-weight:100 900;unicode-range:U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB}
:root{color-scheme:light dark;--bg:light-dark(#fff,#0e0e0e);--ink:light-dark(#0b0b0b,#f4f4f4);--soft:light-dark(#5a5a5a,#b0b0b0);--line:light-dark(#d4d4d4,#3a3a3a);--panel:light-dark(#f4f4f4,#191919);--ok:light-dark(#3aa862,#4db576);--green:light-dark(#0b6b32,#6fdc97);--greenbg:light-dark(#dcf3e4,#12351f);--red:light-dark(#c80027,#ff6b80);--redfill:light-dark(#c80027,#d92b47);--redbg:light-dark(#ffe9ec,#3a1219)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}html{scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 Archivo,"Segoe UI",system-ui,sans-serif;overflow-x:clip}
main,.top>div{max-width:1240px;margin:auto;padding-inline:max(16px,4vw)}
.top{border-top:12px solid var(--ink)}.top>div{display:flex;flex-wrap:wrap;gap:6px 14px;align-items:center;padding-block:18px;color:var(--soft);font-size:15px}
.top img{width:auto;height:32px}.top b{color:var(--ink);font-size:17px}.top span:last-child{margin-left:auto}
h1{font-size:clamp(34px,5.2vw,52px);line-height:1.05;font-weight:800;letter-spacing:-.02em;margin:0 0 20px;text-wrap:balance}
h2{font-size:clamp(25px,3vw,32px);line-height:1.1;font-weight:800;letter-spacing:-.01em;margin:0 0 8px}p{margin:0;max-width:68ch}.soft{color:var(--soft)}
.first{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:32px 64px;padding-block:clamp(20px,3vw,40px) clamp(36px,5vw,64px)}
.nums{list-style:none;margin:0;padding:0}.nums li{display:grid;grid-template-columns:76px 1fr;align-items:center;border-top:1px solid var(--line);padding:8px 0;font-size:17px}
.nums b{font-size:38px;line-height:1;font-weight:800;color:var(--green)}.nums .bad b,.t-bad{color:var(--red)}.t-ok{color:var(--green);font-weight:600}.t-bad{font-weight:700}
.bars a{display:block;color:inherit;text-decoration:none;padding:11px 0;border-top:1px solid var(--line)}.bars a:hover .n{text-decoration:underline}
.bars .r{display:flex;justify-content:space-between;gap:12px;margin-bottom:6px}.bars .n{font-weight:700}
.bar{display:flex;gap:2px;height:20px}.bar i{flex:1;background:var(--ok)}.bar i.x{flex:none;background:var(--redfill)}.bar i:last-child{border-radius:0 4px 4px 0}
section{border-top:4px solid var(--ink);padding-block:24px clamp(36px,5vw,64px)}
summary{cursor:pointer;list-style:none}summary::-webkit-details-marker{display:none}
.feat{margin-top:18px}.feat>summary{display:flex;justify-content:space-between;gap:12px;align-items:baseline;padding:10px 0}.feat>summary h3{margin:0;font-size:21px;font-weight:700;flex:1}
.feat>summary::before,.case>summary::before{content:"+";width:14px;font-weight:700;color:var(--soft)}details[open]>summary::before{content:"–"!important}
.case{border-top:1px solid var(--line)}.case>summary{display:grid;grid-template-columns:14px 200px minmax(0,1fr) auto;gap:4px 14px;align-items:center;padding:9px 12px;min-height:46px}
.case>summary:hover{background:var(--panel)}.case.failed>summary{background:var(--redbg);font-weight:600}.case[open]>summary{font-weight:700}
.pill{display:inline-block;border-radius:99px;padding:2px 12px;font-size:15px;font-weight:600;white-space:nowrap;background:var(--greenbg);color:var(--green)}.pill.off{background:none;color:var(--soft);padding-inline:0}.pill.no{background:var(--redfill);color:#fff}
.in{background:var(--panel);padding:18px clamp(12px,3vw,28px) 24px}
.why{margin-top:12px}.why b{color:var(--red)}.warn{margin:0 0 18px;padding:10px 14px;border:1px solid var(--redfill);max-width:none}.nums .off b{color:var(--soft)}.bar i.s{background:var(--line)}.case .nm .soft{font-weight:400;font-size:14px;margin-left:8px}.case>div.row{display:grid;grid-template-columns:14px 200px minmax(0,1fr) auto;gap:4px 14px;align-items:center;padding:9px 12px;min-height:46px;color:var(--soft)}.noid .case>summary,.noid .case>.row{grid-template-columns:14px minmax(0,1fr) auto}.noid .case .nm{grid-column:2}.id:empty,.noid .id{display:none}.id:empty+.nm{grid-column:2/4}
dl{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px 24px;margin:0 0 18px}dt{color:var(--soft);font-size:14px}dd{margin:0;font-weight:600;overflow-wrap:anywhere}
.notes{grid-template-columns:minmax(0,1fr);gap:10px;padding-top:14px;border-top:1px solid var(--line)}.notes dd{max-width:80ch;white-space:pre-line}
ol{list-style:none;margin:0;padding:0}.step{display:grid;grid-template-columns:44px minmax(0,1fr) minmax(0,400px);gap:6px 20px;padding:18px 0;border-top:1px solid var(--line)}.step:first-child{border-top:0}
.cols{display:grid;grid-template-columns:44px minmax(0,1fr) minmax(0,400px);gap:6px 20px;position:sticky;top:0;z-index:1;padding:9px 0;background:var(--panel);border-block:2px solid var(--ink);font-weight:700}.cols:not(:has(+ol .pics button)) :last-child{visibility:hidden}
.vfy{margin-top:14px}.vfy span{color:var(--soft);font-size:14px}.vfy ul{margin:4px 0 0;padding:0 0 0 14px;list-style:none;border-left:4px solid var(--soft)}.vfy li{padding:3px 0;font-weight:600;white-space:pre-line;overflow-wrap:anywhere}
.step>b{font-size:21px;line-height:1.2}.step h4{margin:0 0 8px;font-size:17px;line-height:1.3;font-weight:600}.step .soft{font-size:15px;margin-left:8px}
.chk{width:100%;border-collapse:collapse;margin-top:14px;font-size:15px}.chk th{text-align:left;font-weight:400;color:var(--soft);font-size:14px;padding:0 10px 4px 0}.chk td{border-top:1px solid var(--line);padding:7px 10px 7px 0;vertical-align:top;overflow-wrap:anywhere}.chk th:last-child,.chk td:last-child{text-align:right;padding-right:0;white-space:nowrap;width:84px}.chk th:first-child{width:34%}.chk td:nth-child(2),.chk td:nth-child(3){font-weight:600}.chk .no td{background:var(--redbg)}.chk .no td:first-child{padding-left:8px}.chk .no td:last-child{padding-right:8px}.chk .no td:nth-child(3){color:var(--red)}
.log{margin-top:12px}.log span{color:var(--soft);font-size:14px}pre{margin:2px 0 0;padding:9px 12px;background:var(--bg);border:1px solid var(--line);font:13px/1.55 ui-monospace,Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere}
.step button{display:block;width:100%;min-height:60px;margin-bottom:10px;padding:0;border:1px solid var(--line);background:var(--bg);cursor:zoom-in}.step.no button{border:2px solid var(--redfill)}img{display:block;width:100%;height:auto}
:focus-visible{outline:3px solid var(--ok);outline-offset:2px}
dialog{border:0;padding:0;max-width:96vw;max-height:94vh;background:var(--bg)}dialog img{width:auto;height:auto;max-width:96vw;max-height:94vh;cursor:zoom-out}dialog::backdrop{background:#000c}
@media(max-width:760px){.cols{display:none}.first{grid-template-columns:minmax(0,1fr)}.top span:last-child{margin-left:0}dl:not(.notes){grid-template-columns:repeat(2,minmax(0,1fr))}.case>summary,.case>div.row{grid-template-columns:14px minmax(0,1fr) auto;padding-inline:8px}.case .id{grid-column:2;grid-row:2;font-size:14px;color:var(--soft);font-weight:400}.case .nm,.case .id:empty+.nm{grid-column:2;grid-row:1}.case .pill{grid-column:3}.case>summary .pill,.case>.row .pill{grid-row:1/3}.step{grid-template-columns:22px minmax(0,1fr)}.pics{grid-column:1/3}.pill{font-size:14px;padding-inline:9px}.step>div{grid-column:1/3}.step h4{padding-left:34px;margin-top:-26px}.chk thead{display:none}.chk tr{display:grid;grid-template-columns:minmax(0,1fr) auto;padding:8px 0;border-top:1px solid var(--line)}.chk .no{background:var(--redbg);padding-inline:8px}.chk td,.chk .no td{border:0;padding:0;width:auto!important;background:none}.chk td:first-child{grid-row:1}.chk td:last-child{grid-row:1;grid-column:2}.chk td:nth-child(2),.chk td:nth-child(3){grid-column:1/3}.chk td[data-l]::before{content:attr(data-l) ": ";font-weight:400;color:var(--soft)}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}</style></head><body>
<header class="top"><div>${logo ? `<img alt="" src="${logo}">` : ''}<b>${esc(options.title)}</b>${envs.length ? `<span>Test environment${envs.length > 1 ? 's' : ''}: ${esc(envs.join(', '))}</span>` : ''}</div></header>
<main><div class="first"><div><h1>${ok} of ${many(n, 'test')} passed${bad ? `, ${bad} failed` : ''}${off ? `, ${off} skipped` : ''}</h1>
<p class="soft" style="margin-bottom:22px">Run on ${when(start, 'long')}. It took ${time(end - start)}.</p>
<ul class="nums"><li class="${bad ? 'bad' : 'off'}"><b>${bad}</b>failed</li>${again ? `<li><b>${again}</b>${twice ? 'passed on the second try' : 'passed after a retry'}</li>` : ''}<li><b>${ok - again}</b>passed${again ? ' first time' : ''}</li>${off ? `<li class="off"><b>${off}</b>skipped or not run</li>` : ''}</ul></div>
<div class="bars">${groups.map(g => `<a href="#${g.id}"><span class="r"><span class="n">${esc(g.name)}</span><span>${tally(g, true)}</span></span><span class="bar" aria-hidden="true">${[['x', g.bad], ['', g.all.length - g.bad - g.off], ['s', g.off]].filter(([, c]) => c).map(([k, c]) => `<i class="${k}" style="flex:${c}"></i>`).join('')}</span></a>`).join('')}</div></div>
${errors.length ? `<p class="warn">The test run also had ${many(errors.length, 'problem')} outside the test cases: ${esc(errors[0].slice(0, 300))}</p>` : ''}
<section class="${rows.some(r => r.id) ? '' : 'noid'}"><h2>${n === 1 ? '1 test case' : `All ${n} test cases`}</h2><p>Select a test case to see its environment, browser, run date, steps and checks. ${esc(note)}</p>`);
  for (const g of groups) { w(`<details class="feat" open id="${g.id}"><summary><h3>${esc(g.name)}</h3><span>${tally(g)}</span></summary>`); for (const r of g.all) w(testRow(r)); w('</details>'); }
  w('</section></main><dialog id="zoom"><img alt=""></dialog>');
  for (const p of new Map([...pictures.values()].map(p => [p.id, p])).values()) w(`<script type="text/plain" id="p-${p.id}" data-t="${p.type}">${p.data}</script>\n`);
  w(`<script>{const z=document.getElementById('zoom'),zi=z.querySelector('img');
document.querySelectorAll('details.case').forEach(c=>c.addEventListener('toggle',()=>{const t=c.querySelector('template');if(!c.open||!t)return;t.replaceWith(t.content.cloneNode(true));
c.querySelectorAll('button[data-p]').forEach(b=>{const p=document.getElementById('p-'+b.dataset.p),i=new Image();i.alt=b.dataset.a;i.src='data:image/'+p.dataset.t+';base64,'+p.textContent;b.append(i)})}));
document.addEventListener('click',e=>{const i=e.target.closest('.step button')?.querySelector('img');if(i){zi.src=i.src;zi.alt=i.alt;z.showModal()}});z.addEventListener('click',()=>z.close());
document.querySelectorAll('.bars a').forEach(a=>a.addEventListener('click',()=>{document.getElementById(a.getAttribute('href').slice(1)).open=true}))}</script></body></html>`);
  fs.closeSync(out);
}
