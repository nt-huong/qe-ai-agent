// @ts-nocheck
/* eslint-disable */
// Specs and page objects import `test` and `expect` from this file instead of '@playwright/test'.
// It passes four things to reporter.ts that Playwright does not record: the actual value of a passed check,
// a screenshot after each step, the text of watched log calls, and the browser version. Without the reporter it does nothing extra.
import { test as pwTest, expect as pwExpect, mergeTests as pwMergeTests } from '@playwright/test';
import type { Browser, Page } from '@playwright/test';
import { AsyncLocalStorage } from 'node:async_hooks';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as vm from 'node:vm';
import settings from './settings.js';
import { defaults } from './types.js';

export * from '@playwright/test';

const options = { ...defaults, ...settings };
const folder = () => process.env.QE_REPORT_TMP;
let page: Page | undefined, browser: Browser | undefined, pictures = 0, stepsDone = 0, noPictureFor = '';

function info(): any { try { return pwTest.info(); } catch { return undefined; } }
function save(record: object) {
  const dir = folder(), test = info(), b = page?.context().browser() ?? browser;
  if (dir && test) try { fs.appendFileSync(path.join(dir, `${test.testId}-${test.retry}.jsonl`), JSON.stringify({ ...record, browser: b && [b.browserType().name(), b.version()] }) + '\n'); } catch {}
}

// Playwright reports the first frame that is not a Node.js internal as the place of a check or step.
// These small functions carry a `node:` file name, so every report still points to your spec.
const relay = vm.runInThisContext(`({
  check: (call, inside, begin, passed, failed) => (...args) => {
    const at = begin();
    let result;
    try { result = inside ? inside.run(true, () => call(...args)) : call(...args); } catch (error) { failed(at, args, error); throw error; }
    if (!result || typeof result.then !== 'function') { passed(at, args); return result; }
    return result.then(async value => { await passed(at, args); return value; }, error => { failed(at, args, error); throw error; });
  },
  step: (call, around) => (title, body, options) => call(title, async (...args) => {
    const end = around(title);
    try { const value = await (end ? end.run(() => body(...args)) : body(...args)); if (end) await end.done(false); return value; }
    catch (error) { if (end) await end.done(true); throw error; }
  }, options),
  extend: (call, patch) => (...args) => patch(call(...args)),
})`, { filename: 'node:qe-report' });

// ---- Checks: read the actual value again, right after the check passed ----
const clean = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();
const wait = { timeout: 500 };
const texts = async (l: any) => (await l.allTextContents()).map(clean).join(' | ');
const flag = (yes: string, no: string, read: (l: any) => Promise<boolean>, option?: string) => ({
  expected: (args: any[]) => option && args[0]?.[option] === false ? no : yes, actual: async (l: any) => (await read(l)) ? yes : no });
const states: Record<string, { expected: (args: any[]) => string; actual: (l: any) => Promise<string> }> = {
  toBeVisible: flag('visible', 'hidden', l => l.isVisible(), 'visible'), toBeHidden: flag('hidden', 'visible', async l => !(await l.isVisible())),
  toBeEnabled: flag('enabled', 'disabled', l => l.isEnabled(wait), 'enabled'), toBeDisabled: flag('disabled', 'enabled', l => l.isDisabled(wait)),
  toBeChecked: flag('checked', 'not checked', l => l.isChecked(wait), 'checked'), toBeEditable: flag('editable', 'read-only', l => l.isEditable(wait), 'editable'),
};
const values: Record<string, (target: any, args: any[]) => any> = {
  toHaveText: texts, toContainText: texts, toHaveCount: l => l.count(), toHaveValue: l => l.inputValue(wait),
  toHaveAttribute: (l, a) => l.getAttribute(a[0], wait), toHaveClass: l => l.getAttribute('class', wait), toHaveId: l => l.getAttribute('id', wait),
  toHaveTitle: p => p.title(), toHaveURL: p => p.url(),
  toHaveCSS: (l, a) => l.evaluate((e: any, css: string) => (globalThis as any).getComputedStyle(e).getPropertyValue(css), a[0], wait),
};
// For these checks, passing already says what the value was.
const facts: Record<string, string> = {
  toBeAttached: 'on the page', toBeEmpty: 'empty', toBeFocused: 'focused', toBeInViewport: 'in view', toHaveScreenshot: 'same as the saved picture', toMatchSnapshot: 'same as the saved copy',
  toBeTruthy: 'true', toBeFalsy: 'false', toBeNull: 'null', toBeUndefined: 'undefined', toBeDefined: 'defined', toBeNaN: 'not a number', toPass: 'passes', toThrow: 'an error', toThrowError: 'an error',
};
const named = ['toHaveAttribute', 'toHaveCSS', 'toHaveJSProperty', 'toHaveProperty'];
// The page can change between the check and the second look. A value that no longer fits is left out.
function fits(name: string, wanted: any, actual: any): boolean {
  if (wanted instanceof RegExp) return new RegExp(wanted.source, wanted.flags.replace(/[gy]/g, '')).test(String(actual));
  if (typeof wanted !== 'string' && typeof wanted !== 'number') return true;
  const [a, w] = [actual, wanted].map(v => clean(String(v)).toLowerCase());
  return name === 'toContainText' || name === 'toHaveClass' ? a!.includes(w!) : name === 'toHaveURL' ? a!.endsWith(w!) : a === w;
}
const show = (value: any): string => {
  if (typeof value === 'string') return value;
  if (value instanceof RegExp || typeof value === 'function' || typeof value === 'bigint') return String(value);
  if (Array.isArray(value) && value.every(v => typeof v === 'string' || v instanceof RegExp)) return value.map(String).join(' | ');
  if (value instanceof Error) return value.message;
  try { return JSON.stringify(value) ?? String(value); } catch { return String(value); }
};

