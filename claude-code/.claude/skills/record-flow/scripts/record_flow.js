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
const { spawn, spawnSync } = require('child_process');

// Pinned: the recorder format read below is not a documented Playwright API.
const PLAYWRIGHT_VERSION = '1.66.1';
const TEMP_PREFIX = 'huong-recorder-';
const LOCATOR_HEADER = ['Element', 'Locator', 'Quality', 'Used in'];
const SECRET_FIELD = new RegExp(
  ['password', 'passcode', 'passphrase', 'passwd', '\\bpass\\b', '\\bpwd', '\\bpin\\b', '\\botp', 'one[ -]?time',
    'secret', 'token', '\\bcv[vc]\\b', 'security code', 'verification code', 'auth(entication)? code',
    'mật khẩu', 'mã xác (thực|nhận)', 'mã pin'].join('|'), 'i');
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
    // npm is a .cmd file on Windows, which only starts through the shell. All arguments are fixed.
    const result = spawnSync('npm', ['install', '--no-audit', '--no-fund', `playwright-core@${PLAYWRIGHT_VERSION}`],
      { cwd: home, stdio: ['ignore', 'ignore', 'inherit'], shell: process.platform === 'win32' });
    if (result.status !== 0) throw new UserError('Could not install playwright-core with npm. Check the network or npm registry settings.');
  }
  return {
    cli: path.join(core, 'cli.js'),
    iso: require(path.join(core, 'lib', 'coreBundle.js')).iso,
    devices: require(core).devices,
  };
}

function checkDevice(device, devices) {
  if (!devices[device]) throw new UserError(`Unknown device "${device}". Try "Pixel 7" or "Galaxy S24".`);
  if (devices[device].defaultBrowserType !== 'chromium')
    throw new UserError(`"${device}" needs a separate Safari engine. Use an Android device, for example "Pixel 7".`);
}

