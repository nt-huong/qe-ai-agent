#!/usr/bin/env node
// Plans and checks a refactor of a Playwright project, screen by screen. Needs Node.js 18.17 or later and no extra packages.
//   node refactor.mjs scan     --root <project> [--config <file>]           list the screens and what to improve
//   node refactor.mjs baseline --root <project> [--env "A=1 B=2"] [--project <name,name>]   write down what every test does now
//   node refactor.mjs next     --root <project> [--screen <name>]           the details of one screen, by default the next one to do
//   node refactor.mjs check    --root <project> [--screen <name>] [--from-start]   compare with the baseline
//   node refactor.mjs done     --root <project> --screen <name> [--accept "<reason>"] [--note "<text>"]
//   node refactor.mjs set      --root <project> [--screen <name> --status todo|doing|blocked|skipped] [--note "<text>"] [--allow titles,steps]
//   node refactor.mjs clean    --root <project>                             remove temporary files after a stopped run
// It never changes the project's code. It writes only to qe-automation/refactor/ and runs no real browser, network or test.
import { execFileSync, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const here = path.dirname(fileURLToPath(import.meta.url));
const [command, ...rest] = process.argv.slice(2);
const args = {};
for (let i = 0; i < rest.length; i++) if (rest[i].startsWith('--')) args[rest[i].slice(2)] = rest[i + 1] === undefined || rest[i + 1].startsWith('--') ? '' : rest[++i];
const say = (...lines) => console.log(lines.join('\n'));
const stop = message => { console.log(`ERROR: ${message}`); process.exit(1); };
const read = file => fs.readFileSync(file, 'utf8');
const slash = p => p.split(path.sep).join('/');
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const secretName = /pass|pwd|secret|token|credential|api_?key|private_?key/i;
const cut = (text, n = 160) => (text.length > n ? `${text.slice(0, n - 1)}…` : text);

// ---- The project ----
const skipFolder = /^(node_modules|\.git|\.cursor|\.claude|dist|build|out|coverage|test-results|playwright-report|playwright-ui-report|allure-results|allure-report|blob-report|qe-report|qe-reports|qe-automation|\.next|\.cache|\.yarn)$/;
function walk(dir, found = [], depth = 0) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { if (!skipFolder.test(e.name) && depth < 12) walk(path.join(dir, e.name), found, depth + 1); } else if (e.isFile()) found.push(path.join(dir, e.name));
  }
  return found;
}
if (!['scan', 'baseline', 'next', 'check', 'done', 'set', 'clean'].includes(command)) stop('Use one of: scan, baseline, next, check, done, set, clean.');
let project = path.resolve(args.root || '.');
if (!fs.existsSync(project)) stop(`The folder ${project} does not exist.`);
while (!fs.existsSync(path.join(project, 'package.json'))) { if (path.dirname(project) === project) stop(`No package.json was found in or above ${path.resolve(args.root || '.')}.`); project = path.dirname(project); }
project = fs.realpathSync(project);
const rel = file => slash(path.relative(project, file)) || '.';
const pkg = JSON.parse(read(path.join(project, 'package.json')).replace(/^\uFEFF/, ''));
const work = path.join(project, 'qe-automation', 'refactor'), stateFile = path.join(work, 'state.json');
const state = fs.existsSync(stateFile) ? JSON.parse(read(stateFile)) : { version: 1, settings: { allow: [] }, screens: [], decisions: [] };
function save() { fs.mkdirSync(work, { recursive: true }); fs.writeFileSync(stateFile, JSON.stringify(state, null, 1)); }
const pack = (name, data) => { fs.mkdirSync(work, { recursive: true }); fs.writeFileSync(path.join(work, name), zlib.gzipSync(JSON.stringify(data))); };
const unpack = name => { const file = path.join(work, name); return fs.existsSync(file) ? JSON.parse(zlib.gunzipSync(fs.readFileSync(file))) : undefined; };
const git = (...a) => { try { return execFileSync('git', ['-C', project, ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 1 << 28 }); } catch { return undefined; } };

