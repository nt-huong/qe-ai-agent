#!/usr/bin/env node
'use strict';
/*
 * Records a flow with the Playwright recorder and saves its steps and locators.
 *
 *   node record_flow.js record --name login --url https://test.example.com
 *        [--testcase UI-LOGIN-001] [--login save|use] [--secret "Card number,Tax ID"]
 *        [--test-id data-qa] [--device "Pixel 7"] [--browser chrome|msedge|chromium]
 *        [--out qe-automation] [--overwrite]
 *   node record_flow.js save --name login [--out qe-automation]
 *
 * "record" opens the browser, waits until it is closed, hides secrets and writes a draft.
 * "save" applies the confirmed names and updates locators.md and flows/<name>.md.
 * Needs Node.js 20 or later. Playwright is installed once into ~/.huong-recorder.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const probe = require('./page_probe.js');
const { openLab, matchClicks, matchOthers, analyzeActions, VALUE } = require('./locator_lab.js');

// Pinned: the recorder is driven through parts of Playwright that are not a documented API.
const PLAYWRIGHT_VERSION = '1.66.1';
const TEST_IDS = 'data-testid,data-test-id,data-test,data-qa,data-cy';
const LOCATOR_HEADER = ['Element', 'Locator', 'Parameter', 'Found by', 'Quality', 'Used in'];
const TO_CONFIRM = 'To confirm';
const NUMBER = 'Check: contains a number that may change';
const FRAME_END = 'internal:control=enter-frame >> ';
const SECRET_FIELD = new RegExp(
  ['password', 'passcode', 'passphrase', 'passwd', '\\bpass\\b', '\\bpwd', '\\bpin\\b', '\\botp', 'one[ -]?time',
    'secret', 'token', '\\bcv[vc]\\b', 'security code', 'verification code', 'auth(entication)? code',
    'mật khẩu', 'mã xác (thực|nhận)', 'mã pin'].join('|'), 'i');
// Also as it can stand in a locator: with escaped dots, or cut off after the "@".
const EMAIL = /(?:[\p{L}\d_%+-]|\\?\.)+@(?:(?:[\p{L}\d-]+\\?\.)+\p{L}{2,}|(?![\p{L}\d]))/gu;
const SECRET_PARAM = /pass|pwd|token|secret|code|session|sid|auth|key|sig|state|nonce|ticket|saml/i;

class UserError extends Error {}

// ---------- Arguments ----------

function parseArgs(argv) {
  const options = { command: argv[0] };
  const flags = new Set(['overwrite']);
  const known = new Set(['name', 'url', 'testcase', 'login', 'secret', 'test-id', 'device', 'browser', 'out', 'overwrite']);
  for (let i = 1; i < argv.length; i++) {
    const key = argv[i].replace(/^--/, '');
    if (!argv[i].startsWith('--') || !known.has(key)) throw new UserError(`Unknown option: ${argv[i]}`);
    if (flags.has(key)) { options[key] = true; continue; }
    if (argv[i + 1] === undefined || argv[i + 1].startsWith('--')) throw new UserError(`${argv[i]} needs a value`);
    options[key] = argv[++i];
  }
  if (!options.name) throw new UserError('--name is required');
  options.name = slug(options.name);
  if (!options.name) throw new UserError('--name needs letters or numbers, for example voucher-apply');
  return options;
}

function slug(text) {
  return text.replace(/đ/gi, 'd').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

function pathsFor(options) {
  const root = path.resolve(options.out || 'qe-automation');
  return {
    root,
    locators: path.join(root, 'locators.md'),
    flow: path.join(root, 'flows', `${options.name}.md`),
    draft: path.join(root, '.recordings', `${options.name}.json`),
    names: path.join(root, '.recordings', `${options.name}.names.json`),
    auth: path.join(root, '.auth'),
  };
}

function makePrivateDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, '.gitignore'), '*\n');
}

// ---------- Playwright ----------

function loadPlaywright() {
  const home = path.join(os.homedir(), '.huong-recorder', `playwright-${PLAYWRIGHT_VERSION}`);
  const core = path.join(home, 'node_modules', 'playwright-core');
  if (!fs.existsSync(path.join(core, 'cli.js'))) {
    console.log(`Installing the Playwright recorder ${PLAYWRIGHT_VERSION} (first run only)...`);
    fs.mkdirSync(home, { recursive: true });
    fs.writeFileSync(path.join(home, 'package.json'), '{"private":true}\n');
    // npm is a .cmd file on Windows, which only starts through the shell. The command is fixed.
    const result = spawnSync(`npm install --no-audit --no-fund playwright-core@${PLAYWRIGHT_VERSION}`,
      { cwd: home, stdio: ['ignore', 'ignore', 'inherit'], shell: true });
    if (result.status !== 0) throw new UserError('Could not install playwright-core with npm. Check the network or npm registry settings.');
  }
  const { chromium, devices, selectors } = require(core);
  return { chromium, devices, selectors, iso: require(path.join(core, 'lib', 'coreBundle.js')).iso };
}

function checkDevice(device, devices) {
  if (!devices[device]) throw new UserError(`Unknown device "${device}". Try "Pixel 7" or "Galaxy S24".`);
  if (devices[device].defaultBrowserType !== 'chromium')
    throw new UserError(`"${device}" needs a separate Safari engine. Use an Android device, for example "Pixel 7".`);
}

// Everything stays in memory: typed passwords are never written to a file.
async function runRecorder(options, paths, playwright) {
  const { chromium, devices } = playwright;
  const channel = options.browser || (process.platform === 'win32' ? 'msedge' : 'chrome');
  const testIds = options['test-id'] || TEST_IDS;
  const contextOptions = options.device ? { ...devices[options.device] } : {};
  contextOptions.deviceScaleFactor = process.platform === 'darwin' ? 2 : 1;
  let authFile;
  if (options.login) {
    authFile = path.join(paths.auth, `${slug(new URL(options.url).host)}.json`);
    if (options.login === 'use') {
      if (!fs.existsSync(authFile)) throw new UserError('No saved login for this site. Record once with login=save first.');
      contextOptions.storageState = authFile;
    }
  }

  const launchOptions = { channel: channel === 'chromium' ? undefined : channel, executablePath: process.env.HUONG_RECORDER_EXECUTABLE || undefined };
  let browser;
  try {
    browser = await chromium.launch({ ...launchOptions, headless: false, handleSIGINT: false, handleSIGTERM: false });
  } catch (error) {
    throw new UserError(`The browser did not start.\n${error.message.split('\n').slice(0, 4).join('\n')}`);
  }
  const closed = new Promise(resolve => browser.once('disconnected', resolve));
  const context = await browser.newContext(contextOptions);
  context.setDefaultTimeout(0);
  context.setDefaultNavigationTimeout(0);
  await context._showRecorder({ language: 'playwright-test', mode: 'recording', launchOptions: {}, contextOptions: {},
    testIdAttributeName: testIds, handleSIGINT: false });
  const recorder = await findRecorder(context);
  if (!recorder) {
    await browser.close();
    throw new UserError(`This Playwright version does not have the expected recorder (${PLAYWRIGHT_VERSION}).`);
  }

  const actions = [];
  const visits = []; // pages opened while recording
  const probes = []; // what the page reported, with the time of each event
  const modes = [{ at: 0, mode: 'recording' }];
  recorder.on('modeChanged', mode => modes.push({ at: Date.now(), mode }));
  const binding = '__huongRecorder';
  const clicks = new Map(); // token -> pointer probe
  await context.exposeBinding(binding, ({ page }, data) => {
    if (data.kind === 'effect') {
      if (clicks.has(data.token)) clicks.get(data.token).changed = data.changed;
      return;
    }
    if (data.kind === 'clicked') {
      if (clicks.has(data.token)) clicks.get(data.token).clicked = true;
      return;
    }
    data.pageGuid = page._guid;
    if (data.kind === 'pointer') clicks.set(data.token, data);
    probes.push(data);
  });
  await context.addInitScript(probe, { binding, testIds: testIds.split(',') });
  collectActions(recorder, actions);

  let finishing;
  const finish = () => finishing = finishing || (async () => {
    if (options.login === 'save') {
      makePrivateDir(paths.auth);
      await context.storageState({ path: authFile }).then(() => console.log(`LOGIN SAVED: ${rel(authFile)}`),
        () => console.log('WARNING: the login could not be saved.'));
    }
    await browser.close();
  })();
  context.on('page', page => {
    page.on('dialog', () => {}); // leave dialogs to the user
    page.on('close', () => { if (!context.pages().length) finish().catch(() => {}); });
    page.on('framenavigated', frame => { if (frame === page.mainFrame()) notePage(page, visits); });
  });
  process.once('SIGINT', finish);
  process.once('SIGTERM', finish);

  const page = await context.newPage();
  console.log('RECORDING: use the browser as normal, then close it to finish.');
  await page.goto(options.url).catch(error => {
    if (!page.isClosed()) console.log(`WARNING: the page did not open correctly: ${error.message.split('\n')[0]}`);
  });
  await closed;
  if (finishing) await finishing.catch(() => {});
  const mode = at => modes.filter(item => item.at <= at).pop().mode;
  // With the text, visible or value button on, a press picks an element and is not a click.
  for (const item of probes) if (item.kind === 'pointer') item.checking = mode(item.at) !== 'recording';
  assignFields(actions, probes);
  console.log('CHECKING: testing the locators on copies of the pages you used...');
  let all = actions;
  let lab;
  try {
    lab = await openLab({ ...playwright, testIds, launchOptions });
    all = await matchClicks(lab, actions, probes.filter(item => item.kind === 'pointer'));
    await matchOthers(lab, all, probes);
    assignVisits(all, visits);
    await analyzeActions(lab, all);
  } catch (error) {
    console.log(`WARNING: the locators could not be tested, so check them yourself: ${error.message.split('\n')[0]}`);
    if (!all.some(action => action.pageAfter)) assignVisits(all, visits);
  } finally {
    if (lab) await lab.close();
    for (const item of probes) delete item.copy;
  }
  return all;
}

async function findRecorder(context) {
  const impl = context._connection && context._connection.toImpl && context._connection.toImpl(context);
  const symbol = impl && Object.getOwnPropertySymbols(impl).find(item => item.description === 'recorderSymbol');
  const recorder = symbol && await impl[symbol];
  return recorder && typeof recorder.on === 'function' ? recorder : null;
}

function collectActions(recorder, actions) {
  recorder.on('actionAdded', ({ pageGuid, action, signals }) => {
    const last = actions[actions.length - 1];
    const entry = { ...action, pageGuid, signals: [...(signals || [])] };
    if (last && action.name === 'fill' && last.name === 'fill' && last.pageGuid === pageGuid && last.selector === action.selector) {
      last.text = action.text; // the recorder reports a fill again for every key
      return;
    }
    entry.at = Date.now();
    actions.push(entry);
  });
  recorder.on('signalAdded', ({ pageGuid, signal }) => {
    const last = actions.filter(item => item.pageGuid === pageGuid).pop();
    if (last) last.signals.push(signal);
  });
}

// What the page says about a field: password, email and so on. The field can be one of the last
// few in use, because the reports arrive in any order. matchOthers finds the exact one later.
function assignFields(actions, probes) {
  const sorted = [...probes].sort((a, b) => a.at - b.at);
  for (const action of actions) {
    const before = sorted.filter(item => item.pageGuid === action.pageGuid && item.at <= action.at);
    action.nearFields = before.filter(item => ['pointer', 'focus'].includes(item.kind)).slice(-3);
    const key = action.name === 'press' && before.filter(item => item.kind === 'key').pop();
    if (key) action.at = key.at;
  }
}

async function notePage(page, visits) {
  const visit = { pageGuid: page._guid, at: Date.now(), url: page.url(), title: '' };
  visits.push(visit);
  await page.waitForLoadState('domcontentloaded').catch(() => {});
  visit.title = await page.title().catch(() => '');
}

// Which page each action led to. It helps to name the screens and the expected results.
function assignVisits(actions, visits) {
  for (const visit of visits) {
    const cause = actions.filter(item => item.pageGuid === visit.pageGuid && item.at <= visit.at).pop();
    if (!cause || !['click', 'press', 'check', 'uncheck', 'select'].includes(cause.name)) continue;
    cause.pageAfter = visit;
    cause.pagesAfter = [...(cause.pagesAfter || []), visit.url];
  }
}

// A link that opened another page than it points to: a redirect, or a click that is not in the recording.
function otherPage({ name, probe, pagesAfter }) {
  if (name !== 'click' || !probe || !probe.link || !pagesAfter) return '';
  const place = value => { const url = new URL(value); return url.origin + url.pathname.replace(/\/$/, ''); };
  return pagesAfter.some(url => place(url) === place(probe.link)) ? '' : probe.link;
}

// ---------- Cleaning ----------

function words(text) {
  return text.normalize('NFC').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ');
}

function lastPart(locator) {
  while (locator && locator.next) locator = locator.next;
  return locator;
}

// The words that name the element for a person: role name, label, text, test id or element id.
function readableName(locator) {
  let found = '';
  for (let part = locator; part; part = part.next) {
    const options = part.options || {};
    let name = '';
    if (part.kind === 'role') name = typeof options.name === 'string' ? options.name : '';
    else if (['label', 'text', 'placeholder', 'alt', 'title', 'test-id'].includes(part.kind)) name = typeof part.body === 'string' ? part.body : '';
    else if (part.kind === 'default') name = (/^#([A-Za-z][\w-]*)$/.exec(part.body) || [])[1] || (/\[name="?([\w-]+)"?\]/.exec(part.body) || [])[1] || '';
    else if (['first', 'last', 'nth', 'visible', 'filter-visible'].includes(part.kind)) continue;
    found = name;
  }
  return found.replace(/\s+/g, ' ').trim();
}

// The visible texts a locator depends on. Test IDs and CSS are not among them.
function literals(locator) {
  const found = [];
  for (let part = locator; part; part = part.next) {
    if (part.kind === 'role') found.push(part.options.name, part.options.description);
    else if (['text', 'label', 'placeholder', 'alt', 'title', 'has-text'].includes(part.kind)) found.push(part.body);
  }
  return found.filter(text => typeof text === 'string');
}

function rateLocator(locator, code) {
  let position = false;
  let layout = false;
  let elementId = false;
  let nearbyText = false;
  for (let part = locator; part; part = part.next) {
    if (['first', 'last', 'nth'].includes(part.kind)) position = true;
    if (part.kind === 'has-text') nearbyText = true;
    if (part.next && part.kind === 'default' && ['frame', 'has-text'].includes(part.next.kind)) continue;
    if (part.kind === 'default') {
      if (/^#[A-Za-z][\w-]*$|^\[id=/.test(part.body)) elementId = true;
      else if (!/^\[[\w-]+="[^"]+"\]$|^\w+\[name="[^"]+"\]$/.test(part.body)) layout = true;
    }
  }
  const last = lastPart(locator);
  if (layout) return 'Weak: depends on page layout';
  if (position) return 'Weak: depends on position in the page';
  if (code.includes('/^$/')) return 'Weak: element has no name';
  if (nearbyText) return 'Check: depends on nearby text';
  if (last.kind === 'role' && !(last.options || {}).name) return 'Weak: element has no name';
  if (literals(locator).some(text => /\d/.test(text)) || /\d{3,}/.test(code)) return NUMBER;
  if (last.kind === 'text') return 'Check: breaks if the text changes';
  if (elementId) return 'Check: uses the element id';
  return 'Good';
}

// Keeps the recorder's locator, unless it is weak and the page offered a better one.
function chooseLocator(action, iso) {
  const chosen = pickLocator(action, iso);
  if (chosen.quality.startsWith('Good') && !action.pattern && hasKnownWord(chosen.code, action.knownWords)) chosen.quality = 'Check: contains part of a value that may change';
  return chosen;
}

// "Holland Bovine" fits only one product when "Bovine Collagen 90 Tablets" is a recorded value.
function hasKnownWord(code, known = new Set()) {
  const texts = code.replace(/getByRole\('\w+'/g, '').replace(/\b(getBy\w+|locator|filter|hasText|name|exact|level|description|contentFrame)\b/g, '').toLowerCase();
  return texts.split(/[^\p{L}\p{M}]+/u).some(word => known.has(word)) || [...known].some(value => /[^\p{Script=Latin}\s\d]/u.test(value) && texts.includes(value));
}

function pickLocator(action, iso) {
  const parse = selector => JSON.parse(iso.asLocator('jsonl', selector));
  const locator = parse(action.selector);
  const code = iso.asLocator('javascript', action.selector);
  const quality = rateLocator(locator, code);
  if (action.fixed) return { selector: action.fixed.code, ...action.fixed };
  const own = { selector: action.selector, code, quality, foundBy: foundBy(locator) };
  if (action.aboutText && own.foundBy === 'Text') own.quality = 'Check: found by its own text';
  const numberInName = quality === NUMBER;
  if (!action.probe || action.differs || !(quality.startsWith('Weak') || numberInName)) return own;
  const last = lastPart(locator);
  if (last.kind === 'default' && /^[a-z][a-z0-9]*$/.test(last.body) && last.body !== action.probe.tag) return own;
  const better = action.probe.candidates.find(item => !numberInName || item.by === 'Attribute');
  if (!better) return own;
  const parts = [];
  if (better.testId) parts.push(`internal:testid=[data-testid=${JSON.stringify(better.testId)}s]`);
  if (better.css) parts.push(better.css);
  if (better.text) parts.push(`internal:has-text=${JSON.stringify(better.text)}i`);
  if (better.inner) parts.push(better.inner);
  const frame = action.selector.lastIndexOf(FRAME_END);
  const prefix = frame === -1 ? '' : action.selector.slice(0, frame) + FRAME_END;
  const selector = prefix + parts.join(' >> ');
  return { selector, code: iso.asLocator('javascript', selector), foundBy: better.by,
    quality: betterQuality(better) };
}

function betterQuality({ by, css, text }) {
  if (by === 'Attribute') return 'Good';
  if (by === 'Parent') return text ? 'Check: depends on nearby text' : 'Check: depends on the section around it';
  return css.startsWith('#') ? 'Check: uses the element id' : 'Check: uses a class name';
}

function foundBy(locator) {
  const names = { role: 'Role', text: 'Text', label: 'Label', placeholder: 'Placeholder', alt: 'Alt text', title: 'Title', 'test-id': 'Test ID' };
  let found = '';
  let count = 0;
  for (let part = locator; part; part = part.next) {
    if (part.next && part.next.kind === 'frame') continue;
    if (names[part.kind] || part.kind === 'default') {
      count++;
      found = names[part.kind] || (/^\w*\[(name|title)=/.test(part.body) ? 'Attribute' : 'CSS');
    }
  }
  return count > 1 ? 'Parent' : found;
}

function placeholder(name, used) {
  const base = slug(words(name)).replace(/-/g, '_').toUpperCase() || 'HIDDEN_VALUE';
  let result = base;
  for (let i = 2; used.has(result); i++) result = `${base}_${i}`;
  used.add(result);
  return `{{${result}}}`;
}

function cleanUrl(value) {
  let url;
  try { url = new URL(value); } catch { return { origin: '', path: value }; }
  if (!/^https?:$/.test(url.protocol)) return { origin: '', path: value };
  for (const key of [...url.searchParams.keys()])
    if (SECRET_PARAM.test(key) || personalShape(url.searchParams.get(key))) url.searchParams.set(key, 'HIDDEN');
  if (/[=]/.test(url.hash)) url.hash = '';
  return { origin: url.origin, path: url.pathname + url.search + url.hash };
}

function describeAction(action) {
  switch (action.name) {
    case 'navigate': return ['Open', action.url];
    case 'click': {
      const label = action.clickCount === 2 ? 'Double click' : action.button === 'right' ? 'Right click' : 'Click';
      const keys = modifierKeys(action.modifiers);
      return [keys.length ? `${label} with ${keys.join('+')}` : label, ''];
    }
    case 'hover': return ['Hover', ''];
    case 'check': return ['Check', ''];
    case 'uncheck': return ['Uncheck', ''];
    case 'fill': return ['Fill', action.text];
    case 'press': return ['Press', [...modifierKeys(action.modifiers), action.key].join('+')];
    case 'select': return ['Select', action.options.join(', ')];
    case 'setInputFiles': return ['Upload', action.files.join(', ')];
    case 'assertVisible': return ['Expect visible', ''];
    case 'assertText': return [action.substring ? 'Expect to contain text' : 'Expect text', action.text];
    case 'assertValue': return [action.value ? 'Expect value' : 'Expect empty', action.value || ''];
    case 'assertChecked': return [action.checked ? 'Expect checked' : 'Expect not checked', ''];
    case 'assertSnapshot': return ['Expect structure', action.ariaSnapshot || ''];
    default: return [action.name, ''];
  }
}

function modifierKeys(modifiers = 0) {
  return [[1, 'Alt'], [2 | 4, 'ControlOrMeta'], [8, 'Shift']].filter(([bit]) => modifiers & bit).map(([, key]) => key);
}

function describeSignals(signals = []) {
  const notes = { popup: 'opens a new tab', download: 'starts a download', dialog: 'shows a browser dialog' };
  return signals.map(signal => notes[signal.name]).filter(Boolean);
}

function dropFocusClicks(actions) {
  return actions.filter((action, i) => {
    const next = actions[i + 1];
    if (!next || action.name !== 'click' || action.selector !== next.selector || action.pageGuid !== next.pageGuid) return true;
    if (describeSignals(action.signals).length) return true;
    const focusOnly = next.name === 'fill' || next.name === 'select';
    const firstOfDouble = next.name === 'click' && action.clickCount === 1 && next.clickCount === 2;
    return !(focusOnly || firstOfDouble);
  });
}

function buildDraft(actions, options, iso) {
  const extraSecrets = (options.secret || '').split(',').map(item => words(item).trim().toLowerCase()).filter(Boolean);
  const isSecret = name => SECRET_FIELD.test(words(name)) || extraSecrets.some(item => words(name).toLowerCase().includes(item));
  const read = action => readableName(JSON.parse(iso.asLocator('jsonl', action.selector)));
  const hidden = new Map(); // secret value -> placeholder
  const usedNames = new Set();
  const pages = new Map();
  const elements = {};
  const idBySelector = new Map();
  const steps = [];
  const baseUrl = new URL(options.url).origin;

  const kept = dropFocusClicks(actions.filter(action =>
    !['openPage', 'closePage'].includes(action.name) && !(action.name === 'navigate' && action.url === 'about:blank')));

  // Collect every secret first, so a value is also hidden in steps before its password field.
  for (const action of kept) {
    const value = action.name === 'fill' ? action.text : action.name === 'assertValue' ? action.value : '';
    if (!value || hidden.has(value)) continue;
    const name = read(action);
    const fields = action.probe ? [action.probe] : action.nearFields || [];
    // A field without a readable name could be a password field.
    const secret = !name || isSecret(name) || fields.some(field => field.password);
    const personal = (action.probe && action.probe.personal) || personalShape(value);
    if (secret || personal) hidden.set(value, placeholder(name || personal, usedNames));
  }
  const hide = text => {
    if (hidden.has(text)) return hidden.get(text);
    for (const [value, mask] of hidden) if (value.length >= 6) text = text.split(value).join(mask);
    return text.replace(EMAIL, found => {
      const email = found.replace(/\\/g, '');
      const known = [...hidden.keys()].find(value => value.startsWith(email));
      if (!known) hidden.set(email, placeholder('email', usedNames));
      return hidden.get(known || email);
    });
  };
  const addElement = (key, element) => {
    if (!idBySelector.has(key)) {
      idBySelector.set(key, `E${idBySelector.size + 1}`);
      elements[idBySelector.get(key)] = element;
    }
    return idBySelector.get(key);
  };
  const describeElement = (name, { code, foundBy: by, quality }) => {
    const safeCode = hide(code);
    return { name: hide(name), locator: safeCode, foundBy: by, quality: safeCode === code ? quality : 'Weak: contained a hidden value' };
  };

  for (const action of kept) {
    if (!pages.has(action.pageGuid)) pages.set(action.pageGuid, pages.size + 1);
    const [label, rawValue] = action.choices ? ['Expect to contain text', ''] : describeAction(action);
    const step = { n: steps.length + 1, action: label, value: hide(rawValue) };
    if (action.name === 'navigate') {
      const url = cleanUrl(action.url);
      step.value = hide(url.origin === baseUrl ? url.path : url.origin + url.path);
    }
    if (action.choices) Object.assign(step, { kind: 'choose', texts: action.choices.map(hide) });
    else if (action.missed) Object.assign(step, { kind: 'ask', ...(action.probe.text ? { text: hide(action.probe.text) } : {}), why: 'the recorder missed this click' });
    else if (action.unsure) Object.assign(step, { kind: 'which', why: 'the recorder and the page report different elements' });
    else if (action.textCheck) Object.assign(step, textCheck(action, hide));
    if (action.selector) {
      const chosen = chooseLocator(action, iso);
      // The same fixed locator with another value is another element, for example the price of a second product.
      const key = `${chosen.code}|${action.pattern ? action.pattern.code + action.pattern.value : ''}`;
      const element = describeElement(read(action), chosen);
      const { pattern } = action;
      if (pattern && hide(pattern.code) === pattern.code)
        element.pattern = { locator: pattern.code, value: hide(pattern.value), tested: pattern.tested, foundBy: pattern.foundBy };
      step.element = addElement(key, element);
      if (action.unsure) {
        const recorded = { selector: action.recorderSelector };
        step.recorderElement = addElement(`${recorded.selector}|recorder`, describeElement(read(recorded), chooseLocator(recorded, iso)));
      }
    }
    const tab = pages.get(action.pageGuid);
    if (tab > 1) step.tab = tab;
    const notes = describeSignals(action.signals);
    if (notes.length) step.note = notes.join(', ');
    const signal = (action.signals || []).find(item => item.name === 'expect' && item.selector);
    if (signal) step.headingAfter = hide(iso.asLocator('javascript', signal.selector));
    if (action.pageAfter) {
      const url = cleanUrl(action.pageAfter.url);
      step.pageAfter = hide(`${url.origin === baseUrl ? url.path : url.origin + url.path} "${action.pageAfter.title}"`);
    }
    const link = otherPage(action);
    if (link) {
      const url = cleanUrl(link);
      step.linkTo = hide(url.origin === baseUrl ? url.path : url.origin + url.path);
    }
    const before = steps[steps.length - 1];
    // Clicking the same text again checks nothing new.
    if (before && step.kind && step.kind === before.kind && step.element === before.element && step.text === before.text) continue;
    steps.push(step);
  }
  const needed = [...hidden.values()].filter(mask => steps.some(step => [step.value, step.text, ...(step.texts || [])].join(' ').includes(mask)));
  return { flow: options.name, testcase: options.testcase || '', baseUrl, device: options.device || '',
    login: options.login === 'use' ? 'saved login' : '', recorded: today(), hidden: needed, steps, elements };
}

// Values that are private whatever the field is called.
function personalShape(value) {
  if (value.match(EMAIL)) return 'email';
  const digits = value.replace(/[\s().-]/g, '');
  if (/^(\+|00)\d{8,15}$/.test(digits)) return 'phone';
  return /^\d{13,19}$/.test(digits) && passesCardCheck(digits) ? 'card number' : '';
}

// The check digit that every payment card number has.
function passesCardCheck(digits) {
  const sum = [...digits].reverse().reduce((total, digit, i) => {
    const value = Number(digit) * (i % 2 ? 2 : 1);
    return total + (value > 9 ? value - 9 : value);
  }, 0);
  return sum % 10 === 0;
}

// A click on plain text that changed nothing is a check of that text. In doubt, the user decides.
function textCheck({ probe: { clickable, text, changed }, signals }, hide) {
  if (describeSignals(signals).length) return {};
  if (!text) return { kind: 'ask', why: 'clicked beside the text or on an empty area' };
  if (clickable === 'no' && !changed) return { kind: 'check', text: hide(text) };
  return { kind: 'ask', text: hide(text), why: changed ? 'plain text, but the page changed' : 'looks clickable, but nothing changed' };
}

function today() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

// ---------- locators.md ----------

function cell(text) {
  return String(text).replace(/\s+/g, ' ').trim().replace(/\|/g, '\\|');
}

function codeCell(code) {
  return code.includes('`') ? `\`\` ${cell(code)} \`\`` : `\`${cell(code)}\``;
}

function splitRow(line) {
  return line.trim().replace(/^\|/, '').replace(/(?<!\\)\|$/, '').split(/(?<!\\)\|/)
    .map(item => item.trim().replace(/\\\|/g, '|'));
}

function readLocators(file) {
  if (!fs.existsSync(file)) return [];
  const screens = [];
  fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).forEach((line, index) => {
    const heading = /^##\s+(.+?)\s*$/.exec(line);
    if (heading) { screens.push({ name: heading[1], rows: [], notes: [] }); return; }
    const screen = screens[screens.length - 1];
    if (!screen || !line.trim()) return;
    if (!line.trim().startsWith('|')) { screen.notes.push(line); return; }
    const cells = splitRow(line);
    if (cells.every(item => /^:?-+:?$/.test(item)) || cells.join('|') === LOCATOR_HEADER.join('|')) return;
    // Files written before the "Parameter" and "Found by" columns.
    if (/^Element\|Locator\|(Found by\|)?Quality\|Used in$/.test(cells.join('|'))) { screen.missing = LOCATOR_HEADER.length - cells.length; return; }
    if (screen.missing) cells.splice(2, 0, ...Array(screen.missing).fill(''));
    if (cells.length !== LOCATOR_HEADER.length)
      throw new UserError(`${path.basename(file)} line ${index + 1}: expected the columns ${LOCATOR_HEADER.join(', ')}`);
    screen.rows.push({ name: cells[0], locator: cells[1].replace(/^`+\s?|\s?`+$/g, ''), parameter: cells[2] === '-' ? '' : cells[2], foundBy: cells[3], quality: cells[4],
      flows: cells[5].split(',').map(item => item.trim()).filter(item => item && item !== '-') });
  });
  return screens;
}

function writeLocators(file, screens) {
  const out = ['# Locators', '', 'Updated by /record-flow. You can edit names, locators and quality here. Keep the six columns.', ''];
  for (const screen of screens) {
    out.push(`## ${screen.name}`, '', ...screen.notes, ...(screen.notes.length ? [''] : []));
    out.push(`| ${LOCATOR_HEADER.join(' | ')} |`, '| --- | --- | --- | --- | --- | --- |');
    for (const row of screen.rows)
      out.push(`| ${cell(row.name)} | ${codeCell(row.locator)} | ${cell(row.parameter || '-')} | ${cell(row.foundBy || '-')} | ${cell(row.quality)} | ${row.flows.join(', ') || '-'} |`);
    out.push('');
  }
  writeFile(file, out.join('\n'));
}

function writeFile(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, text);
  fs.renameSync(`${file}.tmp`, file);
}

const RESERVED = /^(page|name|description|exact|level|has|hasText|filter|locator|nth|getBy\w+|contentFrame|true|false|null|new|this|class|default|delete|function|return|var|let|const|in|of|if|for|do|case|switch|enum|import|export|void|with|typeof|undefined)$/;

const parameterName = ({ parameter }) => (/^[A-Za-z]\w*/.exec(parameter || '') || [''])[0];

