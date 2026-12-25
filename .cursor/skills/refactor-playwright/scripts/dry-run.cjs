// Dry run: refactor.mjs copies this file next to the Playwright config for a moment and removes it again.
// It loads before the project's own files, puts stand-ins in place of the browser, the network, other programs
// and the clock, and writes down what every test does: steps, actions, checks and locators. Nothing real is opened.
'use strict';
const { AsyncLocalStorage } = require('node:async_hooks');
const fs = require('node:fs');
const Module = require('node:module');
const path = require('node:path');

const out = process.env.HUONG_DRYRUN_OUT, root = process.env.HUONG_DRYRUN_ROOT;
const yes = process.env.HUONG_DRYRUN_ANSWERS !== 'no'; // what a question such as isVisible() gets as its answer
const inWorker = process.env.TEST_WORKER_INDEX !== undefined, LIMIT = 4000, LABEL = Symbol('label');
const pw = require('@playwright/test'), real = { ...pw, test: pw.test, expect: pw.expect };
const where = new AsyncLocalStorage(), buckets = new Map(), expectTimeouts = new Map();
const RealDate = Date, startTime = Number(process.env.HUONG_DRYRUN_CLOCK) || RealDate.now();
let current, limits = {}, options = {}, clock = startTime, asked = 0, seed = 1;

// ---- Values as text. Passwords and other secrets are never written down. ----
const secretName = /pass(word|wd|phrase)?|pwd|secret|token|otp|api_?key|credential|private_?key|cookie|authorization/i;
const secrets = Object.entries(process.env).filter(([k, v]) => secretName.test(k) && !/^(OLD)?PWD$/.test(k) && v && v.length > 3).map(([, v]) => v);
const hide = text => secrets.reduce((t, s) => t.split(s).join('•••'), text);
const short = text => (text.length > 1500 ? `${text.slice(0, 1500)}… (${text.length} characters)` : text);
function show(v, key = '', depth = 0) {
  if (v !== null && (typeof v === 'object' || typeof v === 'function')) { const label = v[LABEL]; if (label !== undefined) return label; }
  if (key && secretName.test(key) && v !== undefined && v !== null && typeof v !== 'boolean') return "'•••'";
  if (typeof v === 'string') return `'${hide(short(v))}'`;
  if (v === null || typeof v !== 'object') return typeof v === 'function' ? `function ${short(hide(String(v).replace(/\s+/g, ' ')))}` : String(v);
  if (v instanceof RegExp) return String(v);
  if (v instanceof Date) return Number.isNaN(+v) ? 'Invalid Date' : v.toISOString();
  if (Buffer.isBuffer(v)) return `Buffer(${v.length})`;
  if (v instanceof Promise) return 'a promise';
  if (v instanceof Error) return `${v.name}(${show(v.message)})`;
  if (depth > 5) return '…';
  if (typeof v.asymmetricMatch === 'function') return `${v.inverse ? 'not ' : ''}${v.constructor?.name ?? 'match'}(${show(v.sample, '', depth + 1)})`;
  if (Array.isArray(v)) return `[${v.map(x => show(x, '', depth + 1)).join(', ')}]`;
  if (v instanceof Map || v instanceof Set) return `${v.constructor.name}${show([...v], '', depth + 1)}`;
  return `{${Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => `${k}: ${show(v[k], k, depth + 1)}`).join(', ')}}`;
}
const list = args => { const a = [...args]; while (a.length && a[a.length - 1] === undefined) a.pop(); return a.map(x => show(x)).join(', '); };

