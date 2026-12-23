'use strict';
/*
 * Runs inside the recorded page. When the user clicks or focuses an element, it
 * - looks for locators built from what is already on the page, and keeps only those that
 *   match exactly one element: the one in use. They help when the recorder's locator is weak;
 * - copies the page structure as it is at that moment, for locator_lab.js. The copy stays in
 *   memory and has no scripts, styles or password values;
 * - notes if the element can be clicked and if the click changed the page, to tell a click
 *   from a text check.
 *
 * With helpersOnly it only returns its helper functions, which locator_lab.js uses too.
 */
module.exports = function probe({ binding, testIds, helpersOnly }) {
  const INTERACTIVE = 'button,select,input,[role=button],[role=checkbox],[role=radio],a,[role=link]';
  const OWN_ATTRIBUTES = ['name', 'aria-label', 'href', 'title', 'alt', 'placeholder', 'for', 'aria-controls'];
  const SKIPPED_DATA = /^data-(v-|react|radix|headlessui|bs-|state|toggle|index|key|focus|ng|testid$|test-id$|test$|qa$|cy$)/;
  const PARENT_LEVELS = 10;

  const quote = value => `"${value.replace(/["\\]/g, '\\$&')}"`;
  const clean = text => (text || '').replace(/\s+/g, ' ').trim();
  const parentOf = el => el.parentElement || (el.getRootNode() instanceof ShadowRoot ? el.getRootNode().host : null);

  // Long numbers and hashes usually change between runs or environments.
  const stable = value => value.length > 0 && value.length <= 80 && !/\d{3,}/.test(value) && !/\n/.test(value)
    && !value.split(/[^A-Za-z0-9]+/).some(looksGenerated);
  // CSS modules add a hash after "__": card_title__d-X-K. A plain "card__title" is not one.
  function hashedClass(name) {
    const tail = (/__([\w-]{4,10})$/.exec(name) || [])[1];
    return Boolean(tail) && (/module_/i.test(name) || /[A-Z\d]/.test(tail) && !/^[a-z]{2,}([A-Z][a-z]+)*\d?$/.test(tail));
  }
  function looksGenerated(part) {
    if (part.length < 4) return false;
    if (/\d/.test(part) && /[A-Za-z]/.test(part) && !/^[A-Za-z]+\d{1,2}$/.test(part)) return true;
    return part.length <= 8 && (part.match(/[A-Z]/g) || []).length >= 2 && /[a-z]/.test(part) && !/^([A-Z]?[a-z]{2,})([A-Z][a-z]{2,})+$/.test(part);
  }

  const UTILITY = /^-?(d|p|m|w|h|z|gap|p[xytblrse]|m[xytblrse]|min|max|text|bg|border|rounded|flex|grid|items|justify|content|self|col|order|font|leading|tracking|shadow|opacity|inline|overflow|cursor|float|align|space|duration|transition|ease|top|left|right|bottom|inset)-|:|\[|\//;
  const STATE = /^(is|has)-|(^|-)(active|selected|hover|focus|focused|open|opened|close|closed|disabled|enabled|show|shown|hide|hidden|visible|collapsed|expanded|loading|checked|current)$/i;
  const GENERATED_PREFIX = /^(css|sc|jss|jsx|emotion|svelte|chakra|ng|_ng\w*|mui)-|^_|^ng[A-Z]/;
  const GENERIC = /^(btn|button|icon|fa|fas|far|fab|material-icons|row|container|item|box|wrapper|inner|content|flex|grid|block|inline|relative|absolute|fixed|sticky|table|link|image|img)$/i;
  function classes(el) {
    return [...el.classList].filter(name => /^[A-Za-z][\w-]*$/.test(name) && !UTILITY.test(name) && !STATE.test(name)
      && !GENERATED_PREFIX.test(name) && !hashedClass(name) && !name.split(/[-_]+/).some(looksGenerated) && !/\d{2,}/.test(name));
  }
  const specific = name => !GENERIC.test(name) && (/[-_]/.test(name) || name.length >= 8);

  // Playwright's CSS engine looks into open shadow roots, so the uniqueness check does too.
  function query(css, root = document) {
    const found = [...root.querySelectorAll(css)];
    for (const el of root.querySelectorAll('*')) if (el.shadowRoot) found.push(...query(css, el.shadowRoot));
    return found;
  }
  function only(css, el, root) {
    try {
      const found = query(css, root);
      return found.length === 1 && found[0] === el;
    } catch { return false; }
  }

  function attributes(el) {
    const tag = el.localName;
    const found = [];
    const add = (name, value) => {
      if (value && stable(value)) found.push(`${tag}[${name}=${quote(value)}]`);
    };
    for (const name of OWN_ATTRIBUTES) {
      const value = el.getAttribute(name);
      if (name === 'href' && (!value || /^(#|javascript:|data:|blob:)|[?&]\w*(token|session|sid|key|code)\w*=/i.test(value))) continue;
      add(name, value);
    }
    if (el.name && ['radio', 'checkbox'].includes(el.type) && el.getAttribute('value') && stable(el.name) && stable(el.getAttribute('value')))
      found.unshift(`${tag}[name=${quote(el.name)}][value=${quote(el.getAttribute('value'))}]`);
    for (const { name, value } of el.attributes)
      if (name.startsWith('data-') && !SKIPPED_DATA.test(name) && !testIds.includes(name) && !/^(true|false|\d*)$/.test(value)) add(name, value);
    return found;
  }

  // An icon inside a nameless button, for example button:has(i.icon-gear).
  function icons(el) {
    const tag = el.localName;
    const found = [];
    for (const child of [...el.querySelectorAll('i,span,svg,use,img')].slice(0, 5)) {
      const link = child.getAttribute('href') || child.getAttribute('xlink:href');
      if (child.localName === 'use' && link && stable(link)) found.push(`${tag}:has(use[${child.hasAttribute('href') ? 'href' : 'xlink\\:href'}=${quote(link)}])`);
      const file = child.localName === 'img' && (child.getAttribute('src') || '').split(/[?#]/)[0].split('/').pop();
      if (file && !child.src.startsWith('data:') && stable(file)) found.push(`${tag}:has(img[src*=${quote(file)}])`);
      for (const name of classes(child).filter(specific)) found.push(`${tag}:has(${child.localName}.${name})`);
    }
    return found;
  }

  const byClass = (el, names) => names.sort((a, b) => b.length - a.length).map(name => `${el.localName}.${name}`);

  function headingOf(parent, el) {
    const visible = node => node && !node.contains(el) && clean(node.textContent).length <= 60 && clean(node.textContent);
    if (parent.localName === 'tr' || parent.getAttribute('role') === 'row') {
      const cells = [...parent.children].map(visible).filter(Boolean);
      return cells.find(text => /\p{L}/u.test(text)) || cells[0] || '';
    }
    for (const node of parent.querySelectorAll('h1,h2,h3,h4,h5,h6,[role=heading],legend,caption,label,strong,b,[class*=title],[class*=name]')) {
      const text = visible(node);
      if (text && /\p{L}/u.test(text)) return text;
    }
    return '';
  }

  // "Inside the card named SAVE20": the nearest parent that can be told apart, then the element in it.
  function parents(el) {
    const found = [];
    const own = [...attributes(el), ...icons(el), ...byClass(el, classes(el))];
    if (el.getAttribute('role')) own.push(`${el.localName}[role=${quote(el.getAttribute('role'))}]`);
    own.push(el.localName);
    let parent = parentOf(el);
    for (let level = 0; parent && parent !== document.body && parent !== document.documentElement && level < PARENT_LEVELS; level++, parent = parentOf(parent)) {
      const inner = own.find(css => only(css, el, parent));
      if (!inner) break; // every wider parent has the same twins
      const testId = testIds.map(name => parent.getAttribute(name)).find(Boolean);
      if (testId && stable(testId) && only(testIds.map(name => `[${name}=${quote(testId)}]`).join(','), parent)) { found.push({ by: 'Parent', testId, inner }); continue; }
      if (parent.id && stable(parent.id) && only(`#${CSS.escape(parent.id)}`, parent)) { found.push({ by: 'Parent', css: `#${CSS.escape(parent.id)}`, inner }); continue; }
      const named = attributes(parent).find(css => only(css, parent));
      if (named) { found.push({ by: 'Parent', css: named, inner }); continue; }
      const text = headingOf(parent, el);
      if (!text) continue;
      const boxes = [...byClass(parent, classes(parent))];
      if (['tr', 'li', 'article', 'section', 'fieldset', 'form', 'dialog', 'table'].includes(parent.localName)) boxes.unshift(parent.localName);
      if (parent.getAttribute('role')) boxes.unshift(`[role=${quote(parent.getAttribute('role'))}]`);
      const box = boxes.find(css => {
        const same = query(css).filter(node => clean(node.textContent).toLowerCase().includes(text.toLowerCase()));
        return same.length === 1 && same[0] === parent;
      });
      if (box) found.push({ by: 'Parent', css: box, text, inner });
    }
    return found;
  }

  function describe(el) {
    const names = classes(el);
    const unique = (by, list) => list.filter(css => only(css, el)).map(css => ({ by, css }));
    return [
      ...unique('Attribute', attributes(el)),
      ...unique('CSS', [...(el.id && stable(el.id) ? [`#${CSS.escape(el.id)}`] : []), ...byClass(el, names.filter(specific)), ...icons(el)]),
      ...parents(el),
      ...unique('CSS', byClass(el, names)),
    ].slice(0, 6);
  }

  if (helpersOnly) return { classes, stable, clean, attributes, byClass };

  // ---------- Copy of the page ----------

  const VOID = /^(area|base|br|col|embed|hr|img|input|link|meta|param|source|track|wbr)$/;
  const DROPPED = /^(script|style|link|meta|noscript|template|title|base)$/;
  const escape = text => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');

  function copyPage(target) {
    const out = [];
    const visit = node => {
      if (node.nodeType === Node.TEXT_NODE) { out.push(escape(node.data)); return; }
      if (node.nodeType !== Node.ELEMENT_NODE || DROPPED.test(node.localName) || node.localName.startsWith('x-pw-')) return;
      const style = getComputedStyle(node);
      out.push('<', node.localName);
      for (const { name, value } of node.attributes) {
        if (/^(on|style$|srcset$|srcdoc$|autofocus$)/i.test(name) || !/^[\w:.-]+$/.test(name)) continue;
        if (name === 'src' && node.localName !== 'img' || name === 'value' && node.type === 'password') continue;
        out.push(` ${name}="${escape(value)}"`);
      }
      out.push(` style="display:${style.display};visibility:${style.visibility}"`);
      if (node === target) out.push(' data-huong-item="0"');
      out.push('>');
      if (VOID.test(node.localName)) return;
      if (node.shadowRoot) {
        out.push('<template shadowrootmode="open">');
        node.shadowRoot.childNodes.forEach(visit);
        out.push('</template>');
      }
      if (!/^(iframe|textarea)$/.test(node.localName)) node.childNodes.forEach(visit);
      out.push(`</${node.localName}>`);
    };
    visit(document.documentElement);
    return `<!doctype html>${out.join('')}`;
  }

  // ---------- Click or text check ----------

  const CLICKABLE = `${INTERACTIVE},textarea,label,summary,option,[onclick],[contenteditable=""],[contenteditable=true],[role=tab],[role=menuitem],[role=option],[role=switch],[role=combobox],[role=treeitem],[tabindex]:not([tabindex="-1"])`;
  const RECORDER_CURSOR = 'data-pw-cursor';
  const WATCH_MS = 700;
  const NOISE_MS = 3000;
  const MAX_TEXT = 80;
  const noisy = new Map(); // element -> last time it changed by itself
  let watching = null;

  function clickable(el) {
    for (let up = el; up; up = parentOf(up)) if (up.matches(CLICKABLE)) return 'yes';
    // Changes inside a web component are not seen, so its text is not certain either.
    return cursorOf(el) === 'pointer' || el.getRootNode() !== document ? 'maybe' : 'no';
  }

  // The recorder shows its own cursor over the page, so it is taken off for this reading.
  function cursorOf(el) {
    const shown = document.body && document.body.getAttribute(RECORDER_CURSOR);
    if (shown) document.body.removeAttribute(RECORDER_CURSOR);
    const { cursor } = getComputedStyle(el);
    if (shown) document.body.setAttribute(RECORDER_CURSOR, shown);
    return cursor;
  }

  // The text exactly under the pointer. Empty when the user clicked beside it. Of a long text
  // with other elements in it, only the clicked part.
  function textAt(event, el) {
    for (const node of el.childNodes) {
      if (node.nodeType !== Node.TEXT_NODE || !clean(node.data)) continue;
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const box of range.getClientRects())
        if (event.clientX >= box.left && event.clientX <= box.right && event.clientY >= box.top && event.clientY <= box.bottom)
          return clean(el.textContent.length > MAX_TEXT ? node.data : el.textContent);
    }
    return '';
  }

  const observer = new MutationObserver(changes => {
    const now = Date.now();
    for (const { target, attributeName } of changes) {
      const el = target.nodeType === Node.ELEMENT_NODE ? target : target.parentElement;
      if (!el || el.localName.startsWith('x-pw-') || el === document.documentElement || attributeName === RECORDER_CURSOR) continue;
      if (watching && !(now - noisy.get(el) < NOISE_MS)) watching.changed = true;
      if (!watching) noisy.set(el, now);
    }
  });
  const observe = () => observer.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  if (document.documentElement) observe(); else addEventListener('DOMContentLoaded', observe);

  function watchEffect(token) {
    const current = watching = { changed: false };
    const url = location.href;
    setTimeout(() => {
      if (watching === current) watching = null;
      window[binding]({ kind: 'effect', token, changed: current.changed || location.href !== url });
    }, WATCH_MS);
  }

  // ---------- Events ----------

  // Personal data by what the page says about the field, so it works in any language.
  function personal(el) {
    const uses = (el.getAttribute('autocomplete') || '').toLowerCase().split(/\s+/);
    if (el.type === 'email' || el.getAttribute('inputmode') === 'email' || uses.includes('email')) return 'email';
    if (el.type === 'tel' || uses.some(use => /^tel(-|$)/.test(use))) return 'phone';
    return uses.some(use => /^cc-/.test(use)) ? 'card' : '';
  }

  const now = Date.now.bind(Date); // kept, because a page can replace its clock
  const secret = new WeakSet(); // still a password after "show password" makes it a text field
  let last;
  let pressed;
  function report(kind, event) {
    const at = now();
    const deepest = event.composedPath()[0];
    let el = deepest;
    for (const field of query('input[type=password]')) secret.add(field);
    if (!(el instanceof Element) || el.localName.startsWith('x-pw-')) return;
    // The recorder also moves up from an icon or text to the button around it.
    if (!el.matches('input,textarea,select'))
      for (let up = el; up; up = parentOf(up)) if (up.matches(INTERACTIVE)) { el = up; break; }
    if (kind === 'focus' && el === last) return; // the click on it was already reported
    last = el;
    const data = { kind, at, tag: el.localName, password: secret.has(el), personal: personal(el), frame: window !== top, candidates: [], token: `${Date.now()}-${Math.random()}` };
    try { data.candidates = describe(el); } catch { /* keep the recorder's locator */ }
    try { data.copy = copyPage(el); } catch { /* go on without the comparison */ }
    if (kind === 'pointer') {
      data.clickable = clickable(deepest);
      data.text = textAt(event, deepest);
      const link = el.closest('a[href]');
      if (link && /^http/.test(link.href) && !link.hasAttribute('download')) data.link = link.href;
      // Playwright's recorder leaves these to the browser, and a click in a text field only sets the focus.
      data.quiet = el.localName === 'select' || el.localName === 'option' || el.localName === 'textarea' || el.isContentEditable
        || el.localName === 'input' && !/^(button|submit|reset|image|checkbox|radio)$/.test(el.type);
      pressed = event.button === 0 ? data.token : null;
      watchEffect(data.token);
    }
    window[binding](data);
  }
  addEventListener('pointerdown', event => report('pointer', event), true);
  // A press that ends in a click. Dragging, scrolling and keyboard clicks are not included.
  addEventListener('click', event => {
    if (pressed && event.isTrusted && event.detail) window[binding]({ kind: 'clicked', token: pressed });
    pressed = null;
  }, true);
  addEventListener('focusin', event => report('focus', event), true);
  addEventListener('keydown', () => window[binding]({ kind: 'key', at: now() }), true); // the time only, never the key
};
