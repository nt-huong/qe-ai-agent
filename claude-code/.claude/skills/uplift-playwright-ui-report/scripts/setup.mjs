#!/usr/bin/env node
// Adds the UI test report to a Playwright project. Needs Node.js 18.17 or later and no extra packages.
//   node setup.mjs scan   --root <project> [--config <file>]    read only: what the project uses
//   node setup.mjs apply  --root <project> [--config <file>]    copy qe-report/ and point the imports to it
//   node setup.mjs check  --root <project> [--config <file>] [--tests <number>]   load all tests, run nothing
//   node setup.mjs remove --root <project> [--config <file>]    undo apply
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const assets = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'qe-report');
const [command, ...rest] = process.argv.slice(2);
const args = {};
for (let i = 0; i < rest.length; i++) if (rest[i].startsWith('--')) args[rest[i].slice(2)] = rest[i + 1]?.startsWith('--') ? '' : rest[++i] ?? '';
const say = (...lines) => console.log(lines.join('\n'));
const stop = message => { console.log(`ERROR: ${message}`); process.exit(1); };
const read = file => fs.readFileSync(file, 'utf8');
const slash = p => p.split(path.sep).join('/');

const skipFolder = /^(node_modules|\.git|\.cursor|\.claude|dist|build|out|coverage|test-results|playwright-report|playwright-ui-report|allure-results|allure-report|blob-report|qe-report|\.next|\.cache)$/;
function walk(dir, found = [], depth = 0, skip = () => false) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) { const next = path.join(dir, e.name); if (!skipFolder.test(e.name) && depth < 12 && !skip(next)) walk(next, found, depth + 1, skip); }
    else if (e.isFile()) found.push(path.join(dir, e.name));
  }
  return found;
}

const root = path.resolve(args.root || '.');
if (!fs.existsSync(root)) stop(`The folder ${root} does not exist.`);
function findConfig() {
  if (args.config) { const file = path.resolve(root, args.config); return fs.existsSync(file) ? file : stop(`The config file ${args.config} does not exist in ${root}.`); }
  const all = walk(root).filter(f => /^playwright(-ct)?([.-][\w.-]+)?\.config\.[cm]?[jt]s$|^playwright\.[\w.-]*config[\w.-]*\.[cm]?[jt]s$/.test(path.basename(f)));
  const main = all.filter(f => /^playwright\.config\./.test(path.basename(f)));
  const pick = main.length ? main : all;
  if (!pick.length) stop('No playwright.config file was found. Mention the folder of your Playwright project.');
  if (pick.length > 1) { say('ERROR: SEVERAL CONFIGS', ...pick.map(f => `- ${slash(path.relative(root, f))}`), 'Run again with --config <file>.'); process.exit(1); }
  return pick[0];
}
const config = findConfig(), home = path.dirname(config), target = path.join(home, 'qe-report');
const rel = file => slash(path.relative(project, file)) || '.';
// The project folder is the nearest one with a package.json, so page objects next to the config are found too.
let project = home;
while (!fs.existsSync(path.join(project, 'package.json')) && path.dirname(project) !== project && project !== root) project = path.dirname(project);
const packageFile = path.join(project, 'package.json');
const pkg = fs.existsSync(packageFile) ? JSON.parse(read(packageFile).replace(/^\uFEFF/, '')) : {};
// Specs and page objects can be outside the config's folder. Folders with a Playwright config of their own are other projects.
const otherProject = dir => !`${home}${path.sep}`.startsWith(`${dir}${path.sep}`) && !dir.startsWith(`${home}${path.sep}`) && fs.readdirSync(dir).some(f => /^playwright\.config\.[cm]?[jt]s$/.test(f));
const code = () => walk(project, [], 0, otherProject).filter(f => /\.[cm]?[jt]sx?$/.test(f) && !/\.d\.[cm]?ts$/.test(f) && f !== config && !/^playwright.*config/.test(path.basename(f)));
const installed = () => { const file = path.join(target, 'types.ts'); return fs.existsSync(file) ? read(file).match(/VERSION = '([^']+)'/)?.[1] ?? 'unknown' : ''; };