// ---- The record ----
const fold = file => (process.platform === 'win32' ? file.toLowerCase() : file);
const inProject = file => fold(file).startsWith(fold(root + path.sep)) && !/[\\/]node_modules[\\/]|huong-dryrun/.test(file);
function sources() {
  const before = Error.prepareStackTrace, holder = {}, limit = Error.stackTraceLimit;
  Error.stackTraceLimit = 60; Error.prepareStackTrace = (_, frames) => frames.map(f => f.getFileName?.() ?? '');
  Error.captureStackTrace(holder, sources); const names = holder.stack;
  Error.prepareStackTrace = before; Error.stackTraceLimit = limit;
  const files = new Set();
  for (const name of Array.isArray(names) ? names : []) {
    const file = name && name.startsWith('file:') ? require('node:url').fileURLToPath(name) : name;
    if (file && inProject(file)) files.add(path.relative(root, file).split(path.sep).join('/'));
  }
  return files;
}
function bucket(name) { if (!buckets.has(name)) buckets.set(name, { bucket: name, events: [], files: [] }); return buckets.get(name); }
function sink() {
  const fixture = where.getStore()?.fixture;
  if (fixture) return bucket(`fixture ${fixture}`);
  if (current) return current;
  let file = 'load'; try { file = path.relative(root, real.test.info().file).split(path.sep).join('/'); } catch {}
  return bucket(`hooks ${file}`);
}
function record(k, m, t, a = '', more = {}) {
  if (!inWorker) return undefined;
  const to = sink(), made = more.from ?? []; delete more.from;
  if (to.events.length >= LIMIT) throw new Error(`Dry run stopped: more than ${LIMIT} actions in one test.`);
  const f = [...new Set([...made, ...sources()])].map(x => { let i = to.files.indexOf(x); if (i < 0) i = to.files.push(x) - 1; return i; });
  const event = { k, m, t, a, d: where.getStore()?.depth ?? 0, ...more, f };
  to.events.push(event); return event;
}
// The answer of an action or a check. It remembers whether the test awaited it: a missing await is an easy mistake in a refactor.
class Answer extends Promise {
  static get [Symbol.species]() { return Promise; }
  then(...a) { if (this.event) delete this.event.late; return super.then(...a); }
}
const later = (value, event) => { const p = Answer.resolve(value); if (event) { event.late = 1; p.event = event; } return p; };
// Takes { timeout } out of the options, so that the same limit set in another place compares as equal.
function split(args) {
  const a = [...args], last = a[a.length - 1]; let T;
  if (last && typeof last === 'object' && Object.getPrototypeOf(last) === Object.prototype && last[LABEL] === undefined && 'timeout' in last) {
    const { timeout, ...others } = last; T = timeout; a.pop(); if (Object.values(others).some(x => x !== undefined)) a.push(others);
  }
  return { a, T };
}