// The scripts in package.json show which config, environment and Playwright project the team uses.
const scripts = Object.entries(pkg.scripts ?? {}).filter(([, s]) => /\bplaywright\s+test\b/.test(s)).map(([name, s]) => ({
  name, config: s.match(/(?:--config|-c)[= ]+["']?([^\s"']+)/)?.[1], projects: [...s.matchAll(/--project[= ]+["']?([^\s"']+)/g)].map(m => m[1]),
  env: [...s.matchAll(/(?:^|\s)([A-Z][A-Z0-9_]*)=("[^"]*"|'[^']*'|[^\s&;]*)(?=\s)/g)].map(m => [m[1], m[2].replace(/^["']|["']$/g, '')]),
}));
function findConfig() {
  const given = args.config || state.settings.config;
  if (given) { const file = path.resolve(project, given); return fs.existsSync(file) ? file : stop(`The config file ${given} does not exist in ${project}.`); }
  const named = [...new Set(scripts.map(s => s.config).filter(Boolean))].map(c => path.resolve(project, c)).filter(f => fs.existsSync(f));
  const pick = named.length ? named : walk(project).filter(f => /^playwright[\w.-]*config[\w.-]*\.[cm]?[jt]s$/.test(path.basename(f)));
  if (!pick.length) stop('No Playwright config was found. Run again with --config <file>.');
  if (pick.length > 1) { const main = pick.filter(f => /^playwright\.config\.[cm]?[jt]s$/.test(path.basename(f))); if (main.length === 1) return main[0]; say('ERROR: SEVERAL CONFIGS', ...pick.map(f => `- ${rel(f)}`), 'Run again with --config <file>.'); process.exit(1); }
  return pick[0];
}
const code = () => walk(project).filter(f => /\.[cm]?[jt]sx?$/.test(f) && !/\.d\.[cm]?ts$|^huong-dryrun/.test(path.basename(f)) && fs.statSync(f).size < 2e6);
const digest = () => { const h = crypto.createHash('sha256'); for (const f of code().sort()) h.update(rel(f)).update(fs.readFileSync(f)); return h.digest('hex').slice(0, 16); };

// ---- Reading code without a parser: strings and comments become blanks of the same length ----
function mask(text) {
  const chars = [...text.split('')], comments = [], stack = []; let i = 0;
  const blank = (from, to) => { for (let j = from; j < to; j++) if (chars[j] !== '\n') chars[j] = ' '; };
  const template = () => { const from = i; while (i < text.length && text[i] !== '`') { if (text[i] === '\\') i++; else if (text[i] === '$' && text[i + 1] === '{') { blank(from, i); i += 2; stack.push('{'); return; } i++; } blank(from, i); i++; };
  while (i < text.length) {
    const c = text[i], two = text.slice(i, i + 2);
    if (two === '//' || two === '/*') { const from = i, end = two === '//' ? text.indexOf('\n', i) : text.indexOf('*/', i + 2) + 2; i = end < (two === '//' ? 0 : 2) ? text.length : end; comments.push([from, i]); blank(from, i); }
    else if (c === '"' || c === "'") { const from = ++i; while (i < text.length && text[i] !== c && text[i] !== '\n') i += text[i] === '\\' ? 2 : 1; blank(from, Math.min(i, text.length)); i++; }
    else if (c === '`') { i++; template(); }
    else if (c === '/' && /(^|[(,=:[!&|?{};\n]|\breturn|=>)\s*$/.test(text.slice(Math.max(0, i - 20), i))) { const from = ++i; let set = false; while (i < text.length && text[i] !== '\n' && (set || text[i] !== '/')) { if (text[i] === '\\') i++; else if (text[i] === '[') set = true; else if (text[i] === ']') set = false; i++; } blank(from, Math.min(i, text.length)); i++; }
    else if (c === '{' && stack.length) { stack.push('x'); i++; }
    else if (c === '}' && stack.length) { i++; if (stack.pop() === '{') template(); }
    else i++;
  }
  return { bare: chars.join(''), comments };
}
function close(bare, from) { // the position after the bracket that closes the one at `from`
  const open = bare[from], end = { '(': ')', '{': '}', '[': ']' }[open]; let depth = 0;
  for (let i = from; i < bare.length; i++) { if (bare[i] === open) depth++; else if (bare[i] === end && --depth === 0) return i + 1; }
  return bare.length;
}
function functions(bare) {
  const found = [];
  for (const m of bare.matchAll(/(?<![\w$.])([A-Za-z_$][\w$]*)\s*(?:<[^<>(){}]*>)?\s*(=\s*(?:async\s*)?)?\(/g)) {
    if (/^(if|for|while|switch|catch|return|await|function|super|new|typeof|async|expect)$/.test(m[1])) continue;
    const open = m.index + m[0].length - 1, params = close(bare, open); let i = params;
    const blank = () => { while (/\s/.test(bare[i] ?? '')) i++; };
    blank();
    if (bare[i] === ':') { i++; blank(); let angle = 0; for (; i < bare.length; i++) { const c = bare[i]; if (c === '<') angle++; else if (c === '>' && bare[i - 1] !== '=') angle--; else if (c === '{' && (angle > 0 || /[:|&]\s*$/.test(bare.slice(Math.max(0, i - 5), i)))) i = close(bare, i) - 1; else if (angle <= 0 && (c === '{' || c === ';' || (c === '=' && bare[i + 1] === '>'))) break; } }
    if (m[2]) { if (bare.slice(i, i + 2) !== '=>') continue; i += 2; blank(); }
    if (bare[i] === '{') found.push({ name: m[1], start: m.index, params: [open, params], body: [i, close(bare, i)] });
  }
  return found;
}
const waiting = /^(toBe(Visible|Hidden|Enabled|Disabled|Checked|Editable|Empty|Focused|Attached|InViewport)|toHave(Text|URL|Title|Count|Value|Values|Attribute|Class|CSS|Id|Screenshot|Role)|toContain(Text|Class)|toBeOK)$/;

function inspect(file, idValues) {
  const text = read(file), { bare, comments } = mask(text), lines = text.split('\n'), starts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1);
  const line = at => { let lo = 0, hi = starts.length - 1; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= at) lo = mid; else hi = mid - 1; } return lo + 1; };
  const all = (re, on = bare) => [...on.matchAll(re)], found = {}, decide = [];
  const add = (key, at) => (found[key] ??= []).push(line(at)), ask = (key, at) => decide.push({ key, line: line(at), text: lines[line(at) - 1].trim() });
  const fns = functions(bare), finders = all(/\.\s*(getBy(?:Role|TestId|Text|Label|Placeholder|AltText|Title)|locator|frameLocator)\s*\(/g);
  const spec = /(?<![\w$.])(test|it|setup)(\.(only|skip|fixme|fail|describe(\.\w+)*))?\s*\(\s*['"`]/.test(bare);
  // Safe to improve
  const shapes = new Map();
  for (const f of fns) {
    const body = text.slice(f.body[0] + 1, f.body[1] - 1).trim(); if (!/^return\b[^;]*;?$/.test(mask(body).bare) || !/getBy|locator|this\.\w+\(/.test(body)) continue;
    const shape = body.replace(/\s+/g, ' ').replace(/(['"`])(?:\\.|(?!\1).)*\1|\b[A-Z][A-Z0-9_]+(?:\.\w+|\[[^\]]*\])+/g, '•'); if (!shape.includes('•') || /^return (await )?this(\.\w+)*\.\w+\( ?•,? ?\);?$/.test(shape)) continue; // a plain getter names one element
    shapes.set(shape, [...(shapes.get(shape) ?? []), f.start]);
  }
  for (const list of shapes.values()) if (list.length > 2) list.forEach(at => add('same', at));
  for (const m of all(/\bexpect(?:\.soft)?\s*\(/g)) {
    const end = close(bare, m.index + m[0].length - 1), target = text.slice(m.index + m[0].length, end - 1).split(/,\s*['"`]/)[0].trim(), before = bare.slice(0, m.index).replace(/\bawait\s*$/, '').trimEnd();
    if (target && before.endsWith(';')) { const from = Math.max(before.lastIndexOf('\n', before.length - 1), before.lastIndexOf(';', before.length - 2), before.lastIndexOf('{')); const last = text.slice(from + 1, before.length).replace(/\bawait\b/g, ''); if (/wait/i.test(last) && last.includes(target)) add('twice', m.index); }
    const matcher = bare.slice(end).match(/^\s*(?:\.\s*not\s*)?\.\s*(\w+)\s*\(/), lead = bare.slice(0, m.index).trimEnd();
    if (matcher && waiting.test(matcher[1]) && /[;{}]$/.test(lead)) ask('A check without await', m.index);
  }
  for (const f of fns) {
    const flag = bare.slice(...f.params).match(/(\w+)\s*\??\s*:\s*boolean/)?.[1], body = bare.slice(...f.body);
    if (flag && new RegExp(`if\\s*\\(\\s*!?\\s*${flag}\\b`).test(body) && /\belse\b/.test(body) && (body.match(/\bexpect\b/g) ?? []).length > 1) add('flag', f.start);
    if (/\.\s*(query|execute|find|aggregate)\s*[(<]/.test(body) && /(\bnew\s+\w*(Client|Connection|Pool)\b|\b(connect|getConnection|createConnection)\s*\()/.test(body) && !/\b(end|close|release|destroy|disconnect)\s*\(/.test(body)) ask('A connection is opened and never closed', f.start);
    if (/^(beforeEach|afterEach)$/.test(f.name)) continue;
  }
  const hooks = all(/(?<![\w$])(?:test|it)\s*\.\s*(beforeEach|afterEach)\s*\(/g).map(m => ({ kind: m[1], line: line(m.index), text: text.slice(m.index, close(bare, m.index + m[0].length - 1)).replace(/\/\/.*$/gm, '').replace(/\s+/g, ' ') }));
  for (const m of finders) {
    const arg = text.slice(m.index + m[0].length, close(bare, m.index + m[0].length - 1) - 1).trim(), literal = arg.match(/^(['"`])([^$]*)\1$/)?.[2];
    if (m[1] === 'locator' && literal && /^(xpath=)?(\.\.|\/\/|\(\/\/)/.test(literal)) add('parent', m.index);
    if (m[1] === 'getByTestId' && literal && idValues.size) add(idValues.has(literal) ? 'copy' : 'raw', m.index);
  }
  for (const m of all(/(?<![\w$.])[A-Z][A-Z0-9_]{2,}\[\d+\]/g)) add('index', m.index);
  for (const m of all(/\btimeout\s*:\s*\d[\d_]*|\bwait\w*\([^;\n]*,\s*\d[\d_]{3,}\s*\)/gi)) add('timeout', m.index);
  // For the user to decide: these can change what a test finds
  for (const [from, to] of comments) for (const m of text.slice(from, to).matchAll(/\bexpect(\.\w+)*\s*\(/g)) ask('A check is commented out', from + m.index);
  for (const m of all(/\bwaitForTimeout\s*\(/g)) ask('A fixed pause', m.index);
  for (const m of all(/(?<![\w$.])(?:test|it)(?:\.describe)?\.only\s*\(/g)) ask('test.only: other tests do not run', m.index);
  for (const m of all(/\bif\s*\(\s*!?\s*\(?\s*await\b[^;{]*\bis(Visible|Hidden|Enabled|Disabled|Checked)\s*\(/g)) { const open = bare.indexOf('{', close(bare, bare.indexOf('(', m.index))), end = close(bare, open); if (/\bexpect\b/.test(bare.slice(open, end)) && !/^\s*else\b/.test(bare.slice(end))) ask('A check that is skipped without a message when the element is missing', m.index); }
  for (const m of all(/\bcatch\s*(\([^)]*\))?\s*\{/g)) { const end = close(bare, m.index + m[0].length - 1), body = bare.slice(m.index + m[0].length, end), head = bare.slice(0, m.index).trimEnd(); if (/\b(throw|expect|reject)\b/.test(body) || !head.endsWith('}')) continue; let depth = 0, i = head.length - 1; for (; i >= 0; i--) { if (head[i] === '}') depth++; else if (head[i] === '{' && --depth === 0) break; } if (/\bexpect\s*[.(]/.test(head.slice(i))) ask('A failed check is caught and hidden', m.index); }
  for (const m of all(/\bscreenshot\s*\(/g)) { const before = bare.slice(0, m.index), from = before.lastIndexOf(';', before.lastIndexOf(';') - 1), last = bare.slice(Math.max(from, 0) + 1, before.lastIndexOf(';')).replace(/\bawait\b/g, ''); if (/\b(click|press|check|submit|clickOn\w*|clickNext|proceed)\w*\s*\(/i.test(last) && !/\bexpect\b|wait/i.test(last)) ask('A screenshot right after a click: it can show the page before it has changed', m.index); }
  const titles = all(/(?<![\w$.])(?:test|it)(?:\.(?:only|skip|fixme))?\s*\(\s*`/g).filter(m => text.slice(m.index + m[0].length, text.indexOf('`', m.index + m[0].length)).includes('\n')).length;
  const env = all(/\bprocess\.env\.([A-Za-z_]\w*)/g).map(m => m[1]);
  const imports = [...text.matchAll(/(?:\bfrom\s*|\bimport\s*|\brequire\(\s*)(['"])([^'"\n]+)\1/g)].map(m => m[2]);
  const constants = (bare.match(/^\s*export\s+(const|enum)\s+\w+/gm) ?? []).length;
  for (const list of Object.values(found)) list.sort((x, y) => x - y);
  return { file: rel(file), lines: lines.length, finders: finders.length, spec, found, decide, hooks, titles, env, imports, constants, classes: all(/\bclass\s+(\w+)/g).map(m => m[1]), config: /\bdefineConfig\s*\(|\bPlaywrightTestConfig\b/.test(bare) };
}
const names = {
  inside: n => `${n} locators inside the spec, without a page object`,
  same: n => `${n} getters written the same way`, twice: n => `${plural(n, 'place')} waiting twice for one element`, flag: n => `${plural(n, 'check method')} with a true/false switch`, parent: n => `${plural(n, 'step')} to the parent element or XPath`,
  copy: n => `${plural(n, 'test ID')} typed again although a constant exists`, raw: n => `${plural(n, 'test ID')} typed in the code`, index: n => `${plural(n, 'text')} read by position, such as LIST[0]`, timeout: n => `${plural(n, 'time limit')} typed in the code`,
};
const summary = screen => [...(screen.lines > 300 ? [`${screen.lines} lines`] : []), ...Object.entries(screen.found).filter(([k, l]) => l.length > (k === 'timeout' || k === 'raw' ? 2 : 0)).map(([k, l]) => names[k](l.length))];

function scan() {
  const config = findConfig(), files = code().filter(f => f !== config), idValues = new Set();
  for (const f of files) { const t = read(f); for (const m of t.matchAll(/\b(?:const|enum)\s+\w*(?:TEST_?ID|TestId)\w*\s*(?::[^=]+)?=?\s*(?:Object\.freeze\()?\{/gi)) { const open = m.index + m[0].length - 1; for (const v of t.slice(open, close(mask(t).bare, open)).matchAll(/[:=]\s*(['"`])([^'"`$]+)\1/g)) idValues.add(v[2]); } }
  const all = files.map(f => inspect(f, idValues)), old = new Map(state.screens.map(s => [s.file, s])), used = new Set();
  const parts = state.parts ?? {}, screens = all.filter(f => !f.config && f.finders > (f.spec ? 2 : 1) && !parts[f.file]); // parts: components split off from a screen
  for (const f of screens) if (f.spec) f.found.inside = Array(f.finders).fill(1);
  state.settings.config = rel(config);
  state.screens = screens.map(f => {
    const base = path.basename(f.file).replace(/\.[^.]+$/, ''), before = old.get(f.file); let id = before?.id ?? base;
    if (used.has(id)) id = `${path.basename(path.dirname(f.file))}-${base}`; used.add(id);
    return { status: 'todo', specs: [], tests: 0, ...before, id, file: f.file, lines: f.lines, found: f.found };
  });
  state.screens.push(...[...old.values()].filter(s => s.status === 'done' && !screens.some(f => f.file === s.file)));
  const hooks = new Map(); for (const f of all) for (const h of f.hooks) { const k = `${h.kind} ${h.text}`; hooks.set(k, [...(hooks.get(k) ?? []), f.file]); }
  const known = new Set(scripts.flatMap(s => s.env.map(([n]) => n))), unset = [...new Set(all.flatMap(f => f.env))].filter(n => !known.has(n) && !/^(CI|HOME|PATH|USER|USERNAME|NODE_ENV|TZ|DEBUG|PW_\w+|PLAYWRIGHT_\w+)$/.test(n));
  const screenFiles = new Set(screens.map(s => s.file.replace(/\.[^.]+$/, ''))), dataFromPages = all.filter(f => /(^|\/)_?(data|test-?data|fixtures?)\//i.test(f.file) && f.imports.some(i => i.startsWith('.') && screenFiles.has(slash(path.join(path.dirname(f.file), i)).replace(/\.[cm]?[jt]s$/, ''))));
  const specs = all.filter(f => f.spec), titles = specs.filter(f => f.titles).length;
  state.project = [
    ...[...hooks].filter(([, l]) => l.length > 2).map(([k, l]) => `The same ${k.split(' ')[0]} block in ${l.length} spec files, for example ${l[0]}`),
    ...(dataFromPages.length ? [`${plural(dataFromPages.length, 'data file')} import from a page object, for example ${dataFromPages[0].file}`] : []),
    ...(titles ? [`${plural(titles, 'spec file')} with a test title of several lines`] : []),
    ...all.filter(f => !f.spec && !f.finders && f.constants > 3 && f.lines > 300).map(f => `${f.file}: ${f.lines} lines with ${f.constants} different constants`),
  ];
  state.decisions = [...all.flatMap(f => f.decide.map(d => ({ file: f.file, ...d }))), ...(unset.length ? [{ file: 'package.json', key: `Read by the code but set by no script: ${unset.join(', ')} (it can still come from a .env file or the pipeline)` }] : [])];
  state.specFiles = specs.map(f => f.file);
  return { config, all, specs };
}

// ---- Dry run ----
const temp = config => ({ helper: path.join(path.dirname(config), 'huong-dryrun.cjs'), config: path.join(path.dirname(config), `huong-dryrun.config${path.extname(config)}`) });
function clean() { const t = temp(findConfig()); for (const f of Object.values(t)) fs.rmSync(f, { force: true }); }
const parseEnv = text => Object.fromEntries([...(text ?? '').matchAll(/([A-Za-z_]\w*)=("[^"]*"|'[^']*'|\S*)/g)].map(m => [m[1], m[2].replace(/^["']|["']$/g, '')]));
function findUp(...parts) { for (const start of [path.dirname(findConfig()), project]) for (let d = start; ; d = path.dirname(d)) { const f = path.join(d, ...parts); if (fs.existsSync(f)) return f; if (path.dirname(d) === d) break; } }
const start = (cmd, a, env) => new Promise(done => { let text = ''; const child = spawn(cmd, a, { cwd: project, env, stdio: ['ignore', 'pipe', 'pipe'] }); const timer = setTimeout(() => child.kill(), 580000); for (const s of [child.stdout, child.stderr]) s.on('data', d => { text = (text + d).slice(-20000); }); child.on('error', e => { clearTimeout(timer); done({ code: 1, text: String(e) }); }); child.on('close', code => { clearTimeout(timer); done({ code, text: text.replace(/\u001b\[[0-9;]*m/g, '') }); }); });

async function dryRun(answers, clock, workers) {
  const config = findConfig(), cli = findUp('node_modules', '@playwright', 'test', 'cli.js'); if (!cli) stop('Playwright is not installed here. Install the packages of the project first.');
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'huong-dryrun-'));
  const env = { ...process.env, ...parseEnv(state.settings.env), HUONG_DRYRUN_OUT: out, HUONG_DRYRUN_ROOT: project, HUONG_DRYRUN_ANSWERS: answers, HUONG_DRYRUN_CLOCK: String(clock), HUONG_DRYRUN_WORKERS: String(workers) };
  try {
    const run = await start(process.execPath, [cli, 'test', '-c', temp(config).config, ...(state.settings.projects ?? []).map(p => `--project=${p}`)], env);
    const file = path.join(out, 'tests.json');
    if (!fs.existsSync(file)) return { failed: run.text.trim().split('\n').filter(l => !/^\s+at /.test(l)).slice(0, 8).join('\n') || 'The dry run gave no answer.' };
    const { tests, errors } = JSON.parse(read(file)), buckets = {};
    for (const name of fs.readdirSync(out)) {
      if (name.startsWith('bucket-')) { const b = JSON.parse(read(path.join(out, name))); if (!buckets[b.bucket] || buckets[b.bucket].events.length < b.events.length) buckets[b.bucket] = b; }
      if (name.startsWith('test-')) { const r = JSON.parse(read(path.join(out, name))), test = tests.find(x => x.id === r.id); if (test) Object.assign(test, { events: r.events, files: r.files, blocked: r.blocked }); }
    }
    return { tests, errors, buckets };
  } finally { fs.rmSync(out, { recursive: true, force: true }); }
}
async function withTempFiles(work) {
  const config = findConfig(), t = temp(config), own = `./${path.basename(config)}`;
  try {
    fs.copyFileSync(path.join(here, 'dry-run.cjs'), t.helper);
    fs.writeFileSync(t.config, /\.c[jt]s$/.test(config) ? `module.exports = require('./huong-dryrun.cjs').config(require('${own}'));\n` : `import dry from './huong-dryrun.cjs';\nimport user from '${own}';\nexport default dry.config(user);\n`);
    return await work();
  } finally { clean(); }
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => { try { clean(); } catch {} process.exit(1); });
const keyOf = t => `${t.project}|${t.file}|${[...t.describes, t.title].join(' > ')}`;
async function record(clock, twice) {
  const runs = await withTempFiles(() => Promise.all([['yes', 3], ['no', 3], ...(twice ? [['yes', 2]] : [])].map(([answers, workers]) => dryRun(answers, clock, workers))));
  const bad = runs.find(r => r.failed); if (bad) return bad;
  const [first, second, again] = runs;
  if (again) { // what changes from one run to the next, such as a random name, is not compared later
    const other = new Map(again.tests.map(t => [keyOf(t), t]));
    for (const t of first.tests) { const o = other.get(keyOf(t)); if (!t.events || !o?.events) continue; if (t.events.length !== o.events.length) { t.unstable = true; continue; } t.events.forEach((e, i) => { const n = o.events[i]; if (e.m !== n.m) t.unstable = true; const x = (e.t !== n.t ? 1 : 0) + (e.a !== n.a ? 2 : 0); if (x) e.x = x; }); }
  }
  const no = new Map(second.tests.map(t => [keyOf(t), t]));
  return { clock, date: new Date().toISOString(), commit: git('rev-parse', '--short', 'HEAD')?.trim(), errors: [...new Set([...first.errors, ...second.errors])], tests: first.tests.map(({ id, events = [], files = [], blocked, status, error, ...t }) => { const n = no.get(keyOf(t)) ?? {}; return { ...t, runs: { yes: { events, files, blocked, status, error }, no: { events: n.events ?? [], files: n.files ?? [], blocked: n.blocked, status: n.status, error: n.error } } }; }), buckets: { yes: first.buckets, no: second.buckets } };
}
const count = (record, kind) => record.tests.reduce((n, t) => n + t.runs.yes.events.filter(e => e.k === kind).length, 0);
async function types() {
  const tsc = findUp('node_modules', 'typescript', 'bin', 'tsc'), tsconfig = findUp('tsconfig.json');
  if (!tsc || !tsconfig) return undefined;
  const { text } = await start(process.execPath, [tsc, '--noEmit', '--pretty', 'false', '-p', tsconfig], process.env);
  return [...text.matchAll(/^(?!.*huong-dryrun)(.+?)\(\d+,\d+\): error (TS\d+: .*)$/gm)].map(m => `${slash(m[1])}: ${m[2]}`).concat([...text.matchAll(/^error (TS\d+: .*)$/gm)].map(m => m[1]));
}

// Which specs use a screen, and which screen a spec is mostly about
function connect(base) {
  for (const s of state.screens) {
    const using = base.tests.filter(t => ['yes', 'no'].some(r => t.runs[r].files.includes(s.file)));
    s.tests = using.length; s.usedBy = [...new Set(using.map(t => t.file))].length; s.specs = [];
  }
  const byFile = new Map(); for (const t of base.tests) byFile.set(t.file, [...(byFile.get(t.file) ?? []), t]);
  for (const [file, tests] of byFile) {
    const score = new Map();
    for (const t of tests) for (const e of t.runs.yes.events) for (const i of e.f) { const s = state.screens.find(x => x.file === t.runs.yes.files[i]); if (s) score.set(s, (score.get(s) ?? 0) + (e.k === 'check' ? 10 : 1)); }
    const best = [...score].sort((a, b) => b[1] - a[1])[0]?.[0]; if (best) best.specs.push(file);
  }
  state.otherSpecs = [...byFile.keys()].filter(f => !state.screens.some(s => s.specs.includes(f)));
}

// ---- Compare two records ----
const isWait = e => e.k === 'wait', main = e => ['step', 'act', 'check', 'api', 'outside'].includes(e.k);
const same = (b, a) => b.k === a.k && b.m === a.m && (b.t === a.t || b.x & 1) && (b.a === a.a || b.x & 2);
function align(b, a, equal) { // pairs of positions that belong together
  const pairs = []; let s = 0, eb = b.length, ea = a.length;
  while (s < eb && s < ea && equal(b[s], a[s])) pairs.push([s, s++]);
  const tail = []; while (eb > s && ea > s && equal(b[eb - 1], a[ea - 1])) tail.unshift([--eb, --ea]);
  const n = eb - s, m = ea - s;
  if (n && m) {
    const w = m + 1, t = new Uint16Array((n + 1) * w);
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i * w + j] = equal(b[s + i], a[s + j]) ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1]);
    for (let i = 0, j = 0; i < n && j < m;) { if (equal(b[s + i], a[s + j]) && t[i * w + j] === t[(i + 1) * w + j + 1] + 1) pairs.push([s + i++, s + j++]); else if (t[(i + 1) * w + j] >= t[i * w + j + 1]) i++; else j++; }
  }
  return [...pairs, ...tail];
}
const label = { step: 'STEP', act: 'ACTION', check: 'CHECK', api: 'API CALL', outside: 'OUTSIDE CALL' };
const brief = e => (e.k === 'step' ? `"${e.t}"` : `${e.m}${e.a ? `(${cut(e.a, 90)})` : ''}${e.t ? ` on ${cut(e.t, 200)}` : ''}`);
const seconds = T => (T === 0 ? 'no limit' : `${T / 1000} s`), longer = (a, b) => (a || Infinity) >= (b || Infinity);
function compareEvents(before, after, bad, note) {
  const b = before.filter(main), a = after.filter(main), equal = (x, y) => same(x, y) && x.d === y.d, pairs = align(b, a, equal), to = new Map(pairs), from = new Map(pairs.map(([i, j]) => [j, i]));
  for (const [i, j] of pairs) { if (b[i].x) a[j].x = b[i].x; if (!b[i].late !== !a[j].late) bad(`AWAIT ${a[j].late ? 'MISSING' : 'ADDED'}: ${brief(a[j])}`); if (b[i].T !== undefined && a[j].T !== undefined && !longer(a[j].T, b[i].T)) bad(`SHORTER WAIT: ${brief(a[j])}: ${seconds(b[i].T)} -> ${seconds(a[j].T)}`); }
  const gone = b.map((e, i) => ({ e, i })).filter(x => !to.has(x.i)), extra = a.map((e, j) => ({ e, j })).filter(x => !from.has(x.j));
  const gapB = i => { while (i >= 0 && !to.has(i)) i--; return i < 0 ? -1 : to.get(i); }, gapA = j => { while (j >= 0 && !from.has(j)) j--; return j; };
  const take = (x, fits) => { const k = extra.findIndex(y => fits(x.e, y.e, gapB(x.i) === gapA(y.j))); return k < 0 ? undefined : extra.splice(k, 1)[0].e; };
  const left = [];
  for (const x of gone) {
    const { e } = x; let y;
    if ((y = take(x, same))) bad(`${label[e.k]} ${y.d !== e.d ? 'MOVED INTO ANOTHER STEP' : 'IN ANOTHER ORDER'}: ${brief(e)}`);
    else left.push(x);
  }
  for (const x of left) {
    const { e } = x; let y;
    if ((y = take(x, (p, q, near) => near && p.k === 'step' && q.k === 'step'))) bad(`STEP RENAMED: "${e.t}" -> "${y.t}"`);
    else if ((y = take(x, (p, q, near) => near && p.k === q.k && p.m === q.m && p.a === q.a))) bad(`LOCATOR CHANGED: ${e.m}: ${e.t} -> ${y.t}`);
    else if ((y = take(x, (p, q, near) => near && p.k === q.k && p.m === q.m && p.t === q.t))) bad(`VALUE CHANGED: ${e.m} on ${cut(e.t, 200)}: ${cut(e.a, 120)} -> ${cut(y.a, 120)}`);
    else if ((y = take(x, (p, q, near) => near && p.k === q.k && p.t === q.t && p.k !== 'step'))) bad(`${label[e.k]} CHANGED: ${brief(e)} -> ${brief(y)}`);
    else bad(`${label[e.k]} REMOVED: ${brief(e)}`);
  }
  for (const y of extra) bad(`${label[y.e.k]} ADDED: ${brief(y.e)}`);
  // A wait may go when the next use of the same element waits at least as long
  const place = list => { let n = 0; return list.map(e => (main(e) ? n++ : n)); }, atB = place(before), atA = place(after);
  const wb = before.map((e, i) => ({ e, i })).filter(x => isWait(x.e)), wa = after.map((e, i) => ({ e, i })).filter(x => isWait(x.e)), waits = align(wb, wa, (p, q) => same(p.e, q.e)), kept = new Map(waits), known = new Set(waits.map(p => p[1]));
  for (const [i, j] of waits) if (wb[i].e.T !== undefined && !longer(wa[j].e.T, wb[i].e.T)) bad(`SHORTER WAIT: ${brief(wa[j].e)}: ${seconds(wb[i].e.T)} -> ${seconds(wa[j].e.T)}`);
  wb.forEach(({ e, i }, n) => {
    if (kept.has(n)) return;
    if (/^(waitForTimeout|pause)$/.test(e.m)) return bad(`PAUSE REMOVED: ${e.a} ms`);
    const hidden = /hidden|detached/.test(e.m); let fine = false;
    if (e.m.startsWith('waitFor ')) for (let k = atB[i], seen = 0; k < b.length && seen < 6; k++) {
      const next = to.has(k) ? a[to.get(k)] : undefined; if (b[k].k === 'step') continue; seen++;
      if (!next || next.T === undefined || !longer(next.T, e.T)) break;
      if (next.t !== e.t) continue;
      const negative = /not\.|toBeHidden/.test(next.m); fine = hidden ? negative : !negative; break;
    }
    if (fine) note('repeated waits removed'); else bad(`WAIT REMOVED: ${brief(e)}${e.T === undefined ? '' : ` (${seconds(e.T)})`}, and nothing after it waits as long`);
  });
  wa.forEach((x, j) => { if (known.has(j)) return; if (/^(waitForTimeout|pause)$/.test(x.e.m)) bad(`PAUSE ADDED: ${x.e.a} ms`); else note('waits added'); });
  const shots = (list, at) => list.map((e, i) => ({ e, at: at[i] })).filter(x => x.e.k === 'shot'), sb = shots(before, atB), sa = shots(after, atA);
  for (const s of sb) { const k = sa.findIndex(x => same(s.e, x.e)); if (k < 0) { bad(`SCREENSHOT REMOVED: ${s.e.a || s.e.t}`); continue; } const [x] = sa.splice(k, 1); if (s.at > 0 && to.get(s.at - 1) !== x.at - 1) note('screenshots taken at another moment'); }
  sa.forEach(s => bad(`SCREENSHOT ADDED: ${s.e.a || s.e.t}`));
  const n = (list, k) => list.filter(e => e.k === k).length;
  if (n(before, 'cleanup') !== n(after, 'cleanup')) note('closing of pages or connections changed');
  if (n(before, 'look') !== n(after, 'look')) note('questions such as isVisible() asked more or less often');
}
function compare(before, after) {
  const problems = new Map(), notes = new Map(), skipped = new Map();
  const put = (map, line, where) => { const text = line.replace(/\s+/g, ' '); if (!map.has(text)) map.set(text, new Set()); map.get(text).add(where); };
  const loading = after.errors.filter(e => !before.errors.includes(e)); for (const e of loading) put(problems, `LOAD ERROR: ${e.split(/\s*Require stack:/)[0]}`, e.match(/[\w./\\-]+\.[cm]?[jt]sx?\b/)?.[0] ?? 'the project');
  if (loading.length && !after.tests.length) return { problems, notes, skipped };
  const groups = new Map(); for (const [side, r] of [['b', before], ['a', after]]) for (const t of r.tests) { const k = `${t.project}|${t.file}`; if (!groups.has(k)) groups.set(k, { b: [], a: [] }); groups.get(k)[side].push(t); }
  const allowed = new Set(state.settings.allow ?? []);
  const pair = (b, a) => {
    const at = `${a.file}:${a.line}`, bad = text => put(allowed.has('steps') && text.startsWith('STEP RENAMED') ? notes : problems, allowed.has('steps') && text.startsWith('STEP RENAMED') ? 'steps renamed' : text, at), note = text => put(notes, text, at);
    if (keyOf(b) !== keyOf(a)) { if (allowed.has('titles')) note('tests renamed'); else bad(`TEST RENAMED: "${[...b.describes, b.title].join(' > ')}" -> "${[...a.describes, a.title].join(' > ')}"`); }
    if (b.tags.join() !== a.tags.join()) bad(`TAGS CHANGED: ${b.tags.join(' ') || 'none'} -> ${a.tags.join(' ') || 'none'}`);
    for (const run of ['yes', 'no']) {
      const x = b.runs[run], y = a.runs[run];
      if (x.status !== y.status) { bad(`RESULT CHANGED: ${x.status} -> ${y.status}${y.error ? `: ${y.error}` : ''}`); continue; }
      if (b.unstable) { put(skipped, 'does something different on every run', at); a.unstable = true; continue; }
      if (run === 'yes' && x.error) put(skipped, `only compared up to this error: ${cut(x.error, 200)}`, at);
      if (run === 'yes' && x.blocked) put(skipped, 'needs a real connection', at);
      compareEvents(x.events, y.events, bad, note);
    }
  };
  for (const [k, { b, a }] of groups) {
    const order = (p, q) => p.line - q.line || p.column - q.column; b.sort(order); a.sort(order);
    const restB = b.filter(t => { const i = a.findIndex(x => keyOf(x) === keyOf(t) && !x.seen); if (i < 0) return true; a[i].seen = true; pair(t, a[i]); return false; }), restA = a.filter(t => !t.seen);
    restB.forEach((t, i) => (restA[i] ? pair(t, restA[i]) : put(problems, `TEST REMOVED: ${[...t.describes, t.title].join(' > ')}`, k.split('|')[1])));
    restA.slice(restB.length).forEach(t => put(problems, `TEST ADDED: ${[...t.describes, t.title].join(' > ')}`, `${t.file}:${t.line}`));
    a.forEach(t => delete t.seen);
  }
  for (const run of ['yes', 'no']) for (const name of new Set([...Object.keys(before.buckets[run]), ...Object.keys(after.buckets[run])])) compareEvents(before.buckets[run][name]?.events ?? [], after.buckets[run][name]?.events ?? [], text => put(problems, text, name), text => put(notes, text, name));
  return { problems, notes, skipped };
}

// ---- The plan file ----
function writePlan() {
  const icon = { todo: 'To do', doing: 'In progress', done: 'Done', blocked: 'Waits for an answer', skipped: 'Skipped' }, cell = t => String(t ?? '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
  const b = state.baseline, done = state.screens.filter(s => s.status === 'done').length;
  const lines = ['# Refactor plan', '', `${done} of ${state.screens.length} screens done. This file is written by the script; change it with the command, not by hand.`, '',
    b ? `Before the refactor: ${plural(b.tests, 'test')}, ${plural(b.steps, 'step')}, ${plural(b.checks, 'check')} (commit ${b.commit ?? 'unknown'}, ${b.date.slice(0, 10)}).` : 'The behaviour of the tests has not been written down yet.', '',
    '## Screens', '', '| # | Screen | File | Lines | Own specs | Used by tests | What to improve | Status | Note |', '| --- | --- | --- | --- | --- | --- | --- | --- | --- |',
    ...state.screens.map((s, i) => `| ${i + 1} | ${cell(s.id)} | ${cell(s.file)} | ${s.lines} | ${s.specs.length} | ${s.tests} | ${cell(summary(s).join('; ') || 'nothing found')} | ${icon[s.status]} | ${cell(s.note)} |`), '',
    '## Whole project', '', ...(state.project?.length ? state.project.map(p => `- ${p}`) : ['- Nothing found.']), ...(state.otherSpecs?.length ? [`- Specs that use no screen from the table: ${state.otherSpecs.length}, for example ${state.otherSpecs[0]}`] : []), '',
    '## For you to decide', '', 'These can change what a test finds, so the refactor leaves them as they are.', '',
    ...(state.decisions.length ? state.decisions.map((d, i) => `${i + 1}. ${d.key}: ${d.file}${d.line ? `:${d.line}` : ''}${d.text ? ` \`${cut(d.text.replace(/`/g, "'"), 120)}\`` : ''}`) : ['Nothing found.']), ''];
  fs.writeFileSync(path.join(work, 'plan.md'), lines.join('\n'));
}
// Local only: the records hold test data, so Git must not pick them up.
function hideFromGit() {
  if (git('rev-parse', '--git-dir') === undefined || git('check-ignore', '-q', 'qe-automation/refactor/state.json') !== undefined) return;
  const file = path.resolve(project, git('rev-parse', '--git-path', 'info/exclude').trim()); fs.mkdirSync(path.dirname(file), { recursive: true });
  const text = fs.existsSync(file) ? read(file) : ''; fs.writeFileSync(file, `${text}${text && !text.endsWith("\n") ? "\n" : ""}**/qe-automation/refactor/\n`);
}
const find = id => state.screens.find(s => s.id === id) ?? state.screens.find(s => s.id.toLowerCase() === id.toLowerCase()) ?? stop(`No screen "${id}". Screens: ${state.screens.map(s => s.id).join(', ') || 'none, run scan first'}.`);
const where = set => { const l = [...set]; return `${plural(l.length, 'place')}, for example ${l[0]}`; };
const show = (map, max) => [...map].sort((a, b) => b[1].size - a[1].size).slice(0, max).map(([t, s], i) => `${i + 1}. ${t} (${where(s)})`).concat(map.size > max ? [`… and ${map.size - max} more`] : []);
const left = () => { const named = (...status) => state.screens.filter(x => status.includes(x.status)).map(x => x.id).join(', '); return [`LEFT: ${named('todo', 'doing') || 'none'}`, ...(named('blocked') ? [`WAITING FOR AN ANSWER: ${named('blocked')}`] : [])]; };
const waitingFiles = () => (git('status', '--porcelain', '--', '.') ?? '').split('\n').filter(l => l && !/qe-automation\/|huong-dryrun\./.test(l)).map(l => l.slice(3));

if (command === 'scan') {
  hideFromGit(); const { config, specs } = scan(), pw = findUp('node_modules', '@playwright', 'test', 'package.json'); save(); writePlan();
  const base = scripts.filter(s => !s.config || path.resolve(project, s.config) === config), pick = base.find(s => s.env.some(([, v]) => /^(local|dev)$/i.test(v))) ?? base[0], files = waitingFiles();
  const env = pick?.env.filter(([n]) => !secretName.test(n)).map(([n, v]) => `${n}=${v}`).join(' ');
  say(`PROJECT: ${project}`, `CONFIG: ${rel(config)}`, `PLAYWRIGHT: ${pw ? JSON.parse(read(pw)).version : 'not installed'}`, `SPEC FILES: ${specs.length}`,
    `GIT: ${git('rev-parse', '--git-dir') === undefined ? 'not a Git folder' : `branch ${git('branch', '--show-current')?.trim() || 'none'}, ${files.length ? `${plural(files.length, 'file')} not committed` : 'nothing to commit'}`}`,
    `SCREENS: ${state.screens.length}`, ...state.screens.map((s, i) => `${i + 1}. ${s.id} [${s.status}] ${summary(s).join('; ') || 'nothing found'}`), 'WHOLE PROJECT:', ...(state.project.length ? state.project.map(p => `- ${p}`) : ['- nothing found']),
    `FOR THE USER TO DECIDE: ${state.decisions.length}`, ...Object.entries(state.decisions.reduce((n, d) => ({ ...n, [d.key]: [...(n[d.key] ?? []), d] }), {})).map(([k, l]) => `- ${k}: ${l.length}, for example ${l[0].file}${l[0].line ? `:${l[0].line}` : ''}`),
    ...(state.baseline ? [`BASELINE: ${state.baseline.tests} tests from ${state.baseline.date.slice(0, 10)}`] : [`NEXT: baseline${env ? ` --env "${env}"` : ''}${pick?.projects.length ? ` --project ${pick.projects.join(',')}` : ''}${pick ? ` (from the script ${pick.name})` : ''}`]), `PLAN: ${path.join(work, 'plan.md')}`);
} else if (command === 'baseline') {
  if (state.screens.some(s => s.status === 'done') && !('again' in args)) stop('Some screens are done already. A new baseline would hide what they changed. Add --again only if the user wants to start over.');
  if ('env' in args) { const secret = Object.keys(parseEnv(args.env)).filter(n => secretName.test(n)); if (secret.length) stop(`${secret.join(', ')} looks like a secret. Leave it out: the dry run does not sign in anywhere.`); state.settings.env = args.env; }
  if ('project' in args) state.settings.projects = args.project.split(',').map(p => p.trim()).filter(Boolean);
  hideFromGit(); const known = new Set(waitingFiles()); if (!state.screens.length) scan();
  const [base, errorsBefore] = await Promise.all([record(Date.now(), true), types()]); if (base.failed) stop(`The project could not be loaded:\n${base.failed}`);
  if (!base.tests.length) stop(`No test was found.${base.errors.length ? `\n${base.errors.slice(0, 5).join('\n')}` : ''}`);
  base.types = errorsBefore; pack('baseline.json.gz', base); pack('original.json.gz', base);
  state.baseline = { tests: base.tests.length, steps: count(base, 'step'), actions: count(base, 'act'), checks: count(base, 'check'), date: base.date, commit: base.commit }; delete state.checked;
  connect(base); save(); writePlan();
  const errors = new Map(); for (const t of base.tests) { const e = t.runs.yes.error ?? (t.runs.yes.blocked ? 'needs a real connection' : t.unstable ? 'does something different on every run' : ''); if (e) errors.set(e, [...(errors.get(e) ?? []), t.file]); }
  const off = base.tests.filter(t => t.runs.yes.status === 'skipped').length, left = waitingFiles().filter(f => !known.has(f));
  say(`BASELINE: ${plural(base.tests.length, 'test')}, ${plural(state.baseline.steps, 'step')}, ${plural(state.baseline.actions, 'action')}, ${plural(state.baseline.checks, 'check')}`, `TYPE ERRORS BEFORE: ${base.types ? base.types.length : 'not checked (no TypeScript or tsconfig.json)'}`,
    ...base.errors.slice(0, 5).map(e => `LOAD ERROR: ${e}`), ...(off ? [`SKIPPED TESTS, not compared: ${off}`] : []), ...[...errors].slice(0, 6).map(([e, f]) => `ONLY PARTLY COMPARED: ${plural(f.length, 'test')}, for example ${f[0]}: ${cut(e, 220)}`),
    ...(left.length ? [`FILES WRITTEN BY THE PROJECT'S OWN CODE: ${left.slice(0, 8).join(', ')}`] : []),
    'SCREENS, own specs, tests that use them:', ...state.screens.map((s, i) => `${i + 1}. ${s.id}: ${s.specs.length}, ${s.tests}`), ...(state.otherSpecs.length ? [`SPECS WITHOUT A SCREEN: ${state.otherSpecs.slice(0, 5).join(', ')}${state.otherSpecs.length > 5 ? ', …' : ''}`] : []), `PLAN: ${path.join(work, 'plan.md')}`);
} else if (command === 'next') {
  if (!state.screens.length) stop('Run scan first.');
  const s = args.screen ? find(args.screen) : state.screens.find(x => x.status === 'doing') ?? state.screens.find(x => x.status === 'todo');
  if (!s) { say(`ALL DONE: ${state.screens.filter(x => x.status === 'done').length} done, ${state.screens.filter(x => x.status === 'skipped').length} skipped`, ...left()); process.exit(0); }
  const own = new Set([s.file, ...s.specs]), helpers = new Set(), base = unpack('baseline.json.gz'), leave = state.decisions.filter(d => own.has(d.file));
  for (const t of base?.tests ?? []) if (s.specs.includes(t.file)) t.runs.yes.files.forEach(f => { if (!own.has(f) && !state.screens.some(x => x.file === f)) helpers.add(f); });
  say(`SCREEN: ${s.id} [${s.status}]`, `FILE: ${s.file} (${s.lines} lines)`, `OWN SPECS: ${s.specs.length}`, ...s.specs.map(f => `- ${f}`), `ALSO USED IN THESE SPECS: ${[...helpers].join(', ') || 'nothing'}`, `TESTS THAT USE THE SCREEN: ${s.tests} in ${plural(s.usedBy ?? 0, 'file')}`,
    'TO IMPROVE:', ...(Object.keys(s.found).length ? [] : ['- nothing found by the scan']), ...Object.entries(s.found).map(([k, l]) => `- ${names[k](l.length)}${k === 'inside' ? '' : `: ${l.length === 1 ? 'line' : 'lines'} ${l.slice(0, 12).join(', ')}${l.length > 12 ? ', …' : ''}`}`), 'LEAVE AS IT IS, the user decides:', ...(leave.length ? leave.map(d => `- ${d.file}:${d.line} ${d.key}`) : ['- nothing found']),
    `ALLOWED CHANGES: ${state.settings.allow?.join(', ') || 'none besides the refactor rules'}`, `LEFT AFTER THIS: ${state.screens.filter(x => x !== s && ['todo', 'doing'].includes(x.status)).length}`);
} else if (command === 'check') {
  const base = unpack('from-start' in args ? 'original.json.gz' : 'baseline.json.gz'); if (!base) stop('Run baseline first.');
  const screen = args.screen ? find(args.screen) : undefined, code = digest(), [after, errorsNow] = await Promise.all([record(base.clock, false), types()]);
  if (after.failed) { say('CHECK: FAILED', after.failed); process.exit(1); }
  after.types = errorsNow;
  const { problems, notes, skipped } = compare(base, after), left = [...(base.types ?? [])], fresh = (after.types ?? []).filter(e => { const i = left.indexOf(e); if (i < 0) return true; left.splice(i, 1); return false; });
  const ok = !problems.size && !fresh.length, change = (name, k) => `${name} ${k ? count(base, k) : base.tests.length} -> ${k ? count(after, k) : after.tests.length}`;
  if (!('from-start' in args)) { pack('checked.json.gz', after); state.checked = { screen: screen?.id, code, ok, types: fresh.length, problems: [...problems.keys()].slice(0, 50) }; save(); }
  say(`CHECK: ${ok ? 'OK' : 'DIFFERENT'}`, [change('TESTS'), change('STEPS', 'step'), change('ACTIONS', 'act'), change('CHECKS', 'check')].join(', '), `NEW TYPE ERRORS: ${after.types ? fresh.length : 'not checked'}`, ...fresh.slice(0, 10).map(e => `- ${cut(e, 240)}`),
    ...(problems.size ? [`DIFFERENCES: ${problems.size}`, ...show(problems, 20)] : []), ...(notes.size ? ['ALLOWED BY THE RULES:', ...[...notes].map(([t, s]) => `- ${t} (${where(s)})`)] : []), ...(skipped.size ? ['NOT FULLY COMPARED:', ...[...skipped].slice(0, 5).map(([t, s]) => `- ${t} (${where(s)})`)] : []));
  if (!ok) process.exitCode = 1;
} else if (command === 'done') {
  const s = find(args.screen || ''), c = state.checked; if (!c) stop('Run check first.');
  if (c.code !== digest()) stop('The code changed after the last check. Run check again.');
  if (c.types) stop('There are new type errors. Fix them first.');
  if (!c.ok && !args.accept) stop(`The last check found ${plural(c.problems.length, 'difference')}. Fix them, or add --accept "<reason>" after the user agreed to each of them.`);
  if (!c.ok) (state.accepted ??= []).push({ screen: s.id, reason: args.accept, differences: c.problems });
  fs.copyFileSync(path.join(work, 'checked.json.gz'), path.join(work, 'baseline.json.gz'));
  const before = s.lines, known = new Set(state.screens.map(x => x.file)); s.status = 'done'; scan(); delete state.checked;
  for (const x of state.screens) if (!known.has(x.file)) (state.parts ??= {})[x.file] = s.id;
  state.screens = state.screens.filter(x => known.has(x.file)); const next = state.screens.find(x => x.file === s.file);
  Object.assign(next, { status: 'done', note: args.note || [args.accept, before !== next.lines ? `${before} -> ${next.lines} lines` : ''].filter(Boolean).join('; ') });
  connect(unpack('baseline.json.gz')); save(); writePlan();
  say(`DONE: ${next.id}`, ...left());
} else if (command === 'set') {
  if ('allow' in args) { const wanted = args.allow.split(',').map(x => x.trim()).filter(Boolean), wrong = wanted.filter(x => !['titles', 'steps'].includes(x)); if (wrong.length) stop('--allow takes titles, steps or both.'); state.settings.allow = wanted; }
  if (args.screen) { const s = find(args.screen); if (args.status) { if (!['todo', 'doing', 'blocked', 'skipped'].includes(args.status)) stop('--status takes todo, doing, blocked or skipped. Use the command done after a check.'); s.status = args.status; } if ('note' in args) s.note = args.note; }
  save(); writePlan(); say('SAVED', `ALLOWED CHANGES: ${state.settings.allow?.join(', ') || 'none'}`, ...(args.screen ? [`${find(args.screen).id}: ${find(args.screen).status}`, ...left()] : []));
} else if (command === 'clean') { clean(); say('CLEAN: temporary files removed'); }