async function runRecorder(options, paths, playwright) {
  const browser = options.browser || (process.platform === 'win32' ? 'msedge' : 'chrome');
  const args = [playwright.cli, 'codegen', '--target=jsonl'];
  if (browser !== 'chromium') args.push(`--channel=${browser}`);
  if (options['test-id']) args.push(`--test-id-attribute=${options['test-id']}`);
  if (options.device) args.push(`--device=${options.device}`);
  if (options.login) {
    const authFile = path.join(paths.auth, `${slug(new URL(options.url).host)}.json`);
    if (options.login === 'use' && !fs.existsSync(authFile))
      throw new UserError('No saved login for this site. Record once with login=save first.');
    makePrivateDir(paths.auth);
    args.push(options.login === 'use' ? `--load-storage=${authFile}` : `--save-storage=${authFile}`);
  }
  removeOldTempDirs();
  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), `${TEMP_PREFIX}${process.pid}-`));
  const raw = path.join(tempDir, 'raw.jsonl');
  args.push('-o', raw, options.url);
  try {
    const child = spawn(process.execPath, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let errors = '';
    child.stderr.on('data', data => { errors += data; });
    const stop = () => child.kill();
    process.once('SIGINT', stop);
    process.once('SIGTERM', stop);
    console.log('RECORDING: use the browser as normal, then close it to finish.');
    await new Promise((resolve, reject) => { child.once('error', reject); child.once('close', resolve); });
    if (!fs.existsSync(raw))
      throw new UserError(`The recorder did not start or saved nothing.\n${errors.trim().split('\n').slice(0, 8).join('\n')}`);
    return fs.readFileSync(raw, 'utf8');
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

// The raw recording holds typed passwords, so clear what a killed run left behind.
function removeOldTempDirs() {
  for (const entry of fs.readdirSync(os.tmpdir())) {
    const pid = entry.startsWith(TEMP_PREFIX) && Number(entry.slice(TEMP_PREFIX.length).split('-')[0]);
    if (!pid || isRunning(pid)) continue;
    fs.rmSync(path.join(os.tmpdir(), entry), { recursive: true, force: true });
  }
}

function isRunning(pid) {
  try { process.kill(pid, 0); return true; } catch (error) { return error.code === 'EPERM'; }
}

// ---------- Cleaning ----------

function parseRecording(text) {
  const unknown = new UserError(`The Playwright recorder format is not the expected one (${PLAYWRIGHT_VERSION}).`);
  let lines;
  try {
    lines = text.split('\n').filter(line => line.trim()).map(line => JSON.parse(line));
  } catch { throw unknown; }
  if (!lines.length || !lines[0].browserName || lines.slice(1).some(line => !line.name)) throw unknown;
  return lines.slice(1);
}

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

function rateLocator(locator, code) {
  let position = false;
  let layout = false;
  let elementId = false;
  let nearbyText = false;
  for (let part = locator; part; part = part.next) {
    if (['first', 'last', 'nth'].includes(part.kind)) position = true;
    if (part.kind === 'has-text') nearbyText = true;
    if (part.kind === 'default' && part.next && part.next.kind === 'frame') continue;
    if (part.kind === 'default') {
      if (/^#[A-Za-z][\w-]*$/.test(part.body)) elementId = true;
      else if (!/^\[[\w-]+="[^"]+"\]$|^\w+\[name="[^"]+"\]$/.test(part.body)) layout = true;
    }
  }
  const last = lastPart(locator);
  if (layout) return 'Weak: depends on page layout';
  if (position) return 'Weak: depends on position in the page';
  if (nearbyText) return 'Check: depends on nearby text';
  if (last.kind === 'role' && !(last.options || {}).name) return 'Weak: element has no name';
  if (/\d{3,}|\(\d+\)/.test(code)) return 'Check: contains a number that may change';
  if (last.kind === 'text') return 'Check: breaks if the text changes';
  if (elementId) return 'Check: uses the element id';
  return 'Good';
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
    if (SECRET_PARAM.test(key)) url.searchParams.set(key, 'HIDDEN');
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
  const hidden = new Map(); // secret value -> placeholder
  const usedNames = new Set();
  const pages = new Map();
  const elements = {};
  const idBySelector = new Map();
  const steps = [];
  let baseUrl = new URL(options.url).origin;

  const kept = dropFocusClicks(actions.filter(action =>
    !['openPage', 'closePage'].includes(action.name) && !(action.name === 'navigate' && action.url === 'about:blank')));

  // Collect every secret first, so a value is also hidden in steps before its password field.
  for (const action of kept) {
    const value = action.name === 'fill' ? action.text : action.name === 'assertValue' ? action.value : '';
    if (!value || hidden.has(value)) continue;
    const name = readableName(action.locator);
    // A field without a readable name could be a password field.
    if (!name || isSecret(name)) hidden.set(value, placeholder(name, usedNames));
  }
  const hide = text => {
    if (hidden.has(text)) return hidden.get(text);
    for (const [value, mask] of hidden) if (value.length >= 6) text = text.split(value).join(mask);
    return text;
  };

  for (const action of kept) {
    if (!pages.has(action.pageGuid)) pages.set(action.pageGuid, pages.size + 1);
    const [label, rawValue] = describeAction(action);
    const step = { n: steps.length + 1, action: label, value: hide(rawValue) };
    if (action.name === 'navigate') {
      const url = cleanUrl(action.url);
      step.value = hide(url.origin === baseUrl ? url.path : url.origin + url.path);
    }
    if (action.selector) {
      if (!idBySelector.has(action.selector)) {
        const id = `E${idBySelector.size + 1}`;
        idBySelector.set(action.selector, id);
        const code = iso.asLocator('javascript', action.selector);
        const safeCode = hide(code);
        elements[id] = {
          name: hide(readableName(action.locator)),
          locator: safeCode,
          quality: safeCode === code ? rateLocator(action.locator, code) : 'Weak: contained a hidden value',
        };
      }
      step.element = idBySelector.get(action.selector);
    }
    const tab = pages.get(action.pageGuid);
    if (tab > 1) step.tab = tab;
    const notes = describeSignals(action.signals);
    if (notes.length) step.note = notes.join(', ');
    const signal = (action.signals || []).find(item => item.name === 'expect' && item.selector);
    if (signal) step.headingAfter = hide(iso.asLocator('javascript', signal.selector));
    steps.push(step);
  }
  return { flow: options.name, testcase: options.testcase || '', baseUrl, device: options.device || '',
    login: options.login === 'use' ? 'saved login' : '', recorded: today(), hidden: [...hidden.values()], steps, elements };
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
    if (cells.length !== LOCATOR_HEADER.length)
      throw new UserError(`${path.basename(file)} line ${index + 1}: expected the columns ${LOCATOR_HEADER.join(', ')}`);
    screen.rows.push({ name: cells[0], locator: cells[1].replace(/^`+\s?|\s?`+$/g, ''), quality: cells[2],
      flows: cells[3].split(',').map(item => item.trim()).filter(item => item && item !== '-') });
  });
  return screens;
}

function writeLocators(file, screens) {
  const out = ['# Locators', '', 'Updated by /record-flow. You can edit names, locators and quality here. Keep the four columns.', ''];
  for (const screen of screens) {
    out.push(`## ${screen.name}`, '', ...screen.notes, ...(screen.notes.length ? [''] : []));
    out.push(`| ${LOCATOR_HEADER.join(' | ')} |`, '| --- | --- | --- | --- |');
    for (const row of screen.rows)
      out.push(`| ${cell(row.name)} | ${codeCell(row.locator)} | ${cell(row.quality)} | ${row.flows.join(', ') || '-'} |`);
    out.push('');
  }
  writeFile(file, out.join('\n'));
}

function writeFile(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(`${file}.tmp`, text);
  fs.renameSync(`${file}.tmp`, file);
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
  const raw = await runRecorder(options, paths, playwright);
  const draft = buildDraft(parseRecording(raw), options, playwright.iso);
  if (!Object.keys(draft.elements).length) throw new UserError('No actions were recorded.');

  const known = readLocators(paths.locators);
  for (const element of Object.values(draft.elements)) {
    const matches = known.flatMap(screen => screen.rows.filter(row => row.locator === element.locator).map(row => ({ screen: screen.name, name: row.name })));
    if (matches.length) element.known = matches;
  }
  makePrivateDir(path.dirname(paths.draft));
  writeFile(paths.draft, compactJson(draft));
  const names = {
    screens: [{ name: '', from: 1, to: draft.steps.length }],
    elements: Object.fromEntries(Object.entries(draft.elements).map(([id, item]) => [id, item.known ? item.known[0].name : item.name])),
    replace: [],
  };
  writeFile(paths.names, compactJson(names));
  const count = word => Object.values(draft.elements).filter(item => item.quality.startsWith(word)).length;
  console.log(`DRAFT: ${rel(paths.draft)}\nNAMES: ${rel(paths.names)}`);
  console.log(`STEPS: ${draft.steps.length}  ELEMENTS: ${Object.keys(draft.elements).length}  WEAK: ${count('Weak')}  CHECK: ${count('Check')}  HIDDEN VALUES: ${draft.hidden.length}`);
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

function checkNames(draft, names) {
  const problems = [];
  const screenOf = new Map();
  for (const screen of names.screens || []) {
    if (!screen.name || !screen.name.trim()) problems.push(`screen for steps ${screen.from}-${screen.to} has no name`);
    for (let n = screen.from; n <= screen.to; n++) {
      if (screenOf.has(n)) problems.push(`step ${n} is in two screens`);
      screenOf.set(n, (screen.name || '').replace(/\s+/g, ' ').trim());
    }
  }
  for (const step of draft.steps) if (!screenOf.has(step.n)) problems.push(`step ${step.n} has no screen`);
  for (const id of Object.keys(draft.elements))
    if (!((names.elements || {})[id] || '').trim()) problems.push(`${id} (${draft.elements[id].locator}) has no name`);
  if (problems.length) throw new UserError(`NAMES: ${problems.join('\nNAMES: ')}`);
  return screenOf;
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
    if (!step.element) continue;
    const screenName = screenOf.get(step.n);
    const key = `${screenName}|${step.element}`;
    if (finalName.has(key)) continue;
    const element = draft.elements[step.element];
    const name = names.elements[step.element].replace(/\s+/g, ' ').trim();
    let screen = screens.find(item => same(item.name, screenName));
    if (!screen) { screen = { name: screenName, rows: [], notes: [] }; screens.push(screen); }
    savedScreen.set(screenName, screen.name);
    const byLocator = screen.rows.find(row => row.locator === element.locator);
    const byName = screen.rows.find(row => same(row.name, name));
    let row = byLocator;
    if (row) {
      stats.reused++; // keeps its saved name, because other flows refer to it
    } else if (byName) {
      const recordedNow = byName.flows.includes(draft.flow);
      if (recordedNow || !replace.has(step.element)) {
        conflicts.push(`CONFLICT ${step.element}: "${name}" on ${screen.name}\n  ${recordedNow ? 'also recorded as' : 'saved'}: ${byName.locator}\n  new: ${element.locator}`);
        continue;
      }
      row = byName;
      Object.assign(row, { locator: element.locator, quality: element.quality });
      stats.replaced++;
    } else {
      row = { name, locator: element.locator, quality: element.quality, flows: [] };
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
  out.push('- Locators: [locators.md](../locators.md)', '', '| Step | Screen | Action | Element | Value |', '| --- | --- | --- | --- | --- |');
  for (const step of draft.steps) {
    const screen = screenOf.get(step.n);
    const notes = [step.tab ? `tab ${step.tab}` : '', step.note || ''].filter(Boolean).join(', ');
    const element = step.element ? finalName.get(`${screen}|${step.element}`) : '';
    out.push(`| ${step.n} | ${cell(savedScreen.get(screen) || screen)} | ${step.action}${notes ? ` (${notes})` : ''} | ${cell(element)} | ${step.value ? codeCell(step.value) : ''} |`);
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

module.exports = { parseRecording, buildDraft, readLocators };
