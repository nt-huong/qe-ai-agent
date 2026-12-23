'use strict';
/*
 * Tests locators on the page copies that page_probe.js made at each click, with Playwright's
 * own engine and without touching the real site. For every element it
 * - pairs each click of the recorder with the element the page reported, and finds missed clicks;
 * - compares the element with similar ones on the page. What stays the same is kept, what
 *   changes becomes a parameter. A pattern is kept only if the value of each similar element
 *   finds that element and no other;
 * - finds a locator for a text check that does not depend on the text itself, and reduces a
 *   check of a whole block to one text.
 *
 * Nothing here knows about a site, a language or a currency.
 */
const probe = require('./page_probe.js');

const VALUE = '\u2039value\u203a'; // stands for the parameter until it gets a name
const FRAME_END = 'internal:control=enter-frame >> ';
const MAX_SIMILAR = 12;
const MAX_CHECK = 80; // characters in one text check
const FIELD = /^(textbox|searchbox|combobox|spinbutton|slider|listbox)$/; // their names are fixed
const CONTROL = /^(button|tab|radio|checkbox|switch|menuitem)$/;
const ROLE = { li: 'listitem', tr: 'row', article: 'article', option: 'option', dialog: 'dialog' };

const quote = text => `'${text.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
const template = (before, after) => `\`${escapeTemplate(before)}\${${VALUE}}${escapeTemplate(after)}\``;
const escapeTemplate = text => text.replace(/[\\`]|\$\{/g, '\\$&');
const escapeRegExp = text => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
const clean = text => (text || '').replace(/\s+/g, ' ').trim();
const hasLetters = text => /\p{L}/u.test(text);
// Prices, percentages and decimals change on their own, so they never identify an element.
const AMOUNT = /\p{Sc}|%|\d[.,]\d/u;
const changesAlone = text => AMOUNT.test(text) || !/[\p{L}\d]/u.test(text);

// A second, hidden browser in which the page copies are opened.
async function openLab({ chromium, selectors, iso, testIds, launchOptions }) {
  selectors.setTestIdAttribute(testIds);
  const browser = await chromium.launch({ ...launchOptions, headless: true });
  const context = await browser.newContext({ offline: true });
  const page = await context.newPage();
  page.setDefaultTimeout(3000);
  return { page, iso, testIds: testIds.split(','), close: () => browser.close() };
}

const openCopy = (lab, probe) => lab.page.setContent(probe.copy, { waitUntil: 'domcontentloaded' });

function frameOf(selector) {
  const end = selector.lastIndexOf(FRAME_END);
  return end === -1 ? '' : selector.slice(0, end + FRAME_END.length);
}

// ---------- Which click belongs to which element ----------

// "same": the locator finds the element the page reported. "other": it finds another one.
async function compare(lab, selector, probe) {
  if (!probe.copy) return 'unknown';
  try {
    await openCopy(lab, probe);
    return await lab.page.locator(selector.slice(frameOf(selector).length)).evaluateAll(found => {
      const target = document.querySelector('[data-huong-item="0"]');
      const inTarget = el => { for (let up = el; up; up = up.parentElement || (up.getRootNode().host || null)) if (up.getAttribute('data-huong-item') === '0') return true; return false; };
      if (found.length !== 1) return 'unknown';
      if (inTarget(found[0])) return 'same';
      const label = target && target.closest('label'); // a click on the label also clicks its field
      return label && label.control === found[0] ? 'same' : 'other';
    });
  } catch { return 'unknown'; }
}

/*
 * The recorder's report of a click can arrive after the next click, and the recorder can miss a
 * click while a page loads. So clicks are paired in order, and only if the locator finds the
 * element that the page reported. What cannot be paired is marked for the user to decide.
 * Returns the actions, with the missed clicks in their place.
 */
async function matchClicks(lab, actions, pointers) {
  const missed = [];
  for (const pageGuid of new Set(pointers.map(item => item.pageGuid))) {
    const waiting = pointers.filter(item => item.pageGuid === pageGuid && !item.checking).sort((a, b) => a.at - b.at);
    let used;
    const take = (action, item) => {
      action.probe = item;
      action.at = item.at;
      used = item;
      missed.push(...waiting.splice(0, waiting.indexOf(item) + 1).slice(0, -1));
    };
    for (const action of actions.filter(item => item.pageGuid === pageGuid && ['click', 'check', 'uncheck'].includes(item.name))) {
      const possible = waiting.filter(item => item.at <= action.at);
      const results = [];
      for (const item of possible) {
        results.push(await compare(lab, action.selector, item));
        if (results[results.length - 1] === 'same') break;
      }
      const found = results.indexOf('same');
      if (found !== -1) take(action, possible[found]);
      else if (used && await compare(lab, action.selector, used) === 'same') Object.assign(action, { probe: used, at: used.at });
      else if (possible.length === 1) {
        take(action, possible[0]);
        action.unsure = results[0] === 'other';
      }
    }
    missed.push(...waiting);
  }
  const all = [...actions];
  for (const item of missed.filter(({ clicked, quiet, frame, copy }) => clicked && !quiet && !frame && copy)) {
    try {
      await openCopy(lab, item);
      const selector = (await lab.page.locator('[data-huong-item="0"]').normalize())._selector;
      const next = all.findIndex(action => action.pageGuid === item.pageGuid && action.at > item.at);
      all.splice(next === -1 ? all.length : next, 0, { name: 'click', selector, pageGuid: item.pageGuid, at: item.at, clickCount: 1, signals: [], probe: item, missed: true });
    } catch { /* the page copy has no locator for it */ }
  }
  return all;
}

// Checks and typed values: the last report of the element that the locator finds.
async function matchOthers(lab, actions, probes) {
  for (const action of actions) {
    if (!action.selector || action.probe || ['click', 'check', 'uncheck'].includes(action.name)) continue;
    const isCheck = action.name.startsWith('assert');
    const possible = probes.filter(item => item.pageGuid === action.pageGuid && item.at <= action.at && Boolean(item.checking) === isCheck
      && (item.kind === 'pointer' || item.kind === 'focus' && !isCheck)).sort((a, b) => b.at - a.at).slice(0, isCheck ? 1 : 4);
    for (const item of possible) {
      const result = await compare(lab, action.selector, item);
      if (result === 'same' || isCheck) { action.probe = item; action.differs = result === 'other'; break; }
    }
  }
}

// ---------- Locators ----------

async function analyzeActions(lab, actions) {
  const withCopy = actions.filter(action => action.selector && action.probe && action.probe.copy);
  const known = new Map(); // recorded value -> true when it is a parameter, false when it was only checked
  for (const pass of [1, 2]) {
    for (const action of withCopy) {
      if (pass === 2 && (action.pattern || action.fixed && action.aboutText)) continue;
      try {
        await openCopy(lab, action.probe);
        if (pass === 1) await analyze(lab, action);
        else await reuseKnownValue(lab, action, [...known.keys()]);
      } catch { /* keep the recorder's locator */ }
      if (action.pattern && !action.pattern.control) known.set(action.pattern.value, true);
      if (action.textCheck && action.probe.text && !changesAlone(action.probe.text)) known.set(action.probe.text, known.get(action.probe.text) || false);
    }
  }
  const data = [...known].filter(([value, isData]) => isData && hasLetters(value)).map(([value]) => value);
  for (const action of actions) action.knownWords = knownWords(data);
}

// The words of a product or person name that make a locator fit only that one.
const knownWords = values => new Set(values.flatMap(value => [value, ...value.split(/[^\p{L}\p{M}]+/u)])
  .map(word => word.toLowerCase()).filter(word => word.length >= 4 || /[^\p{Script=Latin}\s\d]{2,}/u.test(word)));

// Not a control, and the click did nothing that shows it is one.
function isTextClick({ name, probe: { clickable, text, changed }, pageAfter }) {
  if (name !== 'click' || pageAfter || clickable === 'yes') return false;
  return clickable === 'no' ? Boolean(text) || !changed : Boolean(text) && !changed;
}

async function analyze(lab, action) {
  const { page, iso } = lab;
  const frame = frameOf(action.selector);
  lab.prefix = frame ? iso.asLocator('javascript', `${frame}html`).replace(/locator\('html'\)$/, '') : '';
  const inner = action.selector.slice(frame.length);
  const target = page.locator('[data-huong-item="0"]');
  if (await target.count() !== 1) return;

  // The recorder sometimes keeps the element from just before a pop-up opened.
  let selector = inner;
  const useTarget = async () => {
    selector = (await target.normalize())._selector;
    action.selector = frame + selector;
  };
  if (action.unsure) {
    action.recorderSelector = action.selector;
    await useTarget();
  }
  if (action.name === 'assertText' || action.name === 'assertSnapshot') {
    await narrowCheck(action, target);
    if (action.differs && (action.name !== 'assertText' || clean(await target.textContent()).includes(action.text))) await useTarget();
  }

  action.textCheck = isTextClick(action);
  action.aboutText = action.textCheck || action.name === 'assertText';
  const about = await describeTarget(lab);
  const byTestId = JSON.parse(iso.asLocator('jsonl', selector));
  const ownTestId = byTestId.kind === 'test-id' && !byTestId.next;
  action.target = { ...about.own[0], text: about.text };

  action.pattern = await first(lab, [
    ...testIdPattern(about.own, ownTestId),
    ...(ownTestId ? [] : boxPatterns(about, action.aboutText)),
    ...(ownTestId || action.aboutText ? [] : ownPatterns(about)),
  ]);
  if (ownTestId) return;
  if (action.aboutText) {
    action.fixed = await first(lab, textLocators(about, action.probe.candidates));
  }
  if (!action.fixed) action.fixed = await first(lab, anyNumber(about, byTestId));
  if (!action.fixed && action.aboutText) action.fixed = await first(lab, amounts(about));
}

// An element without similar ones can still contain a value from another step, such as a product name.
async function reuseKnownValue(lab, action, values) {
  const { page, iso } = lab;
  const { target = {} } = action;
  const frame = frameOf(action.selector);
  lab.prefix = frame ? iso.asLocator('javascript', `${frame}html`).replace(/locator\('html'\)$/, '') : '';
  const locator = JSON.parse(iso.asLocator('jsonl', action.selector.slice(frame.length)));
  if (locator.kind === 'test-id' && !locator.next) return;
  action.pattern = await first(lab, knownValues(target, action.aboutText, values));
  if (action.pattern) return;
  const parts = [];
  for (let part = locator; part; part = part.next) parts.push(part);
  const at = parts.findIndex(part => ['role', 'has-text'].includes(part.kind) && find(part));
  function find(part) {
    const text = part.kind === 'role' ? part.options.name : part.body;
    return typeof text === 'string' && values.filter(value => value.length >= 4 && hasLetters(value) && text.includes(value)).sort((a, b) => b.length - a.length)[0];
  }
  if (at === -1 || parts.some(part => !['role', 'has-text', 'label', 'test-id', 'text', 'default'].includes(part.kind))) return;
  const value = find(parts[at]);
  const build = (root, current) => parts.reduce((base, part, i) => {
    if (part.kind === 'role') return base.getByRole(part.body, i === at ? { name: current } : { ...(part.options.name ? { name: part.options.name, exact: part.options.exact } : {}) });
    if (part.kind === 'has-text') return base.filter({ hasText: i === at ? current : part.body });
    if (part.kind === 'label') return base.getByLabel(part.body, part.options);
    if (part.kind === 'test-id') return base.getByTestId(part.body);
    if (part.kind === 'text') return base.getByText(part.body, part.options);
    return base.locator(part.body);
  }, root);
  const code = parts.map((part, i) => {
    const exact = part.options && part.options.exact ? ', { exact: true }' : '';
    if (part.kind === 'role') return i === at ? role(part.body, `name: ${VALUE}`) : role(part.body, part.options.name ? `name: ${quote(part.options.name)}${part.options.exact ? ', exact: true' : ''}` : '');
    if (part.kind === 'has-text') return `filter({ hasText: ${i === at ? VALUE : quote(part.body)} })`;
    if (part.kind === 'label') return `getByLabel(${quote(part.body)}${exact})`;
    if (part.kind === 'test-id') return `getByTestId(${quote(part.body)})`;
    if (part.kind === 'text') return `getByText(${quote(part.body)}${exact})`;
    return `locator(${quote(part.body)})`;
  }).join('.');
  const found = await build(page, value).evaluateAll(els => els.map(el => el.getAttribute('data-huong-item')));
  if (found.length === 1 && found[0] === '0')
    action.pattern = { code: lab.prefix + code, value, foundBy: parts.length > 1 ? 'Parent' : 'Role', tested: 1 };
}

// The element shows a value from another step, also with another number in it ("30 Tablets", "180 Tablets").
function* knownValues({ role: kind, name, text = '' }, aboutText, values) {
  const base = { foundBy: 'Role', known: true };
  for (const value of values.filter(item => item.length >= 4 && hasLetters(item)).sort((a, b) => b.length - a.length)) {
    const like = new RegExp(`(?<![\\p{L}\\d])${numbersOpen(value).replace(/\\\//g, '/')}(?![\\p{L}\\d])`, 'u');
    const inName = kind && name && (like.exec(name) || [])[0];
    if (inName) {
      const exact = inName === name;
      yield { ...base, values: [inName], code: role(kind, `name: ${VALUE}${exact ? ', exact: true' : ''}`), make: (page, now) => page.getByRole(kind, { name: now, exact }) };
    }
    const inText = aboutText && text.length <= 200 && (like.exec(text) || [])[0];
    if (inText) {
      const exact = inText === text;
      yield { ...base, foundBy: 'Text', values: [inText], code: `getByText(${VALUE}${exact ? ', { exact: true }' : ''})`, make: (page, now) => page.getByText(now, { exact }) };
    }
  }
}

/*
 * A check of a whole block, such as a product card, would break with every small change. It is
 * reduced to the text under the pointer. If there was none, the user picks from the texts in it.
 */
async function narrowCheck(action, target) {
  const whole = clean(await target.textContent());
  if (action.name === 'assertText' && action.text.length <= MAX_CHECK) return;
  const { text } = action.probe;
  if (text && text.length <= MAX_CHECK) Object.assign(action, { name: 'assertText', text, substring: text !== whole });
  else if (whole && whole.length <= MAX_CHECK) Object.assign(action, { name: 'assertText', text: whole, substring: false });
  else {
    action.choices = await target.evaluate((el, max) => {
      const found = new Set();
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      while (walker.nextNode() && found.size < 12) {
        const text = walker.currentNode.data.replace(/\s+/g, ' ').trim();
        if (/[\p{L}\d]/u.test(text) && text.length <= max && walker.currentNode.parentElement.checkVisibility({ visibilityProperty: true })) found.add(text);
      }
      return [...found];
    }, MAX_CHECK);
  }
}

// ---------- What is on the page ----------

// Marks similar elements with data-huong-item (their own number) and returns what differs.
async function describeTarget(lab) {
  const { page, testIds } = lab;
  await page.evaluate(`window.huongHelpers = (${probe})({ helpersOnly: true, testIds: ${JSON.stringify(testIds)} })`);
  const about = await page.evaluate(({ testIds, roles, max }) => {
    const { classes, clean, byClass } = window.huongHelpers;
    const target = [...document.querySelectorAll('[data-huong-item="0"]')][0];
    if (!target) return null; // inside a shadow root
    const visible = el => el.checkVisibility({ visibilityProperty: true });
    const sign = el => el ? `${el.localName}|${el.getAttribute('role') || ''}|${el.getAttribute('type') || ''}|${classes(el).sort().join('.')}` : '';
    const signature = (el, levels = 3) => { const out = []; for (let i = 0; el && i < levels; i++, el = el.parentElement) out.push(sign(el)); return out.join('<'); };
    const testId = el => testIds.map(name => el.getAttribute(name)).find(Boolean) || '';
    const leaves = (el, skip) => {
      const out = [];
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      while (walker.nextNode() && out.length < 12) {
        const text = clean(walker.currentNode.data);
        const parent = walker.currentNode.parentElement;
        if (text && text.length <= 100 && visible(parent) && !(skip && skip.contains(parent))) out.push(text);
      }
      return out;
    };
    const described = el => clean(el.getAttribute('aria-description')
      || (el.getAttribute('aria-describedby') || '').split(/\s+/).map(id => id && document.getElementById(id)).filter(Boolean).map(node => node.textContent).join(' ')
      || el.getAttribute('title'));
    const facts = el => ({ testId: testId(el), description: described(el), leaves: leaves(el), css: [...byClass(el, classes(el)), el.localName] });
    const alike = (el, levels) => [...document.querySelectorAll(el.localName)].filter(node => node !== el && visible(node) && signature(node, levels) === signature(el, levels));
    // The nearest ones first: they are the most likely to be in the same list.
    const order = [...document.querySelectorAll('*')];
    const at = order.indexOf(target);
    const nearest = list => list.sort((a, b) => Math.abs(order.indexOf(a) - at) - Math.abs(order.indexOf(b) - at)).slice(0, max);

    const own = [target, ...nearest(alike(target, 3))];
    own.forEach((el, i) => el.setAttribute('data-huong-own', i));

    // Repeated parents (rows, cards) that each hold one such element.
    const boxes = [];
    for (let box = target.parentElement, level = 0; box && box !== document.body && level < 8; box = box.parentElement, level++) {
      const inside = parent => {
        const path = [];
        for (let el = target; el !== box; el = el.parentElement) path.unshift(el);
        const same = [...parent.querySelectorAll(target.localName)].filter(node => {
          let up = node;
          for (let i = path.length - 1; i >= 0; i--, up = up && up.parentElement) if (!up || sign(up) !== sign(path[i])) return false;
          return up === parent;
        });
        if (same.length < 2) return same[0];
        // Several look the same, such as table cells or a + and a - button: take the one in the same place.
        const all = [...box.querySelectorAll(target.localName)].filter(node => same.some(item => sign(item) === sign(node)));
        return same[all.indexOf(target)];
      };
      const group = [box, ...nearest(alike(box, 2))].map(el => ({ el, item: inside(el) })).filter(({ item }) => item);
      if (group.length < 2 || group[0].item !== target) continue;
      const name = `data-huong-box${boxes.length}`;
      group.forEach(({ item }, i) => item.setAttribute(name, i));
      const cell = target.closest('td,th,[role=cell],[role=gridcell]');
      boxes.push({
        mark: name, tag: box.localName, role: box.getAttribute('role') || roles[box.localName] || '',
        css: byClass(box, classes(box)),
        cell: cell && box.contains(cell) && (cell === target || cell.textContent === target.textContent && !target.matches('a,button,input,select')) ? [...cell.parentElement.children].filter(el => el.localName === 'td' || /cell$/.test(el.getAttribute('role') || '')).indexOf(cell) : -1,
        members: group.map(({ el, item }) => {
          const heading = el.querySelector('h1,h2,h3,h4,h5,h6,[role=heading],legend,caption,th[scope=row],[role=rowheader]');
          const outside = heading && !item.contains(heading) && !heading.contains(item);
          return { testId: testId(el), label: clean(el.getAttribute('aria-label')), heading: outside ? clean(heading.textContent) : '', leaves: leaves(el, item), item: { ...facts(item), text: clean(item.textContent) } };
        }),
      });
    }
    // Text next to the element that says what it is, for example "Total:" before an amount.
    const labels = [];
    for (let box = target.parentElement, level = 0; box && box !== document.body && level < 4; box = box.parentElement, level++)
      labels.push({ css: [...byClass(box, classes(box)), ...(/^(li|tr|dl|section|form|p|label|fieldset|article)$/.test(box.localName) ? [box.localName] : [])], texts: leaves(box, target).filter(text => !/\d/.test(text)).slice(0, 3),
        tag: box.localName, whole: box.querySelector('h1,h2,h3,h4,h5,h6,[role=heading]') ? '' : clean(box.textContent) });
    return { own: own.map(facts), boxes, labels, text: clean(target.textContent), level: (/^h([1-6])$/.exec(target.localName) || [])[1] || (target.getAttribute('role') === 'heading' && target.getAttribute('aria-level')) || '' };
  }, { testIds, roles: ROLE, max: MAX_SIMILAR });
  if (!about) return { own: [], boxes: [], labels: [], text: '', level: '' };
  for (const [i, item] of about.own.entries()) Object.assign(item, await roleAndName(page.locator(`[data-huong-own="${i}"]`)));
  for (const box of about.boxes)
    for (const [i, member] of box.members.entries()) Object.assign(member.item, await roleAndName(page.locator(`[${box.mark}="${i}"]`)));
  return about;
}

async function roleAndName(locator) {
  const snapshot = await locator.ariaSnapshot().catch(() => '');
  const found = /^- ([a-z]+)(?: ("(?:[^"\\]|\\.)*"))?/.exec(snapshot.replace(/^- '(.*?)'(:?)$/m, (all, text) => `- ${text.replace(/''/g, "'")}`));
  if (!found || found[1] === 'text') return { role: '', name: '' };
  return { role: found[1], name: found[2] ? JSON.parse(found[2]) : '' };
}

// ---------- Trying options ----------

/*
 * An option has: code, make(page, value), foundBy, and for a pattern also values (one per
 * similar element, the clicked one first) and mark (the attribute with their numbers).
 */
async function first(lab, options) {
  const tried = new Set();
  for (const option of options) {
    if (tried.has(option.code) || (lab.prefix && option.code.includes('page.'))) continue;
    tried.add(option.code);
    const hits = async (value, number) => {
      const found = await option.make(lab.page, value).evaluateAll((els, mark) => els.map(el => el.getAttribute(mark)), option.mark || 'data-huong-item').catch(() => []);
      return found.length === 1 && found[0] === String(number);
    };
    if (!await hits(option.values && option.values[0], 0)) continue;
    if (!option.values) return { code: lab.prefix + option.code, foundBy: option.foundBy, quality: option.quality };
    let tested = 1;
    let failed = false;
    for (const [i, value] of option.values.entries()) {
      // The same product can be shown twice, so a repeated value says nothing about the pattern.
      if (i === 0 || !value || option.values.indexOf(value) !== option.values.lastIndexOf(value)) continue;
      if (!await hits(value, i)) { failed = true; break; }
      tested++;
    }
    if (!failed && (tested > 1 || option.known)) return { code: lab.prefix + option.code, value: option.values[0], foundBy: option.foundBy, tested, control: option.control };
  }
  return undefined;
}

const usable = values => Boolean(values[0]) && !changesAlone(values[0]) && values.lastIndexOf(values[0]) === 0 && new Set(values.filter(Boolean)).size > 1;
// Names with letters first: "Anna" says more than "15".
const lettersFirst = lists => [...lists.filter(list => hasLetters(list[0])), ...lists.filter(list => !hasLetters(list[0]))];

const role = (name, options) => `getByRole(${quote(name)}${options ? `, { ${options} }` : ''})`;

// The part that differs between "Delete Anna" and "Delete Ben", or "row-7" and "row-8".
function difference(texts, separator) {
  if (texts.length < 2 || texts.some(text => !text)) return null;
  const pieces = texts.map(text => text.split(separator));
  const shortest = Math.min(...pieces.map(list => list.length));
  let before = 0;
  while (before < shortest - 1 && pieces.every(list => list[before] === pieces[0][before])) before++;
  let after = 0;
  while (after < shortest - 1 - before && pieces.every(list => list[list.length - 1 - after] === pieces[0][pieces[0].length - 1 - after])) after++;
  if (!before && !after) return null;
  return { before: pieces[0].slice(0, before).join(''), after: after ? pieces[0].slice(-after).join('') : '', values: pieces.map(list => list.slice(before, list.length - after).join('')) };
}

function testIdPattern(own, ownTestId) {
  if (!ownTestId) return [];
  // Different test IDs without a common part ("save", "cancel") are different elements.
  const similar = own.filter(item => item.testId);
  const parts = difference(similar.map(item => item.testId), /([-_:./]+)/);
  if (!parts || own.some(item => !item.testId) || new Set(parts.values).size !== parts.values.length) return [];
  return [{ code: `getByTestId(${template(parts.before, parts.after)})`, make: (page, value) => page.getByTestId(parts.before + value + parts.after), values: parts.values, mark: 'data-huong-own', foundBy: 'Test ID' }];
}

// The element itself shows the changing value: a product link, a date, "Delete Anna".
function* ownPatterns({ own }) {
  if (own.length < 2) return;
  const base = { mark: 'data-huong-own', foundBy: 'Role' };
  const [target] = own;
  const kind = target.role;
  const names = own.map(item => item.name);
  if (kind && target.name && own.every(item => item.role === kind)) {
    const descriptions = own.map(item => item.description);
    if (names.every(name => name === names[0]) && usable(descriptions))
      yield { ...base, values: descriptions, code: role(kind, `name: ${quote(names[0])}, description: ${VALUE}`), make: (page, value) => page.getByRole(kind, { name: names[0], description: value }) };
    const parts = difference(names, /(\s+)/);
    if (parts && !AMOUNT.test(parts.before + parts.after) && usable(parts.values) && !parts.values.some(value => value && changesAlone(value)))
      yield { ...base, values: parts.values, code: role(kind, `name: ${template(parts.before, parts.after)}, exact: true`), make: (page, value) => page.getByRole(kind, { name: parts.before + value + parts.after, exact: true }) };
    if (usable(names) && !FIELD.test(kind) && own.every(item => item.leaves.length <= 1))
      yield { ...base, values: names, control: CONTROL.test(kind), code: role(kind, `name: ${VALUE}, exact: true`), make: (page, value) => page.getByRole(kind, { name: value, exact: true }) };
  }
  for (const values of lettersFirst(leafLists(own))) {
    if (!usable(values)) continue;
    if (kind && target.name) {
      // A name that starts with the value is stricter than one that only contains it.
      if (own.every((item, i) => !values[i] || item.name.startsWith(values[i])) && values.every(value => !/[()[\]{}*+?|^$\\/]/.test(value)))
        yield { ...base, values, code: role(kind, `name: new RegExp('^' + ${VALUE})`), make: (page, value) => page.getByRole(kind, { name: new RegExp(`^${value}`) }) };
      yield { ...base, values, code: role(kind, `name: ${VALUE}`), make: (page, value) => page.getByRole(kind, { name: value }) };
    }
    for (const css of target.css.slice(0, -1))
      yield* withText({ ...base, foundBy: 'CSS', values }, `locator(${quote(css)})`, page => page.locator(css));
  }
}

const leafLists = items => items[0].leaves.map((text, i) => items.map(item => item.leaves[i] || ''));

function* withText(option, code, make, inner = '', makeInner = locator => locator) {
  yield { ...option, code: `${code}.filter({ hasText: ${VALUE} })${inner}`, make: (page, value) => makeInner(make(page).filter({ hasText: value })) };
  yield { ...option, code: `${code}.filter({ has: page.getByText(${VALUE}, { exact: true }) })${inner}`, make: (page, value) => makeInner(make(page).filter({ has: page.getByText(value, { exact: true }) })) };
}

// The value is next to the element: the Edit button in Anna's row, the price in a product card.
function* boxPatterns({ boxes }, textCheck) {
  for (const { mark, tag, role: kind, css, cell, members } of boxes) {
    const items = members.map(member => member.item);
    const [item] = items;
    const sameName = items.every(other => other.role === item.role && other.name === item.name);
    if (!textCheck && !sameName) continue;

    const inner = [];
    if (item.testId && items.every(other => other.testId === item.testId)) inner.push([`.getByTestId(${quote(item.testId)})`, box => box.getByTestId(item.testId)]);
    if (item.role && item.name && sameName && !(textCheck && item.text)) inner.push([`.${role(item.role, `name: ${quote(item.name)}`)}`, box => box.getByRole(item.role, { name: item.name })]);
    if (cell >= 0) inner.push([`.getByRole('cell').nth(${cell})`, box => box.getByRole('cell').nth(cell)]);
    if (item.role && (!item.name || textCheck)) inner.push([`.${role(item.role)}`, box => box.getByRole(item.role)]);
    for (const name of item.css) inner.push([`.locator(${quote(name)})`, box => box.locator(name)]);

    const outer = [];
    if (members[0].testId && members.every(member => member.testId === members[0].testId)) outer.push([`getByTestId(${quote(members[0].testId)})`, page => page.getByTestId(members[0].testId)]);
    if (kind) outer.push([role(kind), page => page.getByRole(kind)]);
    for (const name of [...css, ...(['li', 'tr', 'article', 'section', 'fieldset'].includes(tag) ? [tag] : [])]) outer.push([`locator(${quote(name)})`, page => page.locator(name)]);

    const option = { mark, foundBy: 'Parent' };
    const ids = difference(members.map(member => member.testId), /([-_:./]+)/);
    if (ids && usable(ids.values))
      for (const [innerCode, makeInner] of inner)
        yield { ...option, values: ids.values, code: `getByTestId(${template(ids.before, ids.after)})${innerCode}`, make: (page, value) => makeInner(page.getByTestId(ids.before + value + ids.after)) };
    const identities = [members.map(member => member.heading), ...lettersFirst(leafLists(members).slice(0, 6))].filter(usable);
    for (const values of identities.slice(0, 4))
      for (const [outerCode, makeOuter] of outer)
        for (const [innerCode, makeInner] of inner) yield* withText({ ...option, values }, outerCode, makeOuter, innerCode, makeInner);
  }
}

// For a text check: where the text is, not what it says.
function* textLocators({ level, own, labels, text }, candidates) {
  if (level) yield { code: `getByRole('heading', { level: ${level} })`, make: page => page.getByRole('heading', { level: Number(level) }), foundBy: 'Role', quality: level === '1' ? 'Good' : 'Check: the only heading of this level now' };
  for (const { by, css, text: near, inner } of candidates)
    if (css && !inner) yield { code: `locator(${quote(css)})`, make: page => page.locator(css), foundBy: by, quality: by === 'Attribute' ? 'Good' : css.startsWith('#') ? 'Check: uses the element id' : 'Check: uses a class name' };
    else if (css && inner && near !== text) yield near
      ? { code: `locator(${quote(css)}).filter({ hasText: ${quote(near)} }).locator(${quote(inner)})`, make: page => page.locator(css).filter({ hasText: near }).locator(inner), foundBy: by, quality: 'Check: depends on nearby text' }
      : { code: `locator(${quote(css)}).locator(${quote(inner)})`, make: page => page.locator(css).locator(inner), foundBy: by, quality: 'Check: depends on the section around it' };
  if (!own.length) return;
  for (const label of labels)
    for (const near of label.texts)
      for (const box of label.css)
        for (const css of own[0].css)
          yield { code: `locator(${quote(box)}).filter({ hasText: ${quote(near)} }).locator(${quote(css)})`, make: page => page.locator(box).filter({ hasText: near }).locator(css), foundBy: 'Parent', quality: 'Check: depends on nearby text' };
}

// The text as a regular expression that accepts other numbers.
const numbersOpen = text => escapeRegExp(text).replace(/\d(?:\d|\\?[.,](?=\d))*/g, number => /[.,]/.test(number) ? '[\\d.,]+' : '\\d+');

// One of several amounts on the page: told apart by the text around it, otherwise by position.
function* amounts({ own, labels, text }) {
  if (!own.length || !/\d/.test(text) || text.length > 40) return;
  const shape = new RegExp(`^${numbersOpen(text)}$`);
  const tag = own[0].css[own[0].css.length - 1];
  for (const { tag: box, whole } of labels.slice(0, 3)) {
    if (!whole || whole.length > 80 || !hasLetters(whole.replace(text, ''))) continue;
    const around = new RegExp(`^${numbersOpen(whole)}$`);
    yield { code: `locator(${quote(box)}).filter({ hasText: ${around} }).locator(${quote(tag)}).filter({ hasText: ${shape} })`,
      make: page => page.locator(box).filter({ hasText: around }).locator(tag).filter({ hasText: shape }), foundBy: 'Parent', quality: 'Check: depends on nearby text' };
  }
  for (let i = 0; i < 10; i++)
    yield { code: `getByText(${shape}).nth(${i})`, make: page => page.getByText(shape).nth(i), foundBy: 'Text', quality: 'Weak: one of several similar amounts, found by position' };
}

// "Add 2", "Cart (3)", "£15.84": the same locator for any number.
function* anyNumber({ own }, locator) {
  if (locator.next || !['role', 'text'].includes(locator.kind)) return;
  const text = locator.kind === 'role' ? locator.options.name : locator.body;
  if (typeof text !== 'string' || !/\d/.test(text) || !/[^\d\s.,]/.test(text)) return;
  const whole = own[0] && (locator.kind === 'role' ? own[0].name : own[0].leaves.length === 1 && own[0].leaves[0]) === text;
  const body = numbersOpen(text);
  for (const source of whole ? [`^${body}$`, body] : [body]) {
    const pattern = new RegExp(source);
    yield locator.kind === 'role'
      ? { code: role(locator.body, `name: /${source}/`), make: page => page.getByRole(locator.body, { name: pattern }), foundBy: 'Role', quality: 'Good' }
      : { code: `getByText(/${source}/)`, make: page => page.getByText(pattern), foundBy: 'Text', quality: 'Check: breaks if the text around the number changes' };
  }
}

module.exports = { openLab, matchClicks, matchOthers, analyzeActions, VALUE };