// ---- Imports ----
const statement = /(\b(?:import|export)\s+(type\s+)?([^'";]*?)\s*from\s*|\b(?:const|let|var)\s+(\{[^}]*\}|\w+)\s*=\s*require\(\s*)(['"])([^'"]+)\5/g;
function values(match) {
  const [, , type, imported, required] = match, names = imported ?? required ?? '';
  if (type) return [];
  const list = names.match(/\{([^}]*)\}/)?.[1].split(',').map(n => n.trim()).filter(n => n && !n.startsWith('type ')).map(n => n.split(/\s+as\s+|\s*:\s*/)[0]) ?? [];
  const before = names.replace(/\{[^}]*\}/, '').replace(/,/g, '').trim();
  if (before) list.push(before.startsWith('*') || required ? '*' : 'default');
  return list;
}
const useful = names => names.some(n => ['test', 'expect', 'mergeTests', 'mergeExpects', 'default', '*'].includes(n));
// Follows the project's own style: './file' or './file.js'.
function ending() {
  for (const file of code()) { const text = read(file); const m = text.match(/from\s*['"]\.\.?\/[^'"]*?(\.[cm]?[jt]s)?['"]/); if (m) return m[1] ? (/\.[cm]?ts$/.test(m[1]) ? '.ts' : '.js') : ''; }
  return '';
}
function swap(file, toReport, ext) {
  const text = read(file), own = slash(path.relative(path.dirname(file), path.join(target, 'fixtures')));
  const link = (own.startsWith('.') ? own : `./${own}`) + ext;
  let changed = 0;
  const next = text.replace(statement, (...m) => {
    const [all, head, , , , quote, from] = m;
    const wanted = toReport ? from === '@playwright/test' && useful(values(m)) : /(^|\/)qe-report\/fixtures(\.[jt]s)?$/.test(from);
    if (!wanted) return all;
    changed++; return `${head}${quote}${toReport ? link : '@playwright/test'}${quote}`;
  });
  return { changed, next };
}