// Checks inside another check, for example in toPass(), belong to that check.
const inCheck = new AsyncLocalStorage<boolean>();
function wrapMatchers(matchers: any, value: any, message: string, not = false): any {
  return new Proxy(matchers, { get(target, name) {
    const matcher = target[name];
    if (name === 'not') return wrapMatchers(matcher, value, message, true);
    if (name === 'resolves' || name === 'rejects') return wrapMatchers(matcher, value, message, not);
    if (inCheck.getStore() || typeof matcher !== 'function' || typeof name !== 'string' || !folder()) return matcher;
    const onPage = typeof value?.allTextContents === 'function' || typeof value?.goto === 'function';
    const record = (at: number, args: any[], ok: boolean, actual: any, error?: any) => {
      const wanted = states[name]?.expected(args) ?? (named.includes(name) ? args[1] : name.startsWith('toThrow') ? args[0] ?? facts[name] : facts[name] ?? args[0]);
      const detail = named.includes(name) ? String(args[0]) : undefined;
      if (typeof value === 'function') actual = ok ? (not ? 'not ' : '') + (facts[name] ?? 'as expected') : error?.message?.split('\n')[0];
      else if (ok && actual === undefined && (states[name] || facts[name])) actual = (not ? 'not ' : '') + wanted;
      save({ type: 'check', at, name, detail, message, ok, expected: (not ? 'not ' : '') + (wanted === undefined ? '' : show(wanted)).slice(0, 2000),
        actual: actual === undefined ? undefined : show(actual).slice(0, 2000), locator: onPage && value.count ? String(value).replace(/^Locator@/, '') : '' });
    };
    return relay.check(matcher.bind(target), typeof value === 'function' ? inCheck : undefined, () => Date.now(), (at: number, args: any[]) => {
      if (typeof value?.then === 'function') return Promise.resolve(value).catch((e: any) => e).then((v: any) => record(at, args, true, v));
      if (!onPage) return record(at, args, true, value);
      const read = states[name]?.actual ?? values[name];
      const wanted = states[name]?.expected(args) ?? (named.includes(name) ? args[1] : args[0]);
      return Promise.resolve().then(() => read?.(value, args)).catch(() => undefined)
        .then(actual => record(at, args, true, actual !== undefined && fits(name, wanted, actual) !== not ? actual : undefined));
    }, (at: number, args: any[], error: any) => record(at, args, false, onPage || typeof value?.then === 'function' ? error?.matcherResult?.actual : value, error));
  } });
}
const messageOf = (message: any) => typeof message === 'string' ? message : message?.message ?? '';
function wrapExpect(expect: any, always = ''): any {
  return new Proxy(expect, {
    apply: (target, _this, [value, message]) => wrapMatchers(target(value, message), value, messageOf(message) || always),
    get: (target, name) => {
      const member = target[name];
      if (name === 'soft') return wrapExpect(member, always);
      if (name === 'configure' || name === 'extend') return (argument: any) => wrapExpect(member.call(target, argument), name === 'configure' && argument?.message || always);
      return member;
    },
  });
}
export const expect: typeof pwExpect = wrapExpect(pwExpect);

