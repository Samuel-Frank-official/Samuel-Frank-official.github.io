// Kleine Helfer für die Oberfläche: Vorlagen, DOM-Abgleich, Blätter, Hinweise.

class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = v => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const show = v => (v === null || v === undefined || v === false || v === true ? '' : v instanceof Raw ? v.s : Array.isArray(v) ? v.map(show).join('') : esc(v));
/** Vorlage, die alles Eingesetzte automatisch entschärft. */
export const html = (s, ...v) => new Raw(s.reduce((a, t, i) => a + t + (i < v.length ? show(v[i]) : ''), ''));
export const raw = s => new Raw(s);

/* DOM-Abgleich: ändert nur, was sich geändert hat. Eingaben und Animationen überleben. */
export function morph(root, markup) {
  const t = document.createElement('template');
  t.innerHTML = String(markup);
  children(root, t.content);
}
function children(old, neu) {
  const keyed = new Map();
  for (const c of old.children) if (c.dataset.key) keyed.set(c.dataset.key, c);
  let cur = old.firstChild;
  for (const n of [...neu.childNodes]) {
    const k = n.dataset?.key;
    let hit = null;
    if (k) hit = keyed.get(k) || null;
    else if (cur && !cur.dataset?.key && cur.nodeName === n.nodeName) hit = cur;
    if (hit && hit.nodeName === n.nodeName) {
      if (hit === cur) cur = cur.nextSibling; else old.insertBefore(hit, cur);
      patch(hit, n);
    } else old.insertBefore(n, cur);
  }
  while (cur) { const x = cur.nextSibling; cur.remove(); cur = x; }
}
function patch(a, b) {
  if (a.nodeType !== 1) { if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue; return; }
  const oldVal = a.getAttribute('value');
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name)) a.removeAttribute(name);
  for (const { name, value } of b.attributes) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  if (a.nodeName === 'INPUT') {
    if (b.getAttribute('value') !== oldVal && b.hasAttribute('value') && a.value !== b.getAttribute('value')) a.value = b.getAttribute('value');
    a.checked = b.hasAttribute('checked');
    return;
  }
  children(a, b);
}

const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const reduced = () => calm.matches;

/** Merkt sich Positionen vor dem Zeichnen und lässt Zeilen danach an ihren neuen Platz gleiten. */
export function slide(root, draw) {
  const before = new Map([...root.querySelectorAll('[data-flip]')].map(e => [e.dataset.key, e.getBoundingClientRect().top]));
  draw();
  if (reduced()) return;
  for (const e of root.querySelectorAll('[data-flip]')) {
    const y = before.get(e.dataset.key), d = y === undefined ? 0 : y - e.getBoundingClientRect().top;
    if (Math.abs(d) > 4 && Math.abs(d) < 900) e.animate([{ transform: `translateY(${d}px)` }, { transform: 'none' }], { duration: 520, easing: 'cubic-bezier(.3,1.35,.5,1)' });
  }
}

/* Blatt von unten (Dialog) */
let current = null;
export function openSheet(view, opts = {}) {
  const d = document.getElementById('sheet');
  current = { view, opts };
  d.className = opts.wide ? 'wide' : '';
  morph(d, view());
  if (!d.open) d.showModal();
  d.scrollTop = 0;
  return current;
}
export const refreshSheet = () => { if (current) morph(document.getElementById('sheet'), current.view()); };
export function closeSheet(result) {
  const d = document.getElementById('sheet'), c = current;
  current = null;
  if (d.open) d.close();
  c?.opts.onClose?.(result);
}
export const sheetOpen = () => !!current;
document.getElementById('sheet').addEventListener('cancel', e => { e.preventDefault(); closeSheet(); });
document.getElementById('sheet').addEventListener('click', e => { if (e.target.id === 'sheet') closeSheet(); });

export const sheetHead = title => html`<header class="sheet-head"><h2 id="sheet-title">${title}</h2>
  <button class="round" data-act="close" aria-label="Schließen">${icon('x')}</button></header>`;

