// @ts-nocheck
/* eslint-disable */
// The design of the UI test report. writePage() writes one HTML file that needs nothing from the internet.
import * as fs from 'node:fs';

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const time = ms => { const s = ms / 1000; return s < 10 ? `${s.toFixed(1)} s` : s < 60 ? `${Math.round(s)} s` : s < 3600 ? `${Math.floor(s / 60)} min ${Math.round(s % 60)} s` : `${Math.floor(s / 3600)} h ${Math.round(s % 3600 / 60)} min`; };
const many = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const pill = (kind, text) => `<span class="pill ${kind}">${{ no: '✕', off: '–' }[kind] ?? '✓'} ${esc(text)}</span>`;

export function writePage(file, { options, rows, errors, start, end, logo, note, pictures, shown, step: showStep }) {
  const zone = options.timeZone || undefined;
  const when = t => `${new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: zone }).format(t)} ${new Intl.DateTimeFormat('en-GB', { timeZoneName: 'short', timeZone: zone }).formatToParts(t).find(p => p.type === 'timeZoneName').value}`;
  const count = (list, state) => list.filter(r => r.state === state).length;
  const n = rows.length, bad = count(rows, 'failed'), off = count(rows, 'skipped'), ok = n - bad - off, ran = n - off;
  const envs = [...new Set(rows.map(r => r.env).filter(Boolean))], bare = b => b.replace(/ [\d.]+$/, ''), browsers = [...new Set(rows.map(r => r.browser).filter(Boolean))].filter((b, i, l) => !l.some(x => x.startsWith(`${b} `))), several = new Set(rows.map(r => bare(r.browser)).filter(Boolean)).size > 1;
  const key = r => `${r.group}|${r.sub}|${r.id}|${r.name}`, seen = new Set(), repeated = new Set();
  for (const r of rows) seen.has(key(r)) ? repeated.add(key(r)) : seen.add(key(r));
  const word = r => r.state === 'skipped' ? r.skip : r.state === 'failed' ? 'Failed' : r.state === 'retry' ? (r.tries === 2 ? 'Passed, second try' : `Passed after ${r.tries} tries`) : r.expectedFailure ? 'Passed, known failure' : 'Passed';
  const kind = r => ({ failed: 'no', skipped: 'off' })[r.state] ?? '';
  // The ID and name of a test case. In a spec written as test.describe('ID: name') with test('Pre-condition: ...') inside,
  // the name comes from the describe, and the test title is shown as the pre-condition when the test case is opened.
  const split = text => { const [, id = '', name = text] = text.match(/^\[?((?:[A-Z][A-Z0-9]*[-_])+(?:\d+|[A-Z]+\d{2,})|TC\d+)\]?[\s:.–-]+(\S.*)$/s) ?? []; return { id, name }; };
  const isPre = text => /^pre[\s-]?conditions?\b/i.test(text);
  const info = new Map(rows.map(r => {
    const own = r.id ? r : split(r.name), pre = isPre(own.name), path = [r.group, ...r.sub.split(' › ')].filter(Boolean), marked = path.map(p => split(p).id !== '').lastIndexOf(true);
    if (own.id && !pre || marked < 0 && !pre) return [r, { id: own.id, name: own.name, more: r.sub, pre: '' }];
    const at = marked < 0 ? path.length - 1 : marked, spec = split(path[at]);
    return [r, { id: spec.id || own.id, name: spec.name, more: [...path.filter((p, i) => i && i !== at), pre ? '' : own.name].filter(Boolean).join(' › '), pre: pre ? own.name.replace(/^pre[\s-]?conditions?[\s:.–-]*/i, '') : '' }];
  }));
  const twins = r => { const c = info.get(r); return [...info.values()].some(o => o.id === c.id && o.name === c.name && o.more === c.more && o.pre !== c.pre); };
  // One list for the whole run: failed tests first, then by test ID.
  const order = r => info.get(r).id || info.get(r).name;
  const list = [...rows].sort((a, b) => (b.state === 'failed') - (a.state === 'failed') || order(a).localeCompare(order(b), 'en', { numeric: true }));

  // ---- One step: number, action with Verify lines and checks, screenshot ----
  const verify = s => s.notes?.length ? `<ul class="vfy" aria-label="Verify">${s.notes.map(t => `<li>${esc(t)}</li>`).join('')}</ul>` : '';
  const checks = s => s.checks.length ? `<table><thead><tr><th>Check</th><th>Expected</th><th>Actual</th><th>Result</th></tr></thead><tbody>${s.checks.map(c => `<tr class="${c.ok ? '' : 'no'}"><td>${esc(c.name)}</td><td data-l="Expected">${esc(c.expected)}</td><td data-l="Actual">${esc(c.actual)}</td><td class="${c.ok ? 'good' : 'bad'}">${c.ok ? '✓ Passed' : '✕ Failed'}</td></tr>`).join('')}</tbody></table>` : '';
  const log = s => options.showLog && s.logs.length ? `<p class="lbl">Console log</p><pre>${esc(s.logs.join('\n'))}</pre>` : '';
  const shots = (r, s, i) => shown(r) && (!showStep || showStep(s)) ? [...new Set(s.shots.filter(f => pictures.has(f)).map(f => pictures.get(f)))].map(p => `<button type="button" data-p="${p.id}" data-a="${esc(`Step ${i + 1}: ${s.title}`)}" aria-label="Enlarge the screenshot of step ${i + 1}"></button>`).join('') : '';
  const stepRow = (r, s, i) => `<li class="step ${s.failed ? 'no' : ''}"><b class="num">${i + 1}</b><div><h4><span class="${s.failed ? 'bad' : 'good'}">${s.failed ? '✕' : '✓'}</span> ${esc(s.title)}${s.time === undefined ? '' : ` <small>${time(s.time)}</small>`}</h4>${s.reason ? `<p class="why"><b>Reason:</b> ${esc(s.reason)}</p>` : ''}${verify(s)}${checks(s)}${log(s)}</div><div class="pics">${shots(r, s, i)}</div></li>`;

  // ---- One test case ----
  const fact = (name, value) => value ? `<div><dt>${name}</dt><dd>${esc(value)}</dd></div>` : '';
  // The annotations of the spec, such as Pre-condition. Without annotations this part is left out.
  const notes = r => {
    const { pre } = info.get(r), list = [...(r.notes ?? [])], at = list.findIndex(a => isPre(a.type));
    if (pre) list.unshift({ type: 'Pre-condition', texts: [...new Set([pre, ...(at < 0 ? [] : list.splice(at, 1)[0].texts)])] });
    return list.length ? `<div class="pre">${list.map(a => `<p><b>${esc(a.type)}${a.texts.length ? ':' : ''}</b> ${a.texts.map(esc).join('<br>')}</p>`).join('')}</div>` : '';
  };
  const stepCount = r => { const no = r.steps.filter(s => s.failed).length; return no ? `${r.steps.length - no} of ${many(r.steps.length, 'step')} passed, ${no} failed` : `${many(r.steps.length, 'step')} passed`; };
  const testRow = r => {
    const c = info.get(r), extra = [c.more, twins(r) && c.pre, envs.length > 1 && r.env, several ? bare(r.browser) : envs.length < 2 && repeated.has(key(r)) && r.project, r.why].filter(Boolean).join(' · ');
    const find = `data-s="${kind(r) || 'ok'}" data-q="${esc([r.id, r.name, r.sub, r.env, r.browser, r.group].join(' ').toLowerCase())}"`;
    const line = `<span class="nm">${c.id ? `<span class="id">${esc(c.id)}</span>` : ''}<span>${esc(c.name)}</span>${extra ? `<small>${esc(extra)}</small>` : ''}</span>`;
    if (r.state === 'skipped') return `<div class="case off" ${find}><div class="row">${line}${pill('off', word(r))}</div></div>`;
    return `<details class="case ${kind(r)}" ${find}><summary class="row">${line}<span class="cnt">${many(r.steps.length, 'step')}</span>${pill(kind(r), word(r))}<span class="tog"></span></summary><template><div class="in">${notes(r)}${
      r.steps.length ? `<p class="sum">${stepCount(r)} · ${time(r.time)}</p><div class="cols"><span>Step</span><span>Action</span><span>Screenshot</span></div><ol>${r.steps.map((s, i) => stepRow(r, s, i)).join('')}</ol>` : `<p class="sum">This test has no named steps · ${time(r.time)}</p>`}</div></template></details>`;
  };

  const card = (name, value, cls = '', more = '') => `<div class="card"><span>${name}</span><b class="${cls}">${value}</b>${more ? `<small>${more}</small>` : ''}</div>`;
  const tab = (id, name, c) => `<button type="button" data-f="${id}" aria-pressed="${id === 'all'}">${name} (${c})</button>`;

  const out = fs.openSync(file, 'w');
  const w = text => fs.writeSync(out, text);
  w(`<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>${esc(options.title)}</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>
:root{color-scheme:light dark;--bg:light-dark(#eceef3,#111318);--card:light-dark(#fff,#1b1e25);--in:light-dark(#f5f6f9,#15181e);--ink:light-dark(#14161c,#eef0f4);--soft:light-dark(#555b69,#a9b0be);--line:light-dark(#dfe2ea,#30343e);--blue:light-dark(#2b47c4,#93a7ff);--bluebg:light-dark(#e6ebfd,#232c50);--green:light-dark(#1d6b2c,#7fd993);--greenbg:light-dark(#d9f2dc,#17371f);--bar:light-dark(#3a9a44,#4cb158);--red:light-dark(#b3191f,#ff8a8a);--redbg:light-dark(#fde4e4,#43191c);--brown:light-dark(#82420f,#e6a875);--brownbg:light-dark(#f6e9dc,#3a2a1b)}
:root[data-theme=light]{color-scheme:light}:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box;min-width:0}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.5 Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;overflow-x:clip}
h1,h2,h3,h4,p,dl,dd,ol,ul{margin:0;padding:0}ol,ul{list-style:none}small{font-size:14px;font-weight:400;color:var(--soft)}.good{color:var(--green)}.bad{color:var(--red)}
button,input{font:inherit;color:inherit}button{cursor:pointer}:focus-visible{outline:3px solid var(--blue);outline-offset:2px}
main,header>div{max-width:1360px;margin:auto;padding-inline:max(16px,3vw)}
header{background:var(--card);border-bottom:1px solid var(--line)}header>div{display:flex;flex-wrap:wrap;gap:8px 16px;align-items:center;min-height:68px;padding-block:10px}header b{font-size:19px;margin-right:auto}header img{height:32px}
.btn{background:var(--card);color:var(--ink);border:1px solid var(--line);border-radius:10px;padding:8px 14px;min-height:44px}.btn:hover{background:var(--in)}#theme i{display:inline-block;width:14px;height:14px;margin-right:8px;vertical-align:-1px;border:2px solid;border-radius:50%;background:linear-gradient(90deg,currentColor 50%,#0000 50%)}
main{padding-block:32px 56px;display:grid;gap:20px}
.top{display:flex;flex-wrap:wrap;gap:12px;justify-content:space-between;align-items:start}.over{font-size:13px;font-weight:600;letter-spacing:.1em;text-transform:uppercase;color:var(--soft)}
h1{font-size:clamp(28px,4vw,38px);line-height:1.15;letter-spacing:-.02em;margin:6px 0}h2{font-size:21px;line-height:1.25}
.pill{display:inline-block;border-radius:99px;padding:3px 12px;font-size:14px;font-weight:600;white-space:nowrap;background:var(--greenbg);color:var(--green)}.pill.no{background:var(--redbg);color:var(--red)}.pill.off{background:var(--brownbg);color:var(--brown)}
.cards{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:16px}.card,.box{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:20px 22px}.card>*{display:block}.card span{font-size:15px;font-weight:500;color:var(--soft)}.card b{font-size:34px;line-height:1.3}.brown{color:var(--brown)}
.ends{display:flex;flex-wrap:wrap;gap:6px 16px;justify-content:space-between;align-items:center;color:var(--soft);font-size:15px}.ends h2{color:var(--ink)}
.bar{display:flex;gap:2px;height:10px;margin:14px 0 10px;border-radius:9px;overflow:hidden;background:var(--line)}.bar i{background:var(--bar)}.bar .x{background:var(--red)}.bar .s{background:var(--brown);opacity:.6}
.warn{border:1px solid var(--red);border-radius:12px;padding:12px 16px;background:var(--redbg)}
.tools{display:flex;flex-wrap:wrap;gap:8px;margin:18px 0 16px}.tools button{background:var(--card);border:1px solid var(--line);border-radius:9px;padding:8px 16px;min-height:44px;font-weight:600;font-size:15px}.tools button:hover{background:var(--in)}.tools [aria-pressed=true]{background:var(--bluebg);border-color:var(--blue);color:var(--blue)}
.tools input{flex:1 1 260px;background:var(--card);border:1px solid var(--line);border-radius:9px;padding:8px 14px;min-height:44px}.tools input::placeholder{color:var(--soft);opacity:1}
.list{display:grid;grid-template-columns:minmax(0,1fr);gap:1px;background:var(--line);border:1px solid var(--line);border-radius:12px;overflow:clip}.case,.none{background:var(--card)}.none{padding:18px;color:var(--soft)}.btn:disabled{opacity:.5;cursor:default}
summary{cursor:pointer;list-style:none}summary::-webkit-details-marker{display:none}
.row{display:flex;gap:10px 14px;align-items:center;padding:14px 18px}
summary.row:hover{background:var(--in)}.nm{flex:1}.nm>*{display:block}.id{color:var(--blue);font-weight:700;font-size:15px}.cnt{color:var(--soft);font-size:15px;white-space:nowrap}.case .nm{font-weight:500}.case.no>.row{background:var(--redbg)}.case.no>.row .pill{background:var(--card)}
.tog{color:var(--blue);font-size:15px;font-weight:600;width:74px;text-align:right}.tog::after{content:"Details ▾"}[open]>.row .tog::after{content:"Close ▴"}
.in{background:var(--in);border-top:1px solid var(--line);padding:20px clamp(14px,3vw,48px) 26px}
.pre{background:var(--card);border:1px solid var(--line);border-left:4px solid var(--blue);border-radius:8px;padding:12px 16px;margin-bottom:16px;display:grid;gap:6px;overflow-wrap:anywhere;white-space:pre-line}
dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,200px),1fr));gap:12px 24px;margin:14px 0 18px}dt{color:var(--soft);font-size:14px}dd{font-weight:600;overflow-wrap:anywhere}
.sum{margin:18px 0 10px;color:var(--soft)}
.cols,.step{display:grid;grid-template-columns:44px minmax(0,1fr) minmax(0,44%);gap:8px 20px}
.cols{position:sticky;top:0;z-index:1;background:var(--in);padding:10px 0;border-block:1px solid var(--line);font-weight:700}.cols:not(:has(+ol .pics button)) :last-child{visibility:hidden}
ol:not(:has(.pics button)) .step{grid-template-columns:44px minmax(0,1fr)}ol:not(:has(.pics button)) .pics{display:none}
.step{padding:18px 0;border-top:1px solid var(--line)}.step:first-child{border:0}.num{font-size:18px}.step h4{font-size:17px;line-height:1.45;font-weight:600;overflow-wrap:anywhere}
.why{margin-top:10px;overflow-wrap:anywhere}.why b{color:var(--red)}.lbl{margin:12px 0 4px;color:var(--soft);font-size:14px}
.vfy{margin-top:10px;padding-left:12px;border-left:3px solid var(--soft)}.vfy li{padding:2px 0;white-space:pre-line;overflow-wrap:anywhere}
table{width:100%;border-collapse:collapse;margin-top:12px;font-size:15px}th{text-align:left;font-weight:500;color:var(--soft);font-size:14px}th,td{padding:7px 10px 7px 0;vertical-align:top;overflow-wrap:anywhere}td{border-top:1px solid var(--line)}th:first-child{width:36%}th:last-child,td:last-child{width:86px;white-space:nowrap;text-align:right;padding-right:0;font-weight:600}tr.no td{background:var(--redbg)}tr.no td:first-child{padding-left:8px}tr.no td:last-child{padding-right:8px}tr.no td:nth-child(3){color:var(--red);font-weight:600}
pre{margin:0;padding:10px 12px;background:var(--card);border:1px solid var(--line);border-radius:8px;font:13px/1.55 ui-monospace,Menlo,Consolas,monospace;white-space:pre-wrap;overflow-wrap:anywhere}
.pics button{display:block;width:100%;min-height:60px;margin-bottom:10px;padding:0;border:1px solid var(--line);border-radius:8px;overflow:hidden;background:var(--card);cursor:zoom-in}.step.no .pics button{border:2px solid var(--red)}.pics img{display:block;width:100%;height:auto}
dialog{border:0;padding:0;max-width:96vw;max-height:94vh}dialog img{display:block;max-width:96vw;max-height:94vh;cursor:zoom-out}dialog::backdrop{background:#000c}[hidden]{display:none!important}
@media(max-width:860px){.cards{grid-template-columns:repeat(2,minmax(0,1fr))}.card{padding:14px 16px}dl{gap:10px}.cols{display:none}.step{grid-template-columns:28px minmax(0,1fr)}.pics{grid-column:1/3}.pics:empty{display:none}.row{flex-wrap:wrap;padding:12px}.case .row{padding-left:12px}.case .nm{flex-basis:100%}.tog{margin-left:auto}.box{padding:16px 14px}thead{display:none}tr{display:grid;grid-template-columns:minmax(0,1fr) auto;padding:8px 0;border-top:1px solid var(--line)}td{border:0;padding:0}td:last-child{grid-area:1/2;width:auto}td[data-l]{grid-column:1/3}td[data-l]::before{content:attr(data-l) ": ";color:var(--soft)}}
</style></head><body>
<header><div>${logo ? `<img alt="" src="${logo}">` : ''}<b>${esc(options.title)}</b>${envs.length ? `<span>Environment${envs.length > 1 ? 's' : ''}: ${esc(envs.join(', '))}</span>` : ''}<button type="button" class="btn" id="theme"><i></i>Theme</button></div></header>
<main><div class="top"><div><p class="over">Automation execution report</p><h1>Test execution overview</h1><p class="cnt">${when(start)} · Duration ${time(end - start)}</p></div>${bad ? pill('no', `${many(bad, 'test')} failed`) : pill('', off ? 'All tests that ran passed' : 'All tests passed')}</div>
<div class="cards">${card('Total tests', n)}${card('Passed', ok, 'good')}${card('Failed', bad, 'bad')}${card('Skipped', off, 'brown')}${card('Pass rate', ran ? `${Math.floor(ok / ran * 100)}%` : '–', '', off ? `of the ${ran} tests that ran` : '')}</div>
${errors.length ? `<p class="warn">The test run also had ${many(errors.length, 'problem')} outside the test cases: ${esc(errors[0].slice(0, 300))}</p>` : ''}
<div class="box"><div class="ends"><h2>Execution summary</h2><span>${time(end - start)} total</span></div><dl>${fact('Environment', envs.join(', ') || 'Not set')}${fact('Browser', browsers.join(', '))}${fact('Date run', when(start))}</dl><div class="bar" aria-hidden="true">${[['x', bad], ['', ok], ['s', off]].filter(([, c]) => c).map(([k, c]) => `<i class="${k}" style="flex:${c}"></i>`).join('')}</div><div class="ends"><span>${many(new Set(rows.map(r => r.group)).size, 'spec')} · ${many(n, 'test')}</span><span>${ok} passed · ${bad} failed · ${off} skipped</span></div></div>
<div class="box"><div class="ends"><div><h2>Test results</h2><p>Expand a test case to inspect steps, checks and screenshots. ${esc(note)}</p></div><button type="button" class="btn" id="fold">Collapse all</button></div>
<div class="tools">${tab('all', 'All', n)}${tab('ok', 'Passed', ok)}${tab('no', 'Failed', bad)}${tab('off', 'Skipped', off)}<input id="find" type="search" placeholder="Search test ID, name, environment..." aria-label="Search test cases"></div><div class="list">`);
  for (const r of list) w(testRow(r));
  w('<p class="none" id="none" hidden>No test case fits this filter.</p></div></div></main><dialog id="zoom"><img alt=""></dialog>');
  for (const p of new Map([...pictures.values()].map(p => [p.id, p])).values()) w(`<script type="text/plain" id="p-${p.id}" data-t="${p.type}">${p.data}</script>\n`);
  w(`<script>{const $=i=>document.getElementById(i),all=q=>[...document.querySelectorAll(q)],root=document.documentElement,store=(k,v)=>{try{return v===undefined?localStorage.getItem(k):localStorage.setItem(k,v)}catch{}};
if(store('qe-theme'))root.dataset.theme=store('qe-theme');
$('theme').onclick=()=>{const dark=root.dataset.theme?root.dataset.theme==='dark':matchMedia('(prefers-color-scheme: dark)').matches;store('qe-theme',root.dataset.theme=dark?'light':'dark')};
// The steps and pictures of a test case are made when it is opened.
all('details.case').forEach(c=>c.addEventListener('toggle',()=>{const t=c.querySelector('template');if(!c.open||!t)return;t.replaceWith(t.content.cloneNode(true));
c.querySelectorAll('button[data-p]').forEach(b=>{const p=$('p-'+b.dataset.p),i=new Image();i.alt=b.dataset.a;i.src='data:image/'+p.dataset.t+';base64,'+p.textContent;b.append(i)})}));
let state='all';const cases=all('.case'),tests=all('details.case'),label=()=>$('fold').disabled=!tests.some(c=>c.open);
const filter=()=>{const words=$('find').value.toLowerCase().split(/\\s+/).filter(Boolean);let any=false;for(const c of cases){const fits=(state==='all'||c.dataset.s===state)&&words.every(x=>c.dataset.q.includes(x));c.hidden=!fits;any||=fits}$('none').hidden=any};
all('[data-f]').forEach(b=>b.onclick=()=>{state=b.dataset.f;all('[data-f]').forEach(x=>x.setAttribute('aria-pressed',x===b));filter()});$('find').oninput=filter;
$('fold').onclick=()=>tests.forEach(c=>c.open=false);tests.forEach(c=>c.addEventListener('toggle',label));label();
const z=$('zoom'),zi=z.querySelector('img');document.addEventListener('click',e=>{const i=e.target.closest('.pics button')?.querySelector('img');if(i){zi.src=i.src;zi.alt=i.alt;z.showModal()}});z.onclick=()=>z.close()}</script></body></html>`);
  fs.closeSync(out);
}
