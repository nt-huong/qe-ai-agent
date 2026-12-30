// @ts-nocheck
/* eslint-disable */
// Playwright reporter that writes the UI test report. Settings are in settings.ts, the page design is in page.ts.
import { createHash } from 'node:crypto';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import * as playwright from '@playwright/test';
import settings from './settings.js';
import { defaults } from './types.js';
import { writePage } from './page.js';

const plain = text => String(text ?? '').replace(/\u001b\[[0-9;?]*[a-zA-Z]/g, '').replace(/\r/g, '');
const isPicture = a => a.contentType?.startsWith('image/');
const matcherOf = title => title.match(/\bto[A-Z]\w*/)?.[0] ?? '';
const onlyBrowser = /^(desktop|mobile|tablet|branded)?[ _-]*(chrom|google|firefox|webkit|safari|(ms|microsoft )?edge|iphone|ipad|pixel|galaxy|setup|teardown|cleanup)/i;
const outerSteps = ['test.step', 'expect'];
// Playwright writes these itself, for example for test.slow(). They are shown only when they give a reason.
const builtIn = ['skip', 'fixme', 'fail', 'slow'];
const noise = /^\((node:\d+|Use `node )/;

export default class UiTestReport {
  constructor(options = {}) {
    const { configDir, _mode, _isTestServer, _commandHash, ...own } = options;
    this.options = { ...defaults, ...settings, ...own };
    this.live = new Map(); this.data = new Map(); this.errors = [];
    this.tmp = process.env.QE_REPORT_TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'qe-report-'));
    process.on('exit', () => fs.rmSync(this.tmp, { recursive: true, force: true }));
    const secret = Object.entries(process.env).filter(([k, v]) => /pass|pwd|token|secret|api_?key|credential|auth/i.test(k) && v?.length >= 6).map(([, v]) => v).sort((a, b) => b.length - a.length);
    this.hide = text => {
      let t = plain(text);
      for (const s of secret) t = t.split(s).join('••••');
      t = t.replace(/\b((?:[\w-]*(?:password|passwd|pwd|passcode|token|secret|api[-_ ]?key)|authorization|cookie|session[-_ ]?id)["']?\s*[:=]\s*["']?)(?:(?:bearer|basic)\s+)?[^\s"',;&]+/gi, '$1••••')
        .replace(/\b(bearer|basic)\s+[\w.~+/=-]{8,}/gi, '$1 ••••').replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]*/g, '••••').replace(/(:\/\/[^\s/:@]+:)[^\s/@]+@/g, '$1••••@');
      for (const r of this.options.hide) t = t.replace(r, '••••');
      return t;
    };
  }
  printsToStdio() { return false; }
  onBegin(config, suite) {
    this.config = config; this.suite = suite;
    // ES module projects have no __dirname. The setup always puts this folder beside the Playwright config.
    this.home = typeof __dirname === 'string' ? __dirname : path.join(config.configFile ? path.dirname(config.configFile) : config.rootDir, 'qe-report');
  }
  onError(error) { this.errors.push(this.hide(error.message ?? error.value).split('\n')[0]); }
  onTestBegin(test, result) { const s = { result, items: [], open: [], hooks: [] }; this.live.set(test, s); this.data.set(result, s); }

  // Items are the outer test.step calls, in order. Checks and logs outside a named step go to a group of their own.
  group(s, title) {
    const last = s.items.at(-1);
    if (last?.group && last.title === title) return last;
    const item = { group: true, title, checks: [], logs: [] };
    s.items.push(item); return item;
  }
  place(step) {
    let hook = 'Other checks', outer;
    for (let p = step.parent; p; p = p.parent) { if (p.category === 'test.step') outer = p; if (p.category === 'hook') hook = hookName(p); }
    return { hook, outer };
  }
  onStepBegin(test, result, step) {
    const s = this.data.get(result);
    if (s && step.category === 'hook') s.hooks.push(step);
    if (!s || !outerSteps.includes(step.category)) return;
    const { hook, outer } = this.place(step);
    if (step.category === 'test.step') { if (!outer) { const item = { step, title: step.title, checks: [], logs: [] }; s.items.push(item); s.open.push(item); } return; }
    for (let p = step.parent; p; p = p.parent) if (p.category === 'expect') return;
    (outer ? s.items.find(i => i.step === outer) : this.group(s, hook))?.checks.push(step);
  }
  onStepEnd(test, result, step) { const s = this.data.get(result); if (s) { s.open = s.open.filter(i => i.step !== step); s.hooks = s.hooks.filter(h => h !== step); } }
  onStdOut(chunk, test) { this.log(chunk, test); }
  onStdErr(chunk, test) { this.log(chunk, test); }
  log(chunk, test) {
    if (!this.options.showLog) return;
    const s = test && this.live.get(test);
    const lines = s && plain(chunk).split('\n').filter(l => l.trim() && !noise.test(l));
    if (lines?.length) (s.open.at(-1) ?? this.group(s, s.hooks.length ? hookName(s.hooks.at(-1)) : 'Other checks')).logs.push(...lines);
  }

  // Puts the text of watched log calls under the step it was written in.
  addNotes(s, extra) {
    for (const n of extra.filter(x => x.type === 'note')) {
      const lines = plain(n.text).split('\n').map(l => l.trim()).filter(Boolean), verify = lines.join(' ').search(this.options.verifyLines) >= 0;
      if (!lines.length || !verify && !this.options.showLog) continue;
      const find = ref => ref && s.items.filter(i => i.step && i.title === ref.title).sort((a, b) => Math.abs(+a.step.startTime - ref.at) - Math.abs(+b.step.startTime - ref.at))[0];
      // Steps that a package made with its own test.step do not come with a name for the note, so the time decides.
      const foreign = i => !extra.some(x => x.type === 'step' && x.title === i.title && Math.abs(+i.step.startTime - x.at) < 2000);
      const inside = i => i.step && foreign(i) && n.at >= +i.step.startTime && (i.step.duration < 0 || n.at < +i.step.startTime + i.step.duration);
      let item = find(n.step) ?? s.items.findLast(inside);
      if (!item) {
        // Outside a step: in a group of its own after the step before it.
        let at = Math.max(s.items.indexOf(find(n.last)), s.items.findLastIndex(i => i.step && +i.step.startTime < n.at)) + 1;
        while (s.items[at]?.group && !['Other checks', 'After the test'].includes(s.items[at].title)) at++;
        if (!s.items[at]?.group || s.items[at].title !== 'Other checks') s.items.splice(at, 0, { group: true, title: 'Other checks', checks: [], logs: [] });
        item = s.items[at];
      }
      // The logger may print the same line to the console too.
      const printed = lines.map(l => item.logs.findIndex(x => x.includes(l)));
      if (verify) { printed.filter(i => i >= 0).sort((a, b) => b - a).forEach(i => item.logs.splice(i, 1)); (item.notes ??= []).push(lines.join('\n')); }
      else if (printed.includes(-1)) item.logs.push(...lines);
    }
  }

  onTestEnd(test, result) {
    const s = this.data.get(result);
    this.live.delete(test);
    if (!s) return;
    const keep = a => { try { const file = `r-${createHash('md5').update(`${test.id}${result.retry}${a.name}${a.path}${Math.random()}`).digest('hex')}`; fs.writeFileSync(path.join(this.tmp, file), a.body ?? fs.readFileSync(a.path)); return file; } catch { return undefined; } };
    const file = path.join(this.tmp, `${test.id}-${result.retry}.jsonl`);
    const extra = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
    s.browser = extra.filter(x => x.browser).at(-1)?.browser;
    const steps = extra.filter(x => x.type === 'step'), checks = extra.filter(x => x.type === 'check').sort((a, b) => a.at - b.at);
    const near = (step, at) => Math.abs(+step.startTime - at) < 2000;
    s.failShot = result.attachments.filter(a => isPicture(a) && /^screenshot$|test-failed/.test(a.name ?? '')).slice(-1).map(keep).filter(Boolean);
    this.addNotes(s, extra);
    s.steps = s.items.map(item => {
      const own = item.step && steps.findIndex(x => !x.used && x.title === item.title && near(item.step, x.at));
      let shots = own >= 0 ? (steps[own].used = true, steps[own].shots) : undefined;
      if (!shots?.length && item.step) { const all = st => [...(st.attachments ?? []), ...st.steps.flatMap(all)]; shots = all(item.step).filter(isPicture).map(keep).filter(Boolean); }
      const list = item.checks.map(step => {
        const fits = same => checks.find(c => !c.used && near(step, c.at) && same(c));
        const x = fits(c => c.message ? step.title === c.message : /^to[A-Z]/.test(c.name) ? matcherOf(step.title) === c.name : step.title.includes(c.name)) ?? fits(c => c.message && step.title.startsWith(c.message));
        if (x) x.used = true;
        return this.check(step, x);
      });
      const failed = !!item.step?.error || list.some(c => !c.ok);
      return { title: item.group && item.title === 'Other checks' && !list.length && !item.notes ? 'Other log lines' : this.hide(item.title), failed, time: item.step ? item.step.duration : undefined, shots: shots ?? [], checks: list, notes: this.shorten(item.notes ?? []), logs: this.shorten(item.logs),
        reason: failed && !list.some(c => !c.ok) ? this.reason(item.step?.error ?? result.error) : '' };
    });
    if (!s.steps.some(x => x.time !== undefined)) {
      const last = extra.find(x => x.type === 'end')?.shots ?? [];
      if (!s.steps.length && last.length) s.steps.push({ title: 'End of the test', failed: false, shots: [], checks: [], logs: [], reason: '' });
      if (s.steps.length) s.steps.at(-1).shots = last;
      if (s.steps.length === 1 && s.steps[0].title.startsWith('Other ')) s.steps[0].title = 'Checks in this test';
    }
    const bad = !['passed', 'skipped'].includes(result.status) && test.expectedStatus !== result.status;
    const failedStep = s.steps.filter(x => x.failed).at(-1);
    if (bad && !failedStep) s.steps.push({ title: 'Where the test stopped', failed: true, shots: s.failShot, checks: [], logs: [], reason: this.reason(result.error) });
    else if (failedStep && !failedStep.shots.length) failedStep.shots = s.failShot;
    s.items = undefined;
  }
  check(step, extra) {
    const matcher = extra?.name ?? matcherOf(step.title);
    const message = plain(step.error?.message);
    const read = word => message.match(new RegExp(`^\\s*${word}[^:\\n]*:\\s*(.+)$`, 'm'))?.[1]?.trim().replace(/^"(.*)"$/, '$1');
    const wanted = step.params?.expected;
    let expected = extra ? extra.expected : wanted !== undefined ? (typeof wanted === 'string' ? wanted : JSON.stringify(wanted)) : read('Expected') ?? '';
    let actual = extra?.actual ?? (step.error ? read('Received') : undefined);
    if (/^<?element\(s\) not found>?$/.test(actual ?? '') || (step.error && actual === undefined && /element\(s\) not found/.test(message))) actual = 'not found on the page';
    if (actual === undefined && !step.error) actual = 'As expected';
    const locator = extra?.locator || step.params?.locator || '';
    const named = extra?.message || (/^(Expect "|expect\.)/.test(step.title) ? '' : step.title);
    const name = this.hide(named || checkName(matcher, locator, extra?.detail));
    const secret = /password|passcode|passwd|\bpin\b|\botp\b|secret|token/i.test(`${named} ${locator}`);
    const cut = v => secret && v ? '••••' : this.hide(v).slice(0, 300) + (String(v ?? '').length > 300 ? '…' : '');
    return { name, expected: cut(expected), actual: cut(actual ?? 'Not recorded'), ok: !step.error };
  }
  reason(error) {
    const lines = this.hide(error?.message ?? error?.value ?? '').split('\n').map(l => l.trim()).filter(Boolean);
    const target = lines.find(l => /waiting for (?!.*(navigation|load))/.test(l))?.replace(/^.*?waiting for /, '');
    return (lines[0] ?? '').replace(/^(\w*Error: )+/, '').slice(0, 300) + (target && !lines[0].includes(target) ? ` Waiting for ${target.slice(0, 200)}` : '');
  }
  shorten(logs) {
    const lines = logs.slice(0, 50).map(l => this.hide(l)).map(l => l.length > 300 ? l.slice(0, 300) + '…' : l);
    return logs.length > 50 ? [...lines, `… ${logs.length - 50} more lines`] : lines;
  }

  async onEnd(run) {
    const o = this.options, tests = this.suite?.allTests() ?? [];
    if (!tests.length) return;
    const base = this.config.configFile ? path.dirname(this.config.configFile) : this.config.rootDir ?? process.cwd();
    const rows = tests.map(test => this.row(test));
    const started = rows.filter(r => r.start).map(r => r.start), ended = rows.filter(r => r.start).map(r => r.end);
    if (!started.length) return;
    const page = { options: o, rows, errors: this.errors, start: Math.min(...started), end: Math.max(...ended), logo: this.logo(), font: name => fs.readFileSync(path.join(this.home, 'font', name)).toString('base64') };
    const envs = [...new Set(rows.map(r => r.env).filter(Boolean))].join('-');
    const day = new Date(page.start), date = [day.getFullYear(), day.getMonth() + 1, day.getDate()].map(n => String(n).padStart(2, '0')).join('-');
    const name = o.fileName.replace('{env}', envs.length > 40 ? 'all' : envs).replace('{date}', date).replace(/[^\p{L}\p{N}._-]+/gu, '-').replace(/^-+|-+$/g, '') || 'ui-test-report';
    const out = path.resolve(base, o.outputFolder);
    fs.mkdirSync(out, { recursive: true });

    const failedOnly = rows.filter(r => r.state === 'failed');
    const wanted = new Set((o.files === 'email' ? failedOnly : rows).flatMap(r => r.steps.flatMap(s => s.shots)));
    const { pictures, note } = await this.shrink([...wanted]);
    const picks = {
      all: { rows, note: '' }, failed: { rows: failedOnly, note: 'Screenshots are included for failed tests only.' },
      failedSteps: { rows: failedOnly, only: s => s.failed, note: 'Screenshots are included for failed steps only.' }, none: { rows: [], note: 'This file has no screenshots.' } };
    const write = (kind, pick) => {
      const use = new Map();
      for (const r of pick.rows) for (const s of r.steps) if (!pick.only || pick.only(s)) for (const f of s.shots) if (pictures.has(f)) use.set(f, pictures.get(f));
      const file = path.join(out, `${name}-${kind}.html`);
      writePage(file, { ...page, note: pick.note, pictures: use, shown: r => pick.rows.includes(r), step: pick.only });
      return { file, size: fs.statSync(file).size };
    };
    const print = ({ file, size }, more = '') => console.log(`  ${path.relative(process.cwd(), file)} (${(size / 1e6).toFixed(1)} MB)${more}`);
    console.log('\nUI test report:');
    if (o.files !== 'full') {
      let mail;
      for (const level of ['failed', 'failedSteps', 'none']) { mail = write('email', picks[level]); if (mail.size <= o.maxEmailMB * 1e6) break; }
      print(mail, mail.size > o.maxEmailMB * 1e6 ? ` - larger than your limit of ${o.maxEmailMB} MB, even without screenshots` : '');
    }
    if (o.files !== 'email') { const full = write('full', picks.all); print(full, full.size > 100e6 ? ' - large file, it may open slowly' : ''); }
    if (note) console.log(`  ${note}`);
  }
  row(test) {
    const result = test.results.at(-1), s = this.data.get(result), project = test.parent.project(), use = project?.use ?? {};
    let baseURL = ''; try { baseURL = new URL(use.baseURL).host; } catch {}
    const [, id = '', name = test.title] = test.title.match(/^\[?((?:[A-Z][A-Z0-9]*[-_])+\d+)\]?[\s:.–-]+(\S.*)$/) ?? [];
    const names = test.titlePath().slice(3, -1), outcome = test.outcome();
    const ran = result && result.status !== 'skipped' && result.status !== 'interrupted';
    const state = !ran ? 'skipped' : outcome === 'unexpected' ? 'failed' : outcome === 'flaky' ? 'retry' : 'passed';
    const engine = s?.browser?.[0] ?? use.browserName ?? use.defaultBrowserType ?? '';
    const browser = { msedge: 'Microsoft Edge', chrome: 'Google Chrome' }[String(use.channel ?? '').split('-')[0]] ?? (engine && engine[0].toUpperCase() + engine.slice(1).replace('kit', 'Kit'));
    return { id: this.hide(id), name: this.hide(name.replace(/(\s+@[\w-]+)+$/, '')), group: this.hide(names[0] ?? fileName(test.location.file)), sub: this.hide(names.slice(1).join(' › ')), state, tries: test.results.length,
      expectedFailure: ran && state === 'passed' && result.status === 'failed', skip: ran ? '' : !result || result.status === 'interrupted' ? 'Not run' : 'Skipped',
      why: this.hide(test.annotations.find(a => a.type === 'skip' || a.type === 'fixme')?.description ?? ''), notes: this.notes(test, result), env: String(this.options.environment({ project: onlyBrowser.test(project?.name ?? '') ? '' : project?.name ?? '', baseURL, env: process.env }) ?? ''),
      browser: [browser, s?.browser?.[1]].filter(Boolean).join(' '), project: project?.name ?? '', start: ran ? +result.startTime : 0, end: ran ? +result.startTime + result.duration : 0, time: result?.duration ?? 0, steps: ran && s?.steps || [] };
  }
  // The annotations of a test, with those of its test.describe. As in Playwright's own report, a type that starts with _ is left out.
  notes(test, result) {
    const byType = new Map();
    for (const a of [...test.annotations, ...(result?.annotations ?? [])]) {
      const type = this.hide(a.type).trim(), text = this.hide(a.description).trim();
      if (!type || type.startsWith('_') || !text && builtIn.includes(type)) continue;
      byType.set(type, (byType.get(type) ?? new Set()).add(text));
    }
    return [...byType].map(([type, texts]) => ({ type, texts: [...texts].filter(Boolean) }));
  }
  logo() {
    if (!this.options.logo) return '';
    const file = path.resolve(this.home, this.options.logo), type = { '.svg': 'svg+xml', '.jpg': 'jpeg' }[path.extname(file).toLowerCase()] ?? path.extname(file).slice(1).toLowerCase();
    try { return `data:image/${type};base64,${fs.readFileSync(file).toString('base64')}`; } catch { this.errors.push(`The logo ${this.options.logo} was not found in the qe-report folder.`); return ''; }
  }

  // Makes the pictures small with a browser that is already installed, so no extra package is needed.
  async shrink(files) {
    const pictures = new Map(), byHash = new Map();
    for (const f of files) { try { const h = createHash('md5').update(fs.readFileSync(path.join(this.tmp, f))).digest('hex'); byHash.set(h, [...(byHash.get(h) ?? []), f]); } catch {} }
    const jobs = [...byHash]; if (!jobs.length) return { pictures };
    const put = (names, id, type, data) => { const picture = { id, type, data }; names.forEach(n => pictures.set(n, picture)); };
    const pw = playwright, uses = this.config.projects.map(p => p.use ?? {});
    const tries = [...uses.map(u => [u.browserName ?? u.defaultBrowserType ?? 'chromium', { channel: u.channel, executablePath: u.launchOptions?.executablePath }]),
      ['chromium', {}], ['chromium', { channel: 'msedge' }], ['chromium', { channel: 'chrome' }], ['firefox', {}], ['webkit', {}]].sort((a, b) => (b[0] === 'chromium') - (a[0] === 'chromium'));
    let browser; const seen = new Set();
    for (const [type, options] of tries) { const key = type + JSON.stringify(options); if (seen.has(key)) continue; seen.add(key); try { browser = await pw[type].launch({ ...options, headless: true, timeout: 30000 }); break; } catch {} }
    let next = 0, kept = 0;
    const worker = async () => {
      const page = await browser?.newPage().catch(() => undefined);
      while (next < jobs.length) {
        const [hash, names] = jobs[next++], raw = fs.readFileSync(path.join(this.tmp, names[0])), type = raw[0] === 0x89 ? 'png' : raw[0] === 0xff ? 'jpeg' : raw[0] === 0x47 ? 'gif' : 'webp';
        const small = await page?.evaluate(async ([src, width, quality]) => {
          const image = new Image(); image.src = src; await image.decode();
          const w = Math.min(width, image.naturalWidth), h = Math.round(image.naturalHeight * w / image.naturalWidth);
          const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h }), c = canvas.getContext('2d');
          c.imageSmoothingQuality = 'high'; c.fillStyle = '#fff'; c.fillRect(0, 0, w, h); c.drawImage(image, 0, 0, w, h);
          const webp = canvas.toDataURL('image/webp', quality); return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', quality);
        }, [`data:image/${type};base64,${raw.toString('base64')}`, this.options.pictureWidth, this.options.pictureQuality / 100]).catch(() => undefined);
        const [, t, data] = small?.match(/^data:image\/(\w+);base64,(.+)$/) ?? [];
        if (data) put(names, hash.slice(0, 12), t, data); else { kept++; put(names, hash.slice(0, 12), type, raw.toString('base64')); }
      }
    };
    await Promise.all(Array.from({ length: Math.min(4, jobs.length) }, worker));
    await browser?.close().catch(() => undefined);
    return { pictures, note: kept ? `${kept} screenshots could not be made smaller, because no browser could be started.` : '' };
  }
}

function hookName(step) { return /^After|afterEach|afterAll/.test(step.title) ? 'After the test' : 'Before the test'; }
function fileName(file) { const n = path.basename(file).replace(/\.(spec|test|e2e)?\.?[cm]?[jt]sx?$/, '').replace(/[-_.]+/g, ' ').trim(); return n[0].toUpperCase() + n.slice(1); }
function checkName(matcher, locator, detail) {
  const what = { toHaveTitle: 'Page title', toHaveURL: 'Page address', toHaveText: 'Text', toContainText: 'Text contains', toHaveCount: 'Number of items', toHaveValue: 'Field value', toBeVisible: 'Shown on the page', toBeHidden: 'Hidden on the page',
    toBeEnabled: 'Enabled', toBeDisabled: 'Disabled', toBeChecked: 'Checked', toHaveAttribute: 'Attribute', toHaveCSS: 'Style', toHaveClass: 'Class', toHaveId: 'ID', toPass: 'Repeated check', toThrow: 'Gives an error', toMatchObject: 'Value', toHaveScreenshot: 'Looks like the saved picture', toBeTruthy: 'Is true', toBeFalsy: 'Is false', toContain: 'Contains',
    toBe: 'Value', toEqual: 'Value', toStrictEqual: 'Value' }[matcher] ?? (matcher.replace(/^to(Be|Have)?/, '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().replace(/^./, c => c.toUpperCase()) || 'Check');
  const last = locator.match(/(getBy\w+|locator)\((?:(['"])(.*?)\2|(\/.*?\/\w*))(?:, \{.*?name: (?:(['"])(.*?)\5|(\/.*?\/\w*)).*?\})?[^()]*\)(?!.*(?:getBy|locator)\()/);
  const thing = last ? last[6] ?? last[7] ?? last[3] ?? last[4] : '';
  return what + (detail ? ` ${detail}` : '') + (thing ? ` (${thing})` : '');
}