// Log calls that say what a test verifies, such as log.details('Verify ...'), and where their logger is imported from.
const verifyCall = /(?<![\w.])((?:this\.)?[A-Za-z_$][\w$]*(?:\.[\w$]+)*)\(\s*['"`]\W*verif/gi, notLog = /^(test|it|describe|expect|step)\b|\.(step|describe|only|skip|fixme)$/;
function verifyLogs(files) {
  const calls = new Map(), from = new Map(), add = (map, key) => map.set(key, (map.get(key) ?? 0) + 1);
  for (const file of files) {
    const text = read(file), roots = new Set();
    for (const [, name] of text.matchAll(verifyCall)) if (!notLog.test(name)) { add(calls, name); roots.add(name.replace(/^this\./, '').split('.')[0]); }
    for (const m of text.matchAll(statement)) if ((m[3] ?? m[4] ?? '').split(/[^\w$]+/).some(n => roots.has(n))) add(from, m[6].startsWith('.') ? rel(path.resolve(path.dirname(file), m[6])) : m[6]);
  }
  const text = map => [...map].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => `${k} (${n})`).join(', ');
  return calls.size ? `${text(calls)}; imported from: ${text(from) || 'not found'}` : 'none';
}
const watched = files => [...files, config].filter(f => /\b(watchLog|inReport)\s*\(/.test(read(f))).map(rel);

// ---- Playwright's own view of the project: loads the files, opens no browser and runs no test ----
function list() {
  let cli;
  for (let d = home; ; d = path.dirname(d)) { const file = path.join(d, 'node_modules', '@playwright', 'test', 'cli.js'); if (fs.existsSync(file)) { cli = file; break; } if (path.dirname(d) === d) break; }
  if (!cli) return { error: 'Playwright is not installed here. Run npm install in the project first.' };
  const version = JSON.parse(read(path.join(path.dirname(cli), 'package.json'))).version;
  const run = spawnSync(process.execPath, [cli, 'test', '--list', '--reporter=json', '-c', config], { cwd: project, encoding: 'utf8', maxBuffer: 1 << 29, timeout: 170000, env: { ...process.env, PLAYWRIGHT_JSON_OUTPUT_NAME: '', PLAYWRIGHT_JSON_OUTPUT_FILE: '' } });
  const from = run.stdout.indexOf('{\n'), result = { version };
  try {
    const json = JSON.parse(run.stdout.slice(from, run.stdout.lastIndexOf('}') + 1));
    let tests = 0; const count = s => { for (const spec of s.specs ?? []) tests += spec.tests.length; (s.suites ?? []).forEach(count); };
    json.suites.forEach(count);
    Object.assign(result, { tests, projects: json.config.projects.map(p => p.name).filter(Boolean), errors: (json.errors ?? []).map(e => (e.message ?? '').replace(/\u001b\[[0-9;]*m/g, '').split('\n').slice(0, 3).join(' ')) });
  } catch { result.error = (run.stderr || run.stdout || String(run.error ?? 'no answer')).replace(/\u001b\[[0-9;]*m/g, '').trim().split('\n').slice(0, 6).join('\n'); }
  return result;
}

if (command === 'scan') {
  const files = code(), sources = new Map(); let steps = 0, stepFiles = 0, shots = 0, logs = 0, direct = [], other = new Map();
  for (const file of files) {
    const text = read(file); let own = false;
    for (const m of text.matchAll(statement)) { const v = values(m); if (!useful(v) || !(v.includes('test') || v.includes('expect') || m[6] === '@playwright/test')) continue; sources.set(m[6], (sources.get(m[6]) ?? 0) + 1); if (m[6] === '@playwright/test') own = true; else if (!m[6].startsWith('.')) other.set(m[6], rel(file)); }
    if (own) direct.push(rel(file));
    const n = (text.match(/\btest\.step\s*\(/g) ?? []).length; steps += n; if (n) stepFiles++;
    shots += (text.match(/\.(attach|attachment)\s*\(|\.screenshot\s*\(/g) ?? []).length; logs += (text.match(/\bconsole\.(log|info|warn)\s*\(/g) ?? []).length;
  }
  const text = read(config), l = list(), typescript = files.filter(f => /\.[cm]?tsx?$/.test(f)).length, scripts = Object.entries(pkg.scripts ?? {}).filter(([, s]) => /playwright/.test(s));
  let git = 'not a Git folder'; try { const out = execFileSync('git', ['-C', project, 'status', '--porcelain', '--', '.'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).split('\n').filter(Boolean); git = out.length ? `${out.length} files with changes that are not committed` : 'no uncommitted changes'; } catch {}
  say(`CONFIG: ${config}`, `REPORT: ${installed() ? `already added, version ${installed()}; this skill has ${read(path.join(assets, 'types.ts')).match(/VERSION = '([^']+)'/)[1]}` : 'not added yet'}`,
    `LANGUAGE: ${typescript ? 'TypeScript' : 'JavaScript'}${pkg.type === 'module' ? ', ES modules' : ''}`, `PLAYWRIGHT: ${l.version ?? 'not installed'}`,
    `TESTS: ${l.tests ?? 'unknown'}${l.projects?.length ? `, projects: ${l.projects.join(', ')}` : ''}`, ...(l.error ? [`LOAD ERROR: ${l.error}`] : []), ...(l.errors ?? []).slice(0, 3).map(e => `LOAD ERROR: ${e}`),
    `IMPORTS test/expect FROM: ${[...sources].map(([k, v]) => `${k} (${v})`).join(', ') || 'none found'}`, `FILES TO CHANGE: ${direct.length}${direct.length ? ` - ${direct.slice(0, 15).join(', ')}${direct.length > 15 ? ', …' : ''}` : ''}`,
    ...(other.size ? [`OTHER PACKAGES: ${[...other].map(([k, f]) => `${k} in ${f}`).join(', ')}`] : []),
    `STEPS: ${steps} test.step calls in ${stepFiles} files`, `SCREENSHOTS IN CODE: ${shots}`, `LOG LINES IN CODE: ${logs}`, `VERIFY LOG CALLS: ${verifyLogs(files)}`, `WATCHED IN: ${watched(files).join(', ') || 'none'}`,
    `ENVIRONMENT VARIABLES IN CONFIG: ${[...new Set([...text.matchAll(/process\.env(?:\.(\w+)|\[['"](\w+)['"]\])/g)].map(m => m[1] ?? m[2]))].join(', ') || 'none'}`,
    `ENV FILES (names only): ${[...new Set([project, home])].flatMap(d => fs.readdirSync(d).filter(f => /^\.env/.test(f)).map(f => rel(path.join(d, f)))).join(', ') || 'none'}`,
    `SCRIPTS: ${scripts.map(([k, s]) => `${k}: ${s}`).join(' | ') || 'none'}`, ...(scripts.some(([, s]) => /--reporter/.test(s)) ? ['WARNING: a script uses --reporter, which switches off every reporter in the config.'] : []), `GIT: ${git}`);
} else if (command === 'apply') {
  const before = installed(), keep = fs.existsSync(path.join(target, 'settings.ts'));
  if (fs.existsSync(target) && !before) stop(`${rel(target)}/ already exists and is not this report. Rename that folder first.`);
  fs.mkdirSync(path.join(target, 'font'), { recursive: true });
  for (const f of fs.readdirSync(assets, { recursive: true })) { const from = path.join(assets, f); if (fs.statSync(from).isFile() && !(keep && f === 'settings.ts')) fs.copyFileSync(from, path.join(target, f)); }
  say(before ? `UPDATED: ${target} from ${before} to ${installed()}. settings.ts was kept.` : `ADDED: ${target}`);
  const ext = ending(), done = [];
  for (const file of code()) { const { changed, next } = swap(file, true, ext); if (changed) { fs.writeFileSync(file, next); done.push(rel(file)); } }
  say(`IMPORTS CHANGED: ${done.length}`, ...done.map(f => `- ${f}`));
  const ignore = [path.join(home, '.gitignore'), path.join(project, '.gitignore')].find(f => fs.existsSync(f));
  if (ignore && !/^\/?playwright-ui-report\/?$/m.test(read(ignore))) { const text = read(ignore), eol = text.includes('\r\n') ? '\r\n' : '\n'; fs.writeFileSync(ignore, `${text}${text && !text.endsWith('\n') ? eol : ''}playwright-ui-report/${eol}`); say(`GITIGNORE: added playwright-ui-report/ to ${rel(ignore)}`); }
  say(`NEXT: add ['./qe-report/reporter.ts'] to the reporters in ${rel(config)}, then run check.`);
} else if (command === 'check') {
  const l = list(), text = read(config).replace(/\/\*[\s\S]*?\*\/|(^|\s)\/\/.*$/gm, '');
  const ok = !l.error && !l.errors?.length, same = !args.tests || Number(args.tests) === l.tests;
  say(`REPORTER IN CONFIG: ${/qe-report\/reporter/.test(text) ? 'yes' : 'NO'}`, `TESTS: ${l.tests ?? 'unknown'}${args.tests ? ` (before: ${args.tests})` : ''}`, ...(l.error ? [`LOAD ERROR: ${l.error}`] : []), ...(l.errors ?? []).slice(0, 5).map(e => `LOAD ERROR: ${e}`),
    ok && same && /qe-report\/reporter/.test(text) ? 'CHECK: OK' : 'CHECK: FAILED');
} else if (command === 'remove') {
  if (!installed()) stop('The report is not in this project.');
  if (watched(code()).length) stop(`Take out watchLog() and inReport() first, in ${watched(code()).join(', ')}. Then run remove again.`);
  const done = [];
  for (const file of code()) { const { changed, next } = swap(file, false, ''); if (changed) { fs.writeFileSync(file, next); done.push(rel(file)); } }
  fs.rmSync(target, { recursive: true, force: true });
  say(`REMOVED: ${target}`, `IMPORTS CHANGED BACK: ${done.length}`, ...done.map(f => `- ${f}`), `NEXT: remove the qe-report line from the reporters in ${rel(config)}. The reports in playwright-ui-report/ were not deleted.`);
} else stop('Use scan, apply, check or remove.');