export const ask = ({ title, text, yes, danger }) => new Promise(res => openSheet(() => html`${sheetHead(title)}
  <p>${text}</p><div class="stack"><button class="btn ${danger ? 'danger' : ''}" data-act="answer">${yes}</button>
  <button class="btn quiet" data-act="close">Abbrechen</button></div>`, { onClose: r => res(r === true) }));

let timer;
export function toast(text, bad) {
  // Als Popover liegt der Hinweis auch über einem offenen Blatt.
  const t = document.getElementById('toast');
  t.textContent = text; t.className = bad ? 'bad' : ''; t.hidden = false;
  try { if (t.matches(':popover-open')) t.hidePopover(); t.showPopover(); } catch { /* ältere Browser zeigen ihn normal an */ }
  clearTimeout(timer); timer = setTimeout(() => { try { t.hidePopover(); } catch { /* s. o. */ } t.hidden = true; }, bad ? 6000 : 2600);
}

/** Kartenregen für den Sieg. */
export function rain(colors) {
  if (reduced()) return;
  const box = document.getElementById('rain');
  for (let i = 0; i < 34; i++) {
    const c = document.createElement('i');
    c.textContent = i % 14; c.style.cssText = `left:${Math.random() * 100}%;background:${colors[i % colors.length]}`;
    box.append(c);
    const r = Math.random() * 360;
    c.animate([{ transform: `translateY(-12vh) rotate(${r}deg)` }, { transform: `translateY(112vh) rotate(${r + 420}deg)` }],
      { duration: 1900 + Math.random() * 1800, delay: Math.random() * 900, easing: 'cubic-bezier(.4,.1,.8,.9)', fill: 'backwards' }).onfinish = () => c.remove();
  }
}

const P = {
  cards: '<rect x="3" y="6" width="10" height="14" rx="2.5" transform="rotate(-10 8 13)"/><rect x="11" y="4.5" width="10" height="14" rx="2.5" transform="rotate(9 16 11.5)" fill="var(--icon-fill,none)"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5.2l3.4 2"/>',
  bars: '<path d="M5 20v-7M12 20V5M19 20v-10"/>',
  people: '<circle cx="9" cy="8.5" r="3.5"/><path d="M2.8 20c.4-3.7 3-5.6 6.2-5.6s5.8 1.9 6.2 5.6M16 5.3a3.4 3.4 0 0 1 0 6.4M18 14.8c1.8.7 3 2.4 3.2 5.2"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M18.4 5.6l-2.2 2.2M7.8 16.2l-2.2 2.2"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  more: '<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="4"/>',
  share: '<path d="M12 15V4M8 7.5L12 3.5l4 4M5 12v6.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V12"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  trash: '<path d="M4.5 7h15M9 7V4.5h6V7M6.5 7l1 13h9l1-13"/>',
  pen: '<path d="M4.5 19.5l1-4.5L16 4.5l3.5 3.5L9 18.5z"/>',
  back2: '<path d="M9 6H20v12H9L3 12zM12 9.5l5 5M17 9.5l-5 5"/>',
  copy: '<rect x="8.5" y="8.5" width="11" height="11.5" rx="2.5"/><path d="M15.5 5.5v-.5A1.5 1.5 0 0 0 14 3.5H6A1.5 1.5 0 0 0 4.5 5v8.5A1.5 1.5 0 0 0 6 15"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
};
export const icon = n => raw(`<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n]}</svg>`);

/* Codes: ohne Zeichen, die man verwechselt (0/O, 1/I/L). */
const ABC = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const newCode = n => [...crypto.getRandomValues(new Uint32Array(n))].map(x => ABC[x % ABC.length]).join('');
export const normCode = s => String(s).toUpperCase().replace(/Ä/g, 'AE').replace(/Ö/g, 'OE').replace(/Ü/g, 'UE').replace(/ß|ẞ/g, 'SS').replace(/[^A-Z0-9]/g, '').slice(0, 24);

export const fmtDate = (t, o = { day: 'numeric', month: 'long' }) => new Intl.DateTimeFormat('de-AT', o).format(new Date(t));
export const fmtNum = (n, d = 0) => new Intl.NumberFormat('de-AT', { maximumFractionDigits: d, minimumFractionDigits: d }).format(n);