// ---- Stand-in for any other object: every property exists, every call works ----
const cleanUp = /^(end|close|release|destroy|disconnect|quit|dispose|shutdown|terminate|abort)$/i;
const listMethods = /^(forEach|map|flatMap|filter|find|findIndex|findLast|some|every|sort)$/;
function anything(label, traced = false, thenable = false) {
  const own = new Map(), text = `‹${label}›`;
  const again = () => anything(label, traced);
  const callBack = args => {
    const fn = args[args.length - 1]; if (typeof fn !== 'function') return;
    const nodeStyle = /^(async\s*)?(function\b[^(]*)?\(?\s*_?(err|error|e|ex)\b/.test(String(fn));
    setImmediate(() => fn(...(nodeStyle ? [null, again(), again()] : [again()])));
  };
  return new Proxy(function () {}, {
    get(target, name) {
      if (own.has(name)) return own.get(name);
      if (name === LABEL) return text;
      if (name === 'prototype') return target.prototype;
      if (name === Symbol.toPrimitive) return hint => (hint === 'number' ? 1 : text);
      if (name === Symbol.iterator) return function* () { if (yes) yield anything(`${label}[0]`, traced); };
      if (name === Symbol.asyncIterator) return async function* () { if (yes) yield anything(`${label}[0]`, traced); };
      if (typeof name === 'symbol') return undefined;
      if (name === 'then') return thenable ? (ok, bad) => Promise.resolve(again()).then(ok, bad) : undefined;
      if (name === 'catch') return () => anything(label, traced, thenable);
      if (name === 'finally') return fn => { fn?.(); return anything(label, traced, thenable); };
      if (name === 'toString' || name === 'toJSON' || name === 'valueOf') return () => text;
      if (name === 'length') return yes ? 1 : 0;
      if (/^(on|once|addListener)$/.test(name)) return (event, fn) => { if (!/err|close|end|exit|timeout/i.test(String(event))) callBack([fn]); return anything(label, traced); };
      if (listMethods.test(name)) return fn => { if (yes && typeof fn === 'function') fn(anything(`${label}[0]`, traced), 0, []); return anything(`${label}.${name}()`, traced); };
      return anything(`${label}.${name}`, traced);
    },
    set(_, name, value) { own.set(name, value); return true; },
    apply(_, __, args) { if (traced) record(cleanUp.test(label.split('.').pop()) ? 'cleanup' : 'outside', label, '', list(args.filter(x => typeof x !== 'function'))); callBack(args); return anything(`${label}()`, traced, true); },
    construct(_, args) { if (traced) record('outside', `new ${label}`, '', list(args)); return anything(`${label}()`, traced); },
  });
}

// ---- Stand-ins for the page, the locators and the API calls ----
class Locator {} class Page {} class Frame {} class BrowserContext {} class Browser {} class APIResponse {}
function standIn(label, Type, members, other) {
  const own = new Map();
  const self = new Proxy(new Type(), {
    get(target, name) {
      if (own.has(name)) return own.get(name);
      if (name === LABEL) return label;
      if (name === 'then' || (typeof name === 'symbol' && name !== Symbol.toStringTag)) return undefined;
      if (name === Symbol.toStringTag || name === '_type') return Type.name;
      if (name === 'constructor') return Type;
      if (name === '_contexts') return new Set(); // Playwright itself looks here for pages it has to save
      if (name === 'toString' || name === 'toJSON') return () => label;
      if (Object.hasOwn(members, name)) return members[name];
      return String(name).startsWith('_') ? anything(`${label}.${name}`) : other(name);
    },
    set(_, name, value) { own.set(name, value); return true; },
    has: () => true,
  });
  return self;
}
const onItem = /^(click|dblclick|fill|type|press|pressSequentially|check|uncheck|setChecked|hover|focus|blur|tap|selectOption|setInputFiles|dispatchEvent|clear|scrollIntoViewIfNeeded|selectText|highlight|dragTo)$/;
const questions = {
  isVisible: () => yes, isEnabled: () => yes, isChecked: () => yes, isEditable: () => yes, isHidden: () => !yes, isDisabled: () => !yes, count: () => (yes ? 1 : 0),
  boundingBox: () => (yes ? { x: 0, y: 0, width: 100, height: 20 } : null),
};
for (const name of ['textContent', 'innerText', 'innerHTML', 'inputValue', 'getAttribute', 'ariaSnapshot']) questions[name] = (label, a) => (yes ? `‹${label}.${name}(${a})›` : '');
for (const name of ['allTextContents', 'allInnerTexts']) questions[name] = label => (yes ? [`‹${label}.${name}()›`] : []);
const finders = ['locator', 'getByAltText', 'getByLabel', 'getByPlaceholder', 'getByRole', 'getByTestId', 'getByText', 'getByTitle', 'frameLocator'];
const tidy = (name, args) => { // two spellings of the same locator compare as equal
  if (name === 'locator' && args.length === 1 && typeof args[0] === 'string') {
    if (/^(xpath=)?\.\.$/.test(args[0].trim())) return "locator('..')";
    const id = args[0].trim().match(/^\[([\w-]+)=(["']?)([\w.:-]+)\2\]$/); if (id && id[1] === (options.testIdAttribute ?? 'data-testid')) return `getByTestId('${id[3]}')`;
  }
  return `${name}(${list(args)})`;
};
function makeLocator(label, page, from) {
  const made = [...new Set([...from, ...sources()])];
  const next = (name, args) => makeLocator(`${label}.${tidy(name, args)}`, page, made);
  const members = {
    page: () => page, describe: () => self, description: () => null, elementHandle: () => later(yes ? self : null), elementHandles: () => later(yes ? [self] : []),
    all: () => { record('look', 'all', label, '', { from: made }); return later(yes ? [next('nth', [0])] : []); },
    contentFrame: () => next('contentFrame', []), ownerFrame: () => later(page), $: s => later(yes ? next('locator', [s]) : null), $$: s => later(yes ? [next('locator', [s])] : []),
    waitFor: (o = {}) => later(undefined, record('wait', `waitFor ${o.state ?? 'visible'}`, label, '', { T: o.timeout ?? limits.action ?? 0, from: made })),
    screenshot: o => later(Buffer.from(''), record('shot', 'screenshot', label, show(o?.path), { from: made })),
  };
  for (const name of [...finders, 'filter', 'and', 'or', 'first', 'last', 'nth', 'owner']) members[name] = (...args) => next(name, args);
  for (const name of ['evaluate', 'evaluateAll', 'evaluateHandle']) members[name] = (...args) => later(anything(`${label}.${name}()`), record('act', name, label, list(args), { from: made }));
  for (const [name, answer] of Object.entries(questions)) members[name] = (...args) => { const { a } = split(args); record('look', name, label, list(a), { from: made }); return later(answer(label, list(a))); };
  const self = standIn(label, Locator, members, name => (...args) => {
    const { a, T } = split(args), secret = /^(fill|type|pressSequentially)$/.test(name) && secretName.test(label);
    return later(name === 'selectOption' ? [] : undefined, record('act', name, label, secret ? "'•••'" : list(a), { T: T ?? limits.action ?? 0, from: made }));
  });
  return self;
}
function makeResponse(label) {
  return standIn(label, APIResponse, {
    status: () => (yes ? 200 : 404), ok: () => yes, statusText: () => (yes ? 'OK' : 'Not Found'), url: () => 'http://dry-run.test/', headers: () => ({}), allHeaders: () => later({}), headersArray: () => [], headerValue: () => later(''),
    json: () => later(anything(`${label}.json()`)), text: () => later(yes ? `‹${label}.text()›` : ''), body: () => later(Buffer.from('')), finished: () => later(null), dispose: () => later(), request: () => anything(`${label}.request()`),
  }, name => anything(`${label}.${name}`));
}
function makeRequest(label = 'request') {
  const members = { newContext: () => later(makeRequest(label)), storageState: () => later({ cookies: [], origins: [] }), dispose: () => { record('cleanup', 'dispose', label); return later(); } };
  for (const name of ['get', 'post', 'put', 'patch', 'delete', 'head', 'fetch']) members[name] = (url, o) => { const { a, T } = split([url, o]); return later(makeResponse(`${label}.${name}(${show(url)})`), record('api', name, label, list(a), { T })); };
  return standIn(label, class APIRequestContext {}, members, name => anything(`${label}.${name}`));
}
let pages = 0;
const pageName = () => { const { fixture } = where.getStore() ?? {}; return fixture ? `${fixture}Page` : ++pages === 1 ? '' : `page${pages}`; };
function makePage(context, label = pageName()) {
  const name = label || 'page', prefix = label ? `${label}.` : '';
  let url = 'http://dry-run.test/';
  const find = (method, args) => makeLocator(`${prefix}${tidy(method, args)}`, self, []);
  const act = (kind, method, result) => (...args) => { const { a, T } = split(args); return later(typeof result === 'function' ? result() : result, record(kind, method, name, list(a), T === undefined ? {} : { T })); };
  const part = what => standIn(`${name}.${what}`, class {}, {}, method => (...args) => later(undefined, record('act', method, `${name}.${what}`, list(args))));
  const go = method => (...args) => { const { a, T } = split(args), event = record('act', method, name, list(a), { T: T ?? limits.navigation ?? 0 }); if (method === 'goto') try { url = new URL(String(args[0]), options.baseURL ?? url).href; } catch {} return later(makeResponse(`${name}.${method}()`), event); };
  const event = what => { record('wait', 'waitForEvent', name, show(what)); return later(/popup|page/.test(what) ? makePage(context) : /response/.test(what) ? makeResponse(`${name}.response`) : anything(`${name}.${what}`)); };
  const members = {
    context: () => context, request: context.request, mainFrame: () => self, frames: () => [self], parentFrame: () => null, childFrames: () => [], page: () => self, name: () => '', frame: o => makePage(context, `${name}.frame(${show(o)})`), workers: () => [], video: () => null, opener: () => later(null), isClosed: () => false, isDetached: () => false,
    url: () => url, title: () => later(yes ? `‹${name}.title()›` : ''), content: () => later(''), viewportSize: () => ({ width: 1280, height: 720 }),
    keyboard: part('keyboard'), mouse: part('mouse'), touchscreen: part('touchscreen'), clock: part('clock'), coverage: part('coverage'),
    goto: go('goto'), reload: go('reload'), goBack: go('goBack'), goForward: go('goForward'),
    waitForTimeout: ms => { pass(ms); return later(undefined, record('wait', 'waitForTimeout', name, String(ms))); }, waitForEvent: event,
    waitForSelector: (s, o = {}) => { const item = find('locator', [s]); item.waitFor(o); return later(item); },
    screenshot: o => later(Buffer.from(''), record('shot', 'screenshot', name, show(o?.path))), pdf: act('shot', 'pdf', Buffer.from('')),
    close: act('cleanup', 'close'), $: s => later(yes ? find('locator', [s]) : null), $$: s => later(yes ? [find('locator', [s])] : []),
  };
  for (const method of finders) members[method] = (...args) => find(method, args);
  for (const method of ['waitForLoadState', 'waitForURL', 'waitForFunction', 'waitForNavigation']) members[method] = act('wait', method);
  for (const method of ['waitForResponse', 'waitForRequest']) members[method] = act('wait', method, () => makeResponse(`${name}.${method}()`));
  for (const method of ['on', 'once', 'off', 'addListener', 'removeListener', 'removeAllListeners']) members[method] = what => { record('act', method, name, show(what)); return self; };
  for (const method of ['evaluate', 'evaluateHandle', '$eval', '$$eval']) members[method] = act('act', method, () => anything(`${name}.${method}()`));
  const self = standIn(name, label.includes('.frame(') ? Frame : Page, members, method => (...args) => {
    if ((onItem.test(method) || method in questions) && typeof args[0] === 'string') return find('locator', [args[0]])[method](...args.slice(1)); // page.click('x') is page.locator('x').click()
    return act('act', method)(...args);
  });
  return self;
}
function makeContext(browser) {
  const all = [];
  const open = () => { const page = makePage(self); all.push(page); return page; };
  const members = {
    request: makeRequest('request'), newPage: () => later(open()), pages: () => [...all], browser: () => browser, close: () => { record('cleanup', 'close', 'context'); return later(); }, cookies: () => later([]), storageState: () => later({ cookies: [], origins: [] }),
    waitForEvent: what => { record('wait', 'waitForEvent', 'context', show(what)); return later(what === 'page' ? open() : anything(`context.${what}`)); }, newCDPSession: () => later(anything('cdp', true)), backgroundPages: () => [], serviceWorkers: () => [], setDefaultTimeout: ms => record('act', 'setDefaultTimeout', 'context', String(ms)), setDefaultNavigationTimeout: ms => record('act', 'setDefaultNavigationTimeout', 'context', String(ms)),
    tracing: anything('context.tracing'), clock: anything('context.clock', true),
  };
  const self = standIn('context', BrowserContext, members, name => (...args) => { record('act', name, 'context', list(args.filter(a => typeof a !== 'function'))); return /^(on|once|off)$/.test(name) ? self : later(); });
  return self;
}
function makeBrowser() {
  const self = standIn('browser', Browser, {
    newContext: () => later(makeContext(self)), newPage: async () => makeContext(self).newPage(), contexts: () => [], version: () => '0', isConnected: () => true, close: () => { record('cleanup', 'close', 'browser'); return later(); }, on: () => self, once: () => self, off: () => self, browserType: () => browserType('chromium'),
  }, name => (...args) => { record('act', name, 'browser', list(args)); return later(); });
  return self;
}
const browserType = name => standIn(name, class BrowserType {}, { name: () => name, executablePath: () => '', launch: () => later(makeBrowser()), connect: () => later(makeBrowser()), connectOverCDP: () => later(makeBrowser()), launchPersistentContext: () => later(makeContext(makeBrowser())), launchServer: () => later(anything(`${name}.server`)) }, x => anything(`${name}.${x}`));
const library = { chromium: browserType('chromium'), firefox: browserType('firefox'), webkit: browserType('webkit'), request: makeRequest('request'), _electron: anything('electron', true), _android: anything('android', true) };

// ---- expect: writes the check down and always passes ----
const isItem = v => v !== null && typeof v === 'object' && v[LABEL] !== undefined;
function matchers(actual, conf, not = false, mode = '') {
  if (actual instanceof Promise) actual.catch(() => {});
  return new Proxy({}, {
    get(_, name) {
      if (typeof name === 'symbol' || name === 'then') return undefined;
      if (name === 'not') return matchers(actual, conf, !not, mode);
      if (name === 'resolves' || name === 'rejects') return matchers(actual, conf, not, name);
      return (...args) => {
        const item = isItem(actual), { a, T } = item || conf.poll || name === 'toPass' ? split(args) : { a: args };
        const save = value => record('check', `${conf.soft ? 'soft ' : ''}${conf.poll ? 'poll ' : ''}${mode ? `${mode} ` : ''}${not ? 'not.' : ''}${name}`, show(value), list(a), { ...(item || conf.poll ? { T: T ?? conf.timeout ?? limits.expect ?? 5000 } : {}), }), wait = item || conf.poll || mode;
        if (mode) return Promise.resolve(typeof actual === 'function' ? actual() : actual).then(v => { save(v); }, e => { save(e); });
        if (conf.poll) return Promise.resolve().then(actual).then(v => { save(v); }, e => { save(e); });
        if (name === 'toPass') { record('check', 'toPass', 'block', list(a), { T: T ?? 0 }); return Promise.resolve().then(actual).then(() => {}); }
        if (typeof actual === 'function' && actual[LABEL] === undefined && /^toThrow/.test(name)) { record('check', `${not ? 'not.' : ''}${name}`, 'block', list(a)); try { const r = actual(); if (r instanceof Promise) return r.then(() => {}, () => {}); } catch {} return later(); }
        const event = save(actual); return later(undefined, wait ? event : undefined);
      };
    },
  });
}
const words = m => (typeof m === 'string' ? { message: m } : m && typeof m === 'object' ? m : {});
function makeExpect(conf = {}) {
  const e = (actual, m) => matchers(actual, { ...conf, ...words(m) });
  e.soft = (actual, m) => matchers(actual, { ...conf, ...words(m), soft: true });
  e.poll = (fn, m) => matchers(fn, { ...conf, ...words(m), poll: true });
  e.configure = c => makeExpect({ ...conf, ...c });
  e.extend = () => e;
  return new Proxy(e, { get: (target, name) => (name in target ? target[name] : real.expect[name]) });
}
const expect = makeExpect();

// ---- test: the project's own hooks, fixtures and steps run as usual ----
const sameLook = (wrapped, fn) => { wrapped.toString = () => String(fn); return wrapped; }; // Playwright reads the fixture names from the text
function markWorkerFixtures(fixtures) {
  const next = {};
  for (const [name, value] of Object.entries(fixtures ?? {})) {
    const worker = Array.isArray(value) && value[1]?.scope === 'worker' && typeof value[0] === 'function';
    next[name] = worker ? [sameLook((...args) => where.run({ fixture: name, depth: 0 }, () => value[0](...args)), value[0]), value[1]] : value;
  }
  return next;
}
const wrapped = new WeakSet();
function wrap(type) {
  if (wrapped.has(type)) return type;
  wrapped.add(type);
  const { extend, step } = type;
  type.extend = fixtures => wrap(extend(markWorkerFixtures(fixtures)));
  const inStep = body => (...info) => { const now = where.getStore() ?? {}; return where.run({ ...now, depth: (now.depth ?? 0) + 1 }, () => body(...info)); };
  type.step = Object.assign((title, body, o) => { record('step', 'step', String(title)); return step(title, inStep(body), o); }, { skip: async title => { record('step', 'step.skip', String(title)); } });
  type.setTimeout = ms => record('act', 'test.setTimeout', '', String(ms));
  type.expect = expect;
  type.only = type; type.describe.only = type.describe; // a forgotten .only must not hide the other tests
  return type;
}
const base = wrap(real.test.extend({
  playwright: [async ({ playwright }, use) => { await use(new Proxy(playwright, { get: (t, name) => { if (Object.hasOwn(library, name)) return library[name]; const v = t[name]; return typeof v === 'function' ? v.bind(t) : v; } })); }, { scope: 'worker' }],
  browser: [async ({}, use) => { await use(makeBrowser()); }, { scope: 'worker' }],
  context: async ({ browser }, use) => { await use(makeContext(browser)); },
  page: async ({ context }, use) => { await use(await context.newPage()); },
  request: async ({}, use) => { await use(makeRequest('request')); },
  _huongRecord: [async ({ baseURL, actionTimeout, navigationTimeout, testIdAttribute }, use, info) => {
    pages = 0; start(); options = { baseURL, testIdAttribute };
    limits = { action: actionTimeout, navigation: navigationTimeout ?? actionTimeout, expect: expectTimeouts.get(info.project.name) };
    current = { id: info.testId, events: [], files: [] };
    await use();
    const done = current; current = undefined;
    if (info.retry === 0) fs.writeFileSync(path.join(out, `test-${info.testId}-${info.repeatEachIndex}.json`), JSON.stringify(done));
  }, { auto: true }],
}));
const fakes = { ...library, test: base, default: base, expect, mergeTests: (...t) => wrap(real.mergeTests(...t)), mergeExpects: () => expect };
if (process.env.HUONG_DRYRUN_OUT) {
  Object.assign(pw, fakes);
  // Copies of Playwright inside other packages, and packages that talk to a server, get the stand-ins too.
  const servers = /^(pg|pg-promise|postgres|mysql|mysql2|mssql|tedious|oracledb|mongodb|redis|ioredis|snowflake-sdk|cassandra-driver|ssh2|ssh2-promise|node-ssh|ssh2-sftp-client|tunnel-ssh|kafkajs|amqplib|axios|node-fetch|got|superagent|supertest|request|undici|nodemailer|imap|imapflow|mailosaur|@azure\/[\w-]+|@aws-sdk\/[\w-]+|@google-cloud\/[\w-]+)(\/promise)?$/;
  const load = Module._load, seen = new Map();
  Module._load = function (request, parent, ...rest) {
    const inside = /[\\/]node_modules[\\/](@playwright|playwright|playwright-core)[\\/]/.test(parent?.filename ?? '');
    if (!inside && /^(@playwright\/test|playwright\/test)$/.test(request)) return pw;
    if (!inside && /^(playwright|playwright-core)$/.test(request)) return { ...load.call(this, request, parent, ...rest), ...library };
    if (!inside && servers.test(request)) { if (!seen.has(request)) seen.set(request, Object.assign(anything(request, true), { __esModule: false })); return seen.get(request); }
    return load.call(this, request, parent, ...rest);
  };
  block();
}

// ---- No network, no other programs, a clock that only moves when the test waits ----
function pass(ms) { clock += Number(ms) || 0; }
function start() { clock = startTime; asked = 0; seed = 1; }
function now() { if (++asked > 200000) clock += 1000; return clock; }
function block() {
  const net = require('node:net'), child = require('node:child_process'), crypto = require('node:crypto'), timers = require('node:timers/promises');
  net.Socket.prototype.connect = function (...args) {
    const o = Array.isArray(args[0]) ? args[0][0] : args[0], target = typeof o === 'object' ? `${o.host ?? o.path ?? 'localhost'}:${o.port ?? ''}` : args.slice(0, 2).join(':');
    try { sink().blocked = true; record('outside', 'network', target); } catch {}
    process.nextTick(() => this.destroy(new Error(`Dry run: the connection to ${target} was not opened.`))); return this;
  };
  globalThis.fetch = async (url, o) => { record('api', 'fetch', 'fetch', list([String(url?.url ?? url), o])); return makeResponse(`fetch(${show(String(url?.url ?? url))})`); };
  globalThis.Date = class Date extends RealDate { constructor(...args) { super(...(args.length ? args : [now()])); } static now() { return now(); } };
  Math.random = () => { if (!current) return 0.5; seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  if (!inWorker) return;
  let ids = 0; const uuid = () => `00000000-0000-4000-8000-${String(current ? ++ids : 0).padStart(12, '0')}`;
  crypto.randomUUID = uuid; globalThis.crypto.randomUUID = uuid;
  for (const name of ['execSync', 'execFileSync']) child[name] = (cmd, a, o) => { record('outside', name, '', list([cmd, Array.isArray(a) ? a : undefined])); return (o ?? a)?.encoding ? '' : Buffer.from(''); };
  child.spawnSync = (cmd, a) => { record('outside', 'spawnSync', '', list([cmd, a])); return { pid: 0, status: 0, signal: null, output: [], stdout: '', stderr: '' }; };
  for (const name of ['exec', 'execFile']) child[name] = (cmd, ...rest) => { record('outside', name, '', show(cmd)); const fn = rest.find(x => typeof x === 'function'); if (fn) setImmediate(() => fn(null, '', '')); return anything(name); };
  for (const name of ['spawn', 'fork']) child[name] = (cmd, a) => { record('outside', name, '', list([cmd, a])); return anything(name); };
  // The project's own pauses are written down and skipped. Playwright's own timers stay as they are.
  const timer = globalThis.setTimeout;
  const mine = () => { const e = {}, p = Error.prepareStackTrace; Error.prepareStackTrace = (_, f) => f.map(x => x.getFileName?.() ?? ''); Error.captureStackTrace(e, mine); const s = e.stack; Error.prepareStackTrace = p; return !/[\\/]node_modules[\\/]|^node:/.test(s?.[1] ?? 'node:'); };
  globalThis.setTimeout = Object.assign((fn, ms, ...args) => { if (!(ms > 0) || !mine()) return timer(fn, ms, ...args); record('wait', 'pause', '', String(ms)); return timer(() => { pass(ms); fn(...args); }, 1); }, timer);
  timers.setTimeout = async (ms, value) => { record('wait', 'pause', '', String(ms)); pass(ms); return value; };
  Module.syncBuiltinESMExports?.();
  process.on('exit', () => { for (const [i, b] of [...buckets.values()].entries()) if (b.events.length) try { fs.writeFileSync(path.join(out, `bucket-${process.pid}-${i}.json`), JSON.stringify(b)); } catch {} });
}

// ---- The project's config without everything that starts something ----
function config(user) {
  const { globalSetup, globalTeardown, webServer, reporter, globalTimeout, shard, updateSnapshots, captureGitInfo, projects, ...c } = user?.default ?? user;
  const off = use => ({ ...use, trace: 'off', screenshot: 'off', video: 'off' });
  const quick = { timeout: 20000, retries: 0, repeatEach: 1, fullyParallel: false, outputDir: path.join(out, 'output') };
  expectTimeouts.set('', c.expect?.timeout);
  for (const p of projects ?? []) expectTimeouts.set(p.name ?? '', p.expect?.timeout ?? c.expect?.timeout);
  return {
    ...c, ...quick, use: off(c.use), forbidOnly: false, maxFailures: 0, workers: Number(process.env.HUONG_DRYRUN_WORKERS) || 4, globalTimeout: 540000, preserveOutput: 'never', reporter: [[__filename]],
    ...(projects?.length ? { projects: projects.map(({ dependencies, teardown, workers, ...p }) => ({ ...p, ...quick, use: off(p.use) })) } : {}),
  };
}
class Reporter {
  constructor() { this.tests = new Map(); this.errors = []; }
  onBegin(_, suite) {
    for (const t of suite.allTests()) {
      let project; for (let s = t.parent; s; s = s.parent) project = s.project?.() ?? project;
      const describes = []; for (let s = t.parent; s?.parent; s = s.parent) if (s.type === 'describe') describes.unshift(s.title);
      this.tests.set(t.id, { id: t.id, file: path.relative(root, t.location.file).split(path.sep).join('/'), line: t.location.line, column: t.location.column, describes, title: t.title, project: project?.name ?? '', tags: [...(t.tags ?? [])].sort(), status: 'not run' });
    }
  }
  onTestEnd(t, r) { const e = this.tests.get(t.id); if (e && r.retry === 0) { e.status = r.status; if (r.error?.message) e.error = hide(r.error.message.replace(/\u001b\[[0-9;]*m/g, '').split('\n').slice(0, 3).join(' ').slice(0, 400)); } }
  onError(e) { this.errors.push(hide((e.message ?? e.value ?? '').replace(/\u001b\[[0-9;]*m/g, '').split('\n').slice(0, 4).join(' ').slice(0, 600))); }
  onEnd() { fs.writeFileSync(path.join(out, 'tests.json'), JSON.stringify({ tests: [...this.tests.values()], errors: this.errors })); }
  printsToStdio() { return true; }
}
module.exports = { config, default: Reporter };