// The locator with its parameter name taken out, so that two names for one pattern still match.
function withoutName(row) {
  const name = parameterName(row);
  return name ? row.locator.replace(new RegExp(`(?<![\\w'"])${name}(?![\\w'"])`, 'g'), VALUE) : row.locator;
}

const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();

// ---------- Commands ----------

async function record(options) {
  if (!options.url) throw new UserError('--url is required');
  let url;
  try { url = new URL(options.url); } catch { /* reported below */ }
  if (!url || !/^https?:$/.test(url.protocol)) throw new UserError('--url must start with http:// or https://');
  if (options.login && !['save', 'use'].includes(options.login)) throw new UserError('--login must be save or use');
  if (options.browser && !['chrome', 'msedge', 'chromium'].includes(options.browser)) throw new UserError('--browser must be chrome, msedge or chromium');
  const paths = pathsFor(options);
  if (fs.existsSync(paths.flow) && !options.overwrite)
    throw new UserError(`EXISTS: the flow "${options.name}" is already saved. Use another name, or --overwrite to record it again.`);
  readLocators(paths.locators); // stop before recording if the file cannot be read

  const playwright = loadPlaywright();
  if (options.device) checkDevice(options.device, playwright.devices);
  const actions = await runRecorder(options, paths, playwright);
  const draft = buildDraft(actions, options, playwright.iso);
  if (!Object.keys(draft.elements).length) throw new UserError('No actions were recorded.');

  const known = readLocators(paths.locators);
  for (const element of Object.values(draft.elements)) {
    const matches = known.flatMap(screen => screen.rows
      .filter(row => row.locator === element.locator || (element.pattern && withoutName(row) === element.pattern.locator))
      .map(row => ({ screen: screen.name, name: row.name, ...(row.parameter ? { parameter: row.parameter } : {}) })));
    if (matches.length) element.known = matches;
  }
  makePrivateDir(path.dirname(paths.draft));
  writeFile(paths.draft, compactJson(draft));
  const names = {
    screens: [{ name: '', from: 1, to: draft.steps.length }],
    elements: Object.fromEntries(Object.entries(draft.elements).map(([id, item]) => [id, item.known ? item.known[0].name : /\d/.test(item.name) ? '' : item.name])),
    // Reusable locators: the name of the changing value, or "" to keep the locator fixed.
    parameters: Object.fromEntries(Object.entries(draft.elements).filter(([, item]) => item.pattern)
      .map(([id, item]) => [id, item.known ? parameterName(item.known[0]) : ''])),
    // "check", "click" or "skip". For two different elements: "page", "recorder" or "skip".
    clicks: Object.fromEntries(draft.steps.filter(step => step.kind && step.kind !== 'choose').map(step => [step.n, step.kind === 'check' ? 'check' : ''])),
    // The text to check in a large block, a list of texts, or "skip".
    texts: Object.fromEntries(draft.steps.filter(step => step.kind === 'choose').map(step => [step.n, ''])),
    replace: [],
    title: '',
    summary: [{ from: 1, to: draft.steps.length, step: '', expected: '', source: '' }],
  };
  writeFile(paths.names, compactJson(names));
  const count = word => Object.values(draft.elements).filter(item => item.quality.startsWith(word)).length;
  console.log(`DRAFT: ${rel(paths.draft)}\nNAMES: ${rel(paths.names)}`);
  console.log(`STEPS: ${draft.steps.length}  ELEMENTS: ${Object.keys(draft.elements).length}  WEAK: ${count('Weak')}  CHECK: ${count('Check')}  HIDDEN VALUES: ${draft.hidden.length}`);
  console.log(`REUSABLE: ${Object.values(draft.elements).filter(item => item.pattern).length}  TEXT CHECKS: ${draft.steps.filter(step => step.kind === 'check').length}  TO ASK: ${draft.steps.filter(step => step.kind && step.kind !== 'check').length}`);
}