// ---- Steps: a screenshot for each outer step that has none ----
type Step = { at: number; title: string };
const inStep = new AsyncLocalStorage<Step>();
let lastStep: Step & { test: string } | undefined;
async function capture(): Promise<string | undefined> {
  const test = info();
  if (noPictureFor === test?.testId) return;
  const open = [...(page && !page.isClosed() ? page.context().pages() : []), ...(browser?.contexts() ?? []).flatMap(c => c.pages())].filter(p => !p.isClosed());
  const current = open.at(-1);
  if (!current || current.url() === 'about:blank' && open.length === 1 && !(await current.locator('body *').count().catch(() => 0))) return;
  const file = `${process.pid}-${++pictures}.jpg`;
  try { await current.screenshot({ path: path.join(folder()!, file), type: 'jpeg', quality: 85, timeout: 3000, mask: options.coverOnScreenshots.map(css => current.locator(css)) }); }
  catch { noPictureFor = test?.testId ?? ''; return; } // A page that cannot be captured must not slow down the rest of the test.
  return file;
}
function around(title: string) {
  const test = info();
  if (!folder() || !test || inStep.getStore()) return;
  const at = Date.now(), before = test.attachments.length;
  lastStep = { at, title, test: test.testId };
  return {
    run: (body: () => any) => inStep.run({ at, title }, body),
    done: async (failed: boolean) => {
      stepsDone++;
      const shots: string[] = [];
      for (const a of test.attachments.slice(before).filter((a: any) => a.contentType?.startsWith('image/'))) try {
        const file = `${process.pid}-${++pictures}${path.extname(a.path ?? '') || '.' + a.contentType.slice(6)}`;
        fs.writeFileSync(path.join(folder()!, file), a.body ?? fs.readFileSync(a.path)); shots.push(file);
      } catch {}
      if (!shots.length && (options.screenshots === 'every-step' || options.screenshots === 'failed-step' && failed)) { const file = await capture().catch(() => undefined); if (file) shots.push(file); }
      save({ type: 'step', at, title, shots });
    },
  };
}

// ---- Verify lines: the text of your own log calls ----
// Use it once, where your project makes or exports its logger: watchLog(log, 'details') for log.details('Verify ...').
export function watchLog(logger: any, ...names: string[]) {
  for (const name of names) {
    const call = logger?.[name];
    if (typeof call === 'function' && !call.inReport) try { logger[name] = inReport(call); } catch {}
    if (!logger?.[name]?.inReport) console.warn(`UI test report: the log call "${name}" cannot be watched. Wrap that function with inReport() where it is made.`);
  }
}
// For a log function without an object: export const details = inReport((text: string) => { ... });
export function inReport<T extends (...args: any[]) => any>(call: T): T {
  return Object.assign(function (this: any, ...args: any[]) {
    save({ type: 'note', at: Date.now(), step: inStep.getStore(), last: lastStep?.test === info()?.testId ? lastStep : undefined, text: args.filter((a, i) => !i || /string|number|boolean/.test(typeof a)).map(show).join(' ').slice(0, 2000) });
    return call.apply(this, args);
  }, { inReport: true }) as any;
}

// Tests made with test.extend() or mergeTests() get the same step screenshots.
function patch(test: any): any {
  const { step, extend } = test;
  test.step = Object.assign(relay.step(step, around), step.skip ? { skip: step.skip } : {});
  test.extend = relay.extend(extend, patch);
  return test;
}
export const mergeTests: typeof pwMergeTests = relay.extend(pwMergeTests, patch);
export const test: typeof pwTest = patch(pwTest.extend({
  browser: [async ({ browser: b }: any, use: any) => { browser = b; await use(b); browser = undefined; }, { scope: 'worker' }],
  page: async ({ page: p }: any, use: any) => {
    page = p; stepsDone = 0; await use(p);
    // A test without named steps gets one screenshot at its end.
    const shot = folder() && !stepsDone && options.screenshots === 'every-step' ? await capture().catch(() => undefined) : undefined;
    save({ type: 'end', shots: shot ? [shot] : [] }); page = undefined;
  },
} as any));
export default test;