// One line per step and element, so the agent reads as little as possible.
function compactJson(object) {
  const inner = value => {
    if (Array.isArray(value) && value.some(item => typeof item === 'object'))
      return `[\n${value.map(item => '  ' + JSON.stringify(item)).join(',\n')}\n ]`;
    if (value && typeof value === 'object' && !Array.isArray(value))
      return `{\n${Object.entries(value).map(([key, item]) => `  ${JSON.stringify(key)}: ${JSON.stringify(item)}`).join(',\n')}\n }`;
    return JSON.stringify(value);
  };
  return `{\n${Object.entries(object).map(([key, value]) => ` ${JSON.stringify(key)}: ${inner(value)}`).join(',\n')}\n}\n`;
}

function rel(file) {
  return path.relative(process.cwd(), file) || file;
}

function readJson(file) {
  if (!fs.existsSync(file)) throw new UserError(`${rel(file)} not found. Record the flow first.`);
  try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch (error) { throw new UserError(`${rel(file)} is not valid JSON: ${error.message}`); }
}

function patternQuality(locator, tested) {
  if (tested === 1) return 'Check: tested with one value';
  const depends = /\.nth\(/.test(locator) ? 'column order' : /locator\('[^']*\.[A-Za-z]/.test(locator) ? 'a class name' : '';
  return depends ? `Check: depends on ${depends}, tested with ${tested} values` : `Good: tested with ${tested} values`;
}

// Turn the confirmed answers into the final steps and elements.
function applyAnswers(draft, names) {
  const problems = [];
  for (const step of draft.steps) {
    if (!step.kind) continue;
    if (step.kind === 'choose') {
      const texts = [(names.texts || {})[step.n]].flat().filter(Boolean);
      const wrong = texts.find(text => text !== 'skip' && !step.texts.includes(text));
      if (!texts.length || wrong) problems.push(`step ${step.n} (a large block was checked): ${wrong ? `"${wrong}" is not one of its texts` : 'say which text matters, or skip'}`);
      if (texts.includes('skip')) step.skipped = true;
      else step.values = texts;
      continue;
    }
    const answer = (names.clicks || {})[step.n];
    const allowed = step.kind === 'which' ? ['page', 'recorder', 'skip'] : ['check', 'click', 'skip'];
    if (!allowed.includes(answer)) problems.push(`step ${step.n} (${step.why || step.text}): say ${allowed.slice(0, 2).join(', ')} or skip`);
    if (answer === 'check' && step.text) Object.assign(step, { action: 'Expect text', value: step.text });
    if (answer === 'check' && !step.text) step.action = 'Expect visible';
    if (answer === 'recorder') step.element = step.recorderElement;
    if (answer === 'skip') step.skipped = true;
  }
  for (const [id, element] of Object.entries(draft.elements)) {
    const name = element.pattern && (names.parameters || {})[id];
    if (!name) continue;
    const { locator, value, tested, foundBy: by } = element.pattern;
    Object.assign(element, { template: locator, locator: locator.split(VALUE).join(name), value: `${name} = "${value}"`, parameter: `${name}, for example "${value}"`,
      foundBy: by, quality: patternQuality(locator, tested) });
  }
  return problems;
}

function checkNames(draft, names) {
  const problems = applyAnswers(draft, names);
  const screenOf = new Map();
  for (const screen of names.screens || []) {
    if (!screen.name || !screen.name.trim()) problems.push(`screen for steps ${screen.from}-${screen.to} has no name`);
    for (let n = screen.from; n <= screen.to; n++) {
      if (screenOf.has(n)) problems.push(`step ${n} is in two screens`);
      screenOf.set(n, (screen.name || '').replace(/\s+/g, ' ').trim());
    }
  }
  for (const step of draft.steps) if (!screenOf.has(step.n)) problems.push(`step ${step.n} has no screen`);
  const inUse = new Set(draft.steps.filter(step => !step.skipped).map(step => step.element));
  for (const id of Object.keys(draft.elements).filter(item => inUse.has(item)))
    if (!((names.elements || {})[id] || '').trim()) problems.push(`${id} (${draft.elements[id].locator}) has no name`);
  for (const [id, name] of Object.entries(names.parameters || {}))
    if (name && !/^[a-z][A-Za-z0-9]*$/.test(name)) problems.push(`parameter "${name}" for ${id} must look like productName`);
    else if (RESERVED.test(name)) problems.push(`parameter "${name}" for ${id} is a word used in Playwright or JavaScript, so choose a longer name`);
  checkSummary(draft, names, problems);
  if (problems.length) throw new UserError(`NAMES: ${problems.join('\nNAMES: ')}`);
  return screenOf;
}

// Expected results must come from the recording or the user, so each one names its source.
function checkSummary(draft, names, problems) {
  if (!(names.title || '').trim()) problems.push('title is empty');
  let next = 1;
  for (const item of names.summary || []) {
    const range = `summary for steps ${item.from}-${item.to}`;
    if (item.from !== next || !(item.to >= item.from) || item.to > draft.steps.length) problems.push(`${range} does not continue from step ${next}`);
    next = item.to + 1;
    if (!(item.step || '').trim()) problems.push(`${range} has no step text`);
    const steps = draft.steps.filter(step => step.n >= item.from && step.n <= item.to && !step.skipped);
    if (!steps.length && item.source !== 'none') problems.push(`${range}: all of these steps are skipped, so add them to another range`);
    const checked = steps.some(step => step.action.startsWith('Expect'));
    const seen = steps.some(step => step.action === 'Open' || step.headingAfter || step.pageAfter || step.note);
    if (!['check', 'recording', 'user', 'none'].includes(item.source)) problems.push(`${range}: source must be check, recording, user or none`);
    if (item.source === 'check' && !checked) problems.push(`${range}: no check was recorded in these steps`);
    if (item.source === 'recording' && !seen) problems.push(`${range}: the recording shows no result for these steps`);
    if (item.source !== 'none' && !(item.expected || '').trim()) problems.push(`${range} has no expected result`);
  }
  if (next !== draft.steps.length + 1) problems.push(`summary stops before step ${next}`);
}

function summaryLines(names) {
  const out = [`**${cell(names.title)}**`, '', '| Test step | Expected result |', '| --- | --- |'];
  names.summary.forEach((item, i) => out.push(`| ${i + 1}. ${cell(item.step)} | ${item.source === 'none' ? TO_CONFIRM : cell(item.expected)} |`));
  const numbers = source => names.summary.map((item, i) => item.source === source ? i + 1 : 0).filter(Boolean).join(', ');
  if (numbers('recording')) out.push('', `Taken from what the app did while recording, so check against the requirement: step ${numbers('recording')}.`);
  if (numbers('none')) out.push('', `${TO_CONFIRM}: step ${numbers('none')}.`);
  return out;
}

function save(options) {
  const paths = pathsFor(options);
  const draft = readJson(paths.draft);
  const names = readJson(paths.names);
  const screenOf = checkNames(draft, names);
  const replace = new Set(names.replace || []);
  const screens = readLocators(paths.locators);
  const conflicts = [];
  const stats = { added: 0, reused: 0, replaced: 0 };
  const finalName = new Map(); // "screen|element id" -> element name in the locator file
  const savedScreen = new Map(); // confirmed screen name -> name in the locator file

  for (const screen of screens) for (const row of screen.rows) row.flows = row.flows.filter(flow => flow !== draft.flow);
  for (const step of draft.steps) {
    if (!step.element || step.skipped) continue;
    const screenName = screenOf.get(step.n);
    const key = `${screenName}|${step.element}`;
    if (finalName.has(key)) continue;
    const element = draft.elements[step.element];
    const name = names.elements[step.element].replace(/\s+/g, ' ').trim();
    let screen = screens.find(item => same(item.name, screenName));
    if (!screen) { screen = { name: screenName, rows: [], notes: [] }; screens.push(screen); }
    savedScreen.set(screenName, screen.name);
    const byLocator = screen.rows.find(row => row.locator === element.locator
      || (element.template && withoutName(row) === element.template && (same(row.name, name) || parameterName(row) === parameterName(element))));
    const byName = screen.rows.find(row => same(row.name, name));
    let row = byLocator;
    if (row) {
      if (element.value && row.parameter) element.value = element.value.replace(/^\w+/, parameterName(row));
      if (!row.foundBy) row.foundBy = element.foundBy;
      stats.reused++; // keeps its saved name, because other flows refer to it
    } else if (byName) {
      const recordedNow = byName.flows.includes(draft.flow);
      if (recordedNow || !replace.has(step.element)) {
        conflicts.push(`CONFLICT ${step.element}: "${name}" on ${screen.name}\n  ${recordedNow ? 'also recorded as' : 'saved'}: ${byName.locator}\n  new: ${element.locator}`);
        continue;
      }
      row = byName;
      Object.assign(row, { locator: element.locator, parameter: element.parameter, foundBy: element.foundBy, quality: element.quality });
      stats.replaced++;
    } else {
      row = { name, locator: element.locator, parameter: element.parameter, foundBy: element.foundBy, quality: element.quality, flows: [] };
      screen.rows.push(row);
      stats.added++;
    }
    if (!row.flows.includes(draft.flow)) row.flows.push(draft.flow);
    finalName.set(key, row.name);
  }
  if (conflicts.length) throw new UserError(conflicts.join('\n'));

  const out = [`# Flow: ${draft.flow}`, ''];
  if (draft.testcase) out.push(`- Test case: ${cell(draft.testcase)}`);
  out.push(`- Base URL: ${draft.baseUrl}`, `- Recorded: ${draft.recorded}`);
  if (draft.device) out.push(`- Device: ${cell(draft.device)}`);
  if (draft.login) out.push(`- Starts with: ${draft.login}`);
  if (draft.hidden.length) out.push(`- Hidden values to provide: ${draft.hidden.map(item => `\`${item}\``).join(', ')}`);
  out.push('- Locators: [locators.md](../locators.md)', '', '## Test steps', '', ...summaryLines(names), '', '## Recorded steps', '', '| Step | Screen | Action | Element | Value |', '| --- | --- | --- | --- | --- |');
  let number = 0;
  for (const step of draft.steps) {
    if (step.skipped) continue;
    const screen = screenOf.get(step.n);
    const notes = [step.tab ? `tab ${step.tab}` : '', step.note || ''].filter(Boolean).join(', ');
    const element = step.element ? [finalName.get(`${screen}|${step.element}`), draft.elements[step.element].value].filter(Boolean).join(', ') : '';
    for (const value of step.values || [step.value])
      out.push(`| ${++number} | ${cell(savedScreen.get(screen) || screen)} | ${step.action}${notes ? ` (${notes})` : ''} | ${cell(element)} | ${value ? codeCell(value) : ''} |`);
  }
  writeLocators(paths.locators, screens);
  writeFile(paths.flow, out.join('\n') + '\n');
  fs.rmSync(paths.draft, { force: true });
  fs.rmSync(paths.names, { force: true });
  console.log(`SAVED: ${rel(paths.flow)}\nSAVED: ${rel(paths.locators)}`);
  console.log(`ELEMENTS: ${stats.added} added, ${stats.reused} already known, ${stats.replaced} replaced`);
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.command === 'record') await record(options);
  else if (options.command === 'save') save(options);
  else throw new UserError('Use "record" or "save".');
}

if (require.main === module) {
  main().catch(error => {
    console.error(error instanceof UserError ? `ERROR: ${error.message}` : error);
    process.exitCode = 1;
  });
}

module.exports = { buildDraft, readLocators };
