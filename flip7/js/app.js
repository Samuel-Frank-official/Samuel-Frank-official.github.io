import { firebaseConfig } from './config.js';
import { EDITIONS, DEFAULT_RULES, cleanRules, scoreEntry, standings, rulesText, modLabel, signed, num } from './rules.js';
import { computeStats, perMonth } from './stats.js';
import { qrSvg } from './qr.js';
import { html, raw, morph, slide, openSheet, refreshSheet, closeSheet, sheetOpen, sheetHead, ask, toast, rain, icon, newCode, normCode, fmtDate, fmtNum } from './ui.js';

const PLAYER_COLORS = ['#F2557A', '#1FA2A6', '#8A4FE0', '#F07A1C', '#3E7BFA', '#5FA82A', '#D64BC0', '#C49000', '#17A673', '#E2483D', '#5A6BD8', '#9A7B4F'];
const CARD_COLORS = ['#2B1140', '#8A6D3B', '#A67C00', '#D6336C', '#0B7F86', '#2B8A3E', '#7B2FBE', '#C2410C', '#4F7F0A', '#D9480F', '#C92A2A', '#3B5BDB', '#495057', '#0B6E99'];
const $app = document.getElementById('app');
const $nav = document.getElementById('nav');

const mem = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('flipbuch-' + k)) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('flipbuch-' + k, JSON.stringify(v)); } catch { /* egal */ } },
};

/** Die Demo gilt nur für diesen Tab, damit sie später nicht am Gerät kleben bleibt. */
const demoFlag = v => { try { if (v === undefined) return sessionStorage.getItem('flipbuch-demo-an') === '1'; if (v) sessionStorage.setItem('flipbuch-demo-an', '1'); else sessionStorage.removeItem('flipbuch-demo-an'); } catch { /* egal */ } return false; };

let S = null; // Speicher
const st = {
  me: undefined, note: '', busy: false, fresh: false,
  config: null, players: null, groups: null, open: null, sessions: null, games: null, codes: null, one: {}, ses: {},
  login: '', neu: null, setup: null,
  tab: 'rang', session: null, pick: null, at: null, ed: 'alle', group: 'alle', sort: 'wins',
};
const isAdmin = () => st.me?.role === 'admin';
const isGuest = () => st.me?.role === 'guest';

/* ---------- Daten ---------- */
const subs = new Map();
const need = (key, start) => { if (!subs.has(key)) subs.set(key, start()); };
const dropSubs = () => { subs.forEach(f => f()); subs.clear(); Object.assign(st, { config: null, players: null, groups: null, open: null, sessions: null, games: null, codes: null, one: {}, ses: {} }); };
const byId = list => Object.fromEntries(list.map(x => [x.id, x]));
const put = k => list => { st[k] = byId(list); draw(); };

const needBase = () => {
  if (isGuest()) return;
  need('config', () => S.watch('app/config', c => { st.config = c || {}; draw(); }));
  need('players', () => S.watchAll('players', put('players')));
  need('groups', () => S.watchAll('groups', put('groups')));
  need('open', () => S.watchAll('sessions', put('open'), ['open', true]));
};
const needAll = () => {
  need('sessions', () => S.watchAll('sessions', put('sessions')));
  need('games', () => S.watchAll('games', put('games')));
};
const needGame = id => { if (id && !st.games?.[id]) need('game:' + id, () => S.watch('games/' + id, g => { st.one[id] = g; draw(); })); };
const needSession = id => need('ses:' + id, () => S.watch('sessions/' + id, s => { st.ses[id] = s; draw(); }));
const game = id => st.games?.[id] ?? st.one[id];
const session = id => st.sessions?.[id] ?? st.open?.[id] ?? st.ses[id];

const nameOf = (id, g) => st.players?.[id]?.name ?? g?.names?.[id]?.n ?? 'Unbekannt';
const colorOf = (id, g) => PLAYER_COLORS[(st.players?.[id]?.color ?? g?.names?.[id]?.c ?? 0) % PLAYER_COLORS.length];
const list = o => Object.values(o || {});
const activePlayers = () => list(st.players).filter(p => !p.archived).sort((a, b) => a.name.localeCompare(b.name, 'de'));
const activeGroups = () => list(st.groups).filter(g => !g.archived).sort((a, b) => a.name.localeCompare(b.name, 'de'));
const baseRules = ed => cleanRules(ed, st.config?.rules?.[ed] || DEFAULT_RULES[ed]);
const tidy = g => ({ ...g, rules: cleanRules(g.edition, g.rules), order: g.order || [], r: g.r || {} });
const and = a => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' und ' + a.at(-1));

/* ---------- Navigation ---------- */
const route = () => { const [, a = 'spiel', b] = location.hash.startsWith('#/') ? location.hash.split('/') : ['', 'spiel']; return { page: a || 'spiel', id: b }; };
const go = h => { location.hash = h; };

let queued = false;
function draw() { if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; paint(); }); } }

const setTheme = ed => {
  document.documentElement.dataset.ed = ed;
  document.querySelector('meta[name=theme-color]').content = ed === 'fies' ? '#3C1470' : '#FFC21A';
};

let lastPage = '';
function paint() {
  if (!S || st.me === undefined) return;
  let r = route(), view, theme = 'normal', nav = true;
  if (!st.me) { nav = false; view = st.fresh ? viewSetup() : viewLogin(); }
  else {
    needBase();
    if (isGuest() && r.page !== 'einstellungen' && r.page !== 'partie') r = { page: 'spiel' };
    if (!isAdmin() && r.page === 'neu') r = { page: 'spiel' };
    if (r.page === 'spiel') { const x = pageGame(); view = x.view; theme = x.ed; }
    else if (r.page === 'partie') { const x = pageOldGame(r.id); view = x.view; theme = x.ed; }
    else if (r.page === 'neu') { view = pageNew(); theme = st.neu.edition; }
    else if (r.page === 'verlauf') { needAll(); view = pageHistory(); }
    else if (r.page === 'statistik') { needAll(); view = pageStats(); theme = st.ed === 'fies' ? 'fies' : 'normal'; }
    else if (r.page === 'leute') view = pagePeople();
    else view = pageSettings();
    nav = !isGuest() && r.page !== 'neu';
  }
  setTheme(theme);
  const key = st.me ? r.page + (r.id || '') : 'login';
  const page = html`<div class="page p-${st.me ? r.page : 'login'}" data-key="${key}">${view}</div>`;
  slide($app, () => morph($app, page));
  if (key !== lastPage) { scrollTo(0, 0); lastPage = key; }
  $nav.hidden = !nav;
  document.body.classList.toggle('with-nav', nav);
  if (nav) morph($nav, html`${[['spiel', 'cards', 'Spiel'], ['verlauf', 'clock', 'Verlauf'], ['statistik', 'bars', 'Statistik'], ['leute', 'people', 'Leute']].map(([p, i, t]) =>
    html`<a href="#/${p}" ${raw(p === r.page || (p === 'verlauf' && r.page === 'partie') ? 'aria-current="page"' : '')}>${icon(i)}<span>${t}</span></a>`)}`);
  refreshSheet();
}

/* ---------- Bausteine ---------- */
const face = n => html`<i class="mc" style="--c:${CARD_COLORS[n]}">${n}</i>`;
const mod = m => html`<i class="mc mod ${m === 'x2' || m[0] === '+' ? 'good' : 'evil'}">${modLabel(m)}</i>`;
function hand(e, res) {
  if (!e) return html`<span class="open">noch offen</span>`;
  if (e.b) return html`<i class="mc bust"></i><b class="bad">Verzockt</b>${(e.m || []).map(mod)}${res.pts ? html`<b>${signed(res.pts)}</b>` : ''}`;
  return html`${[...(e.c || [])].sort((a, b) => a - b).map(face)}${(e.m || []).map(mod)}<b>${signed(res.pts)}</b>${res.flip ? html`<em class="flag">Flip 7</em>` : ''}`;
}
const top = (title, actions = '', sub = '') => html`<header class="top"><div><h1>${title}</h1>${sub ? html`<p>${sub}</p>` : ''}</div><div class="acts">${actions}</div></header>`;
const gear = () => html`<a class="round" href="#/einstellungen" aria-label="Einstellungen">${icon('gear')}</a>`;
const segs = (name, val, opts, label) => html`<div class="segs" role="group" aria-label="${label}">${opts.map(([v, t]) => html`<button data-act="seg" data-name="${name}" data-arg="${v}" aria-pressed="${String(v === val)}">${t}</button>`)}</div>`;
const demoBar = () => (S.mode === 'demo' ? html`<aside class="demo"><span>Demo, alles erfunden</span><button class="link" data-act="demoRole">${isAdmin() ? 'Als Zuschauer ansehen' : 'Zurück zum Admin'}</button></aside>` : '');

/* ---------- Anmelden und Einrichten ---------- */
function fan(text, n = 7) {
  const len = Math.max(n, text.length);
  return html`<div class="fan" style="--n:${len}" aria-hidden="true">${Array.from({ length: len }, (_, i) => html`<div class="fc ${text[i] ? 'up' : ''}" style="--i:${i};--c:${CARD_COLORS[(i * 5 + 3) % 14]}"><i></i><b>${text[i] || ''}</b></div>`)}</div>`;
}
function viewLogin() {
  const code = normCode(st.login), cfg = S.mode === 'none';
  return html`${fan(code)}<h1 class="logo">Flipbuch</h1>
  ${cfg ? html`<p class="lead">Punkte, Runden und Statistiken für eure Flip-7-Abende.</p>
    <div class="card"><h2>Noch nicht mit Firebase verbunden</h2><p>Damit alle dieselben Punkte sehen, fehlt noch die Konfiguration in <code>js/config.js</code>. Wie das geht, steht in der <code>README.md</code> im selben Ordner.</p>
    <button class="btn" data-act="demo">Demo ausprobieren</button></div>`
    : html`<p class="lead">Gib deinen Code ein, dann siehst du alle Punkte live.</p>
    <form class="login" data-submit="login"><label for="code">Familien-, Admin- oder Sitzungscode</label>
    <input id="code" data-input="code" value="${st.login}" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go" aria-describedby="note">
    <p id="note" class="note" role="alert">${st.note}</p>
    <button class="btn" ${raw(st.busy ? 'disabled' : '')}>${st.busy ? 'Moment…' : 'Aufdecken'}</button></form>`}`;
}
function viewSetup() {
  const s = st.setup ||= { family: '', name: '', code: newCode(7), admin: newCode(14) };
  return html`${fan(normCode(s.code))}<h1 class="logo">Einrichten</h1>
  <p class="lead">Das machst du genau einmal. Danach kommt nur noch rein, wer einen Code hat.</p>
  <form class="card" data-submit="setup">
    <label for="s-fam">Wie heißt eure Gruppe?</label><input id="s-fam" data-input="setup" data-k="family" value="${s.family}" required maxlength="30" placeholder="z. B. Familie Muster">
    <label for="s-name">Dein Name</label><input id="s-name" data-input="setup" data-k="name" value="${s.name}" required maxlength="24" autocomplete="given-name">
    <label for="s-code">Familien-Code (zum Zuschauen)</label><input id="s-code" class="mono" data-input="setup" data-k="code" value="${s.code}" required maxlength="24" autocapitalize="characters" spellcheck="false">
    <small>Mindestens 7 Zeichen, nur Buchstaben und Ziffern. Ein zufälliger Code ist sicherer als ein erratbares Wort.</small>
    <p class="note" role="alert">${st.note}</p>
    <button class="btn" ${raw(st.busy ? 'disabled' : '')}>${st.busy ? 'Moment…' : 'Einrichten'}</button>
  </form>`;
}

/* ---------- Spiel ---------- */
function pageGame() {
  let ses;
  if (isGuest()) { needSession(st.me.session); ses = st.ses[st.me.session]; if (ses === undefined) return { ed: 'normal', view: loading() }; }
  else {
    if (!st.open || !st.config) return { ed: 'normal', view: loading() };
    const open = list(st.open).sort((a, b) => b.at - a.at);
    ses = st.open[st.session] || open[0];
  }
  if (!ses) return { ed: 'normal', view: pageIdle() };
  needGame(ses.game);
  const g0 = game(ses.game);
  if (g0 === undefined) return { ed: 'normal', view: loading() };
  if (!g0) return { ed: 'normal', view: pageIdle(ses) };
  const g = tidy(g0), others = isGuest() ? [] : list(st.open).sort((a, b) => b.at - a.at);
  return { ed: g.edition, view: html`${demoBar()}${others.length > 1 ? html`<div class="chips" role="group" aria-label="Offene Sitzungen">${others.map(o => html`<button class="chip" data-act="session" data-arg="${o.id}" aria-pressed="${String(o.id === ses.id)}">${o.name}</button>`)}</div>` : ''}${gameView(g, ses, true)}` };
}
const loading = () => html`<p class="loading">Karten werden gemischt…</p>`;
function pageIdle(ses) {
  const n = activePlayers().length;
  return html`${demoBar()}${top(st.config?.family || 'Flipbuch', isGuest() ? '' : gear())}
  <div class="idle">${fan('')}
    <p class="lead">${isGuest() ? 'Diese Sitzung gibt es nicht mehr.' : isAdmin() ? (n ? 'Gerade läuft kein Spiel.' : 'Trag zuerst ein, wer mitspielt.') : 'Gerade läuft kein Spiel. Sobald jemand startet, siehst du die Punkte hier.'}</p>
    ${isAdmin() ? html`<a class="btn" href="#/${n ? 'neu' : 'leute'}">${n ? 'Neues Spiel' : 'Mitglieder anlegen'}</a>` : ''}
    ${ses && isAdmin() ? html`<button class="btn quiet" data-act="endSession" data-arg="${ses.id}">Sitzung beenden</button>` : ''}
  </div>`;
}
function pageOldGame(id) {
  needGame(id);
  const g0 = game(id);
  if (g0 === undefined) return { ed: 'normal', view: loading() };
  if (!g0) return { ed: 'normal', view: html`${top('Nicht gefunden')}<p class="lead">Dieses Spiel wurde gelöscht.</p>` };
  if (!isGuest() && !session(g0.session)) needSession(g0.session);
  return { ed: g0.edition, view: gameView(tidy(g0), session(g0.session) || null, false) };
}

function gameView(g, ses, live) {
  const s = standings(g), done = g.status === 'done', tab = st.tab, now = s.rounds[s.cur - 1];
  const winners = done ? (g.winners?.length ? g.winners : s.leaders) : [];
  const title = done ? (winners.length > 1 ? 'Unentschieden' : nameOf(winners[0], g)) : `Durchgang ${s.cur}`;
  const sub = done
    ? (winners.length > 1 ? `${and(winners.map(w => nameOf(w, g)))} teilen sich den Sieg mit ${num(s.top)} Punkten` : `gewinnt mit ${num(s.top)} Punkten nach ${s.rounds.length} ${s.rounds.length === 1 ? 'Durchgang' : 'Durchgängen'}`)
    : `${EDITIONS[g.edition].name}${g.rules.brutal ? ' brutal' : ''}${g.rules.target ? `, bis ${g.rules.target} Punkte` : ''}${g.rules.maxRounds ? `, höchstens ${g.rules.maxRounds} Durchgänge` : ''}`;
  const max = Math.max(g.rules.target || 0, s.top, 1);
  return html`
  ${live ? '' : html`<a class="back" href="#/${isGuest() ? 'spiel' : 'verlauf'}">${icon('back')} ${isGuest() ? 'Zur Sitzung' : 'Verlauf'}</a>`}
  <header class="top ${done ? 'won' : ''}"><div><h1>${title}</h1><p>${sub}</p></div>
    <div class="acts">${isAdmin() ? html`<button class="round" data-act="menu" data-arg="${g.id}" aria-label="Spielmenü">${icon('more')}</button>` : ''}${live ? (isGuest() ? html`<a class="round" href="#/einstellungen" aria-label="Einstellungen">${icon('gear')}</a>` : gear()) : ''}</div></header>
  ${ses ? html`<button class="ticket ${live ? 'live' : ''}" data-act="share" data-arg="${ses.code}" data-name="${ses.name}" data-role="guest"><span><b>${ses.name}</b>${live ? html`<span class="sr">, Code zum Mitschauen teilen</span>` : html`<small>${fmtDate(g.at, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</small>`}</span><span class="code">${ses.code}</span>${icon('share')}</button>` : ''}
  <div class="gtabs">${segs('tab', tab, [['rang', 'Rangliste'], ['zettel', 'Zettel'], ['kurve', 'Kurve']], 'Ansicht')}</div>
  <div class="gcols" data-tab="${tab}">
    <section class="g-rang" aria-label="Rangliste"><ol class="rows">${s.sorted.map((p, i) => {
      const r = now.scores[p], lead = !done && i === 0 && s.top > 0 && s.leaders.length === 1;
      return html`<li data-key="${p}" data-flip class="${lead ? 'lead-row' : ''}"><button class="row ${winners.includes(p) ? 'winner' : ''}" data-act="player" data-arg="${p}" data-game="${g.id}" style="--c:${colorOf(p, g)};--p:${Math.max(0, Math.min(100, s.totals[p] / max * 100)).toFixed(1)}%">
        <span class="rank">${s.rank[p]}</span><span class="who"><b>${nameOf(p, g)}</b><span class="hand">${hand(r.entry, r)}${r.hits ? html`<b class="bad">${signed(-r.hits)} abgezogen</b>` : ''}</span></span><span class="pts">${num(s.totals[p])}</span></button></li>`;
    })}</ol></section>
    <div class="g-side"><section class="g-zettel" aria-label="Zettel">${sheetTable(g, s)}</section>
    <section class="g-kurve" aria-label="Punktekurve">${curve(g, s)}</section></div>
    ${isAdmin() && (live || !done) ? html`<div class="cta">${gameActions(g, s, ses, done)}</div>` : ''}
  </div>
  ${live && ses?.games?.length > 1 ? html`<h2>Davor in dieser Sitzung</h2><ul class="hist">${ses.games.filter(x => x !== g.id).reverse().map(id => { needGame(id); const o = game(id); return o ? histRow(tidy(o)) : ''; })}</ul>` : ''}`;
}
function gameActions(g, s, ses, done) {
  if (done) return html`<button class="btn" data-act="rematch" data-arg="${g.id}">Revanche</button><div class="pair"><a class="btn quiet" href="#/neu">Andere Leute</a>${ses?.open ? html`<button class="btn quiet" data-act="endSession" data-arg="${ses.id}">Sitzung beenden</button>` : ''}</div>`;
  if (s.over && !s.tie) return html`<button class="btn" data-act="finish" data-arg="${g.id}">${nameOf(s.leaders[0], g)} gewinnt, Spiel beenden</button><button class="btn quiet" data-act="next" data-arg="${g.id}">Weiterspielen</button>`;
  if (s.over) return html`<button class="btn" data-act="next" data-arg="${g.id}">Gleichstand, Durchgang ${s.cur + 1}</button><button class="btn quiet" data-act="finish" data-arg="${g.id}">Sieg teilen</button>`;
  if (s.complete) return html`<button class="btn" data-act="next" data-arg="${g.id}">Durchgang ${s.cur + 1} starten</button>`;
  const some = s.missing.length < g.order.length;
  return html`<button class="btn" data-act="enter" data-arg="${s.missing[0]}" data-game="${g.id}">Punkte für ${nameOf(s.missing[0], g)}</button>${some && s.missing.length > 1 ? html`<button class="btn quiet" data-act="restBust" data-arg="${g.id}">Die anderen ${s.missing.length} haben verzockt</button>` : ''}`;
}
function sheetTable(g, s) {
  return html`<div class="pad"><table><caption class="sr">Punkte pro Durchgang</caption><thead><tr><th scope="col"><span class="sr">Durchgang</span></th>${g.order.map(p => html`<th scope="col" style="--c:${colorOf(p, g)}">${nameOf(p, g)}</th>`)}</tr></thead>
  <tbody>${s.rounds.map(r => html`<tr><th scope="row">${r.no}</th>${g.order.map(p => {
    const c = r.scores[p], t = !c.entry ? '·' : c.bust && !c.pts ? '✕' : num(c.pts);
    const cls = !c.entry ? 'none' : c.bust ? 'bust' : c.flip ? 'flip' : '';
    const label = `${nameOf(p, g)}, Durchgang ${r.no}: ${!c.entry ? 'offen' : c.bust ? 'verzockt' : c.pts + ' Punkte'}${c.flip ? ', Flip 7' : ''}`;
    return html`<td class="${cls}">${isAdmin() ? html`<button data-act="enter" data-arg="${p}" data-round="${r.no}" data-game="${g.id}" aria-label="${label}">${t}</button>` : html`<span aria-label="${label}">${t}</span>`}</td>`;
  })}</tr>`)}</tbody>
  <tfoot><tr><th scope="row">Σ</th>${g.order.map(p => html`<td>${num(s.totals[p])}</td>`)}</tr></tfoot></table></div>
  <p class="legend"><span class="k flip">39</span> Flip 7 <span class="k bust">✕</span> verzockt${isAdmin() ? html`<span>Zum Ausbessern antippen.</span>` : ''}</p>`;
}
function curve(g, s) {
  const rounds = s.rounds.filter(r => g.order.some(p => r.scores[p].entry));
  if (rounds.length < 2) return html`<p class="empty">Die Kurve gibt es ab dem zweiten Durchgang.</p>`;
  const W = 340, H = 230, L = 34, R = 12, T = 14, B = 26, n = rounds.length;
  const vals = rounds.flatMap(r => g.order.map(p => r.after[p]));
  const hi = Math.max(g.rules.target || 0, ...vals) * 1.04 || 1, lo = Math.min(0, ...vals);
  const x = i => L + (W - L - R) * i / n, y = v => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
  const pick = g.order.includes(st.pick) ? st.pick : s.sorted[0];
  const path = p => 'M' + [[0, 0], ...rounds.map((r, i) => [i + 1, r.after[p]])].map(([i, v]) => `${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('L');
  const stepY = [10, 20, 25, 50, 100, 200, 500, 1000].find(k => hi / k <= 5) || 2000;
  const grid = []; for (let v = 0; v < hi; v += stepY) grid.push(v);
  const at = st.at !== null && st.at >= 1 && st.at <= n ? st.at : n, row = rounds[at - 1];
  const everyX = Math.ceil(n / 8);
  return html`<div class="plot"><svg viewBox="0 0 ${W} ${H}" data-plot="${n}" role="img" aria-label="Punkteverlauf über ${n} Durchgänge, hervorgehoben: ${nameOf(pick, g)}">
    ${grid.map(v => html`<path class="gl" d="M${L} ${y(v).toFixed(1)}H${W - R}"/><text x="${L - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${v}</text>`)}
    ${g.rules.target ? html`<path class="goal" d="M${L} ${y(g.rules.target).toFixed(1)}H${W - R}"/><text class="goal-t" x="${L + 4}" y="${(y(g.rules.target) - 5).toFixed(1)}">Ziel ${g.rules.target}</text>` : ''}
    ${rounds.map((r, i) => ((i + 1) % everyX === 0 || n < 9 ? html`<text x="${x(i + 1).toFixed(1)}" y="${H - 8}" text-anchor="middle">${r.no}</text>` : ''))}
    <path class="cross" d="M${x(at).toFixed(1)} ${T}V${H - B}"/>
    ${g.order.filter(p => p !== pick).map(p => html`<path class="ln" d="${path(p)}"/>`)}
    <path class="ln hot" style="--c:${colorOf(pick, g)}" d="${path(pick)}"/>
    <circle class="dot" style="--c:${colorOf(pick, g)}" cx="${x(at).toFixed(1)}" cy="${y(row.after[pick]).toFixed(1)}" r="5"/></svg>
    <p class="read">Nach Durchgang ${row.no}: <b>${nameOf(pick, g)} ${num(row.after[pick])}</b></p></div>
    <div class="chips" role="group" aria-label="Spieler hervorheben">${s.sorted.map(p => html`<button class="chip" data-act="pick" data-arg="${p}" aria-pressed="${String(p === pick)}">${nameOf(p, g)} <b>${num(row.after[p])}</b></button>`)}</div>`;
}

/* ---------- Eintragen ---------- */
function openEntry(gid, pid, round) {
  const start = p => {
    const g = tidy(game(gid)), no = round || standings(g).cur, e = g.r[no]?.[p];
    return { gid, pid: p, no, mode: e ? (e.n !== undefined ? 'num' : 'cards') : mem.get('mode', 'cards'), b: !!e?.b, c: [...(e?.c || [])], m: [...(e?.m || [])], x: [...(e?.x || [])], h: e?.h || null, f: !!e?.f, n: e?.n !== undefined ? String(Math.abs(e.n)) : '', neg: e?.n < 0 };
  };
  entry = start(pid);
  entry.start = start;
  openSheet(entryView, { wide: true, onClose: () => { entry = null; } });
}
let entry = null;
const entryData = () => {
  const e = entry, o = {};
  if (e.b) { o.b = true; if (e.m.length) o.m = e.m; }
  else if (e.mode === 'num') { o.n = (e.neg ? -1 : 1) * Number(e.n || 0); if (e.f) o.f = true; }
  else { o.c = e.c; if (e.m.length) o.m = e.m; }
  if (e.x.length) o.x = e.x;
  if (e.h && !e.b) o.h = e.h;
  return o;
};
const nextMissing = (g, no, pid) => {
  const i = g.order.indexOf(pid), rest = [...g.order.slice(i + 1), ...g.order.slice(0, i)];
  return rest.find(p => !g.r[no]?.[p]);
};
function entryView() {
  const e = entry;
  const g0 = e && game(e.gid);
  if (!g0) return html`${sheetHead('Spiel gelöscht')}`;
  const g = tidy(g0), s = standings(g), data = entryData(), res = scoreEntry(data, g.edition, g.rules), ed = EDITIONS[g.edition];
  const old = s.rounds[e.no - 1]?.scores[e.pid], before = s.totals[e.pid] - (old?.pts || 0), hits = old?.hits || 0;
  const next = nextMissing(g, e.no, e.pid);
  const ready = e.b || (e.mode === 'num' ? e.n !== '' || e.f || e.x.length : e.c.length > 0 || e.x.length > 0);
  const modsOn = !e.b || g.rules.brutal;
  return html`<header class="sheet-head entry-head" style="--c:${colorOf(e.pid, g)}"><div><h2 id="sheet-title">${nameOf(e.pid, g)}</h2>
      <p>Durchgang ${e.no}, ${num(before)} wird ${num(before + res.pts - hits)}</p></div><output class="big ${res.pts < 0 ? 'bad' : ''}">${signed(res.pts)}</output>
      <button class="round" data-act="close" aria-label="Schließen">${icon('x')}</button></header>
    <p class="steps">${ready ? res.steps : e.mode === 'num' ? 'Tipp die Punkte ein.' : 'Tipp die Karten an, die vor dir liegen.'}${res.flip ? html` <em class="flag">Flip 7</em>` : ''}</p>
    ${e.mode === 'num' && !e.b ? html`<div class="keys num">
      ${[1, 2, 3].map(key)}<button class="key" data-act="k" data-arg="del" aria-label="Löschen">${icon('back2')}</button>
      ${[4, 5, 6].map(key)}<button class="key sym" data-act="k" data-arg="neg" aria-pressed="${String(e.neg)}" aria-label="Vorzeichen">±</button>
      ${[7, 8, 9].map(key)}<button class="key tall good" data-act="k" data-arg="flip" aria-pressed="${String(e.f)}">${signed(g.rules.flipBonus)}<small>Flip 7</small></button>
      <button class="key wide" data-act="k" data-arg="0">0</button></div>`
      : html`<div class="keys ${e.b ? 'off' : ''}">${ed.cards.map(n => { const k = e.c.filter(x => x === n).length; return html`<button class="key" style="--c:${CARD_COLORS[n]}" data-act="c" data-arg="${n}" aria-pressed="${String(k > 0)}" aria-label="Karte ${n}${k > 1 ? ', zweimal' : ''}">${n}${n === 13 ? html`<small>${k > 1 ? 'doppelt' : k ? 'nochmal?' : 'geht 2×'}</small>` : ''}</button>`; })}</div>
      <div class="keys mods ${modsOn ? '' : 'off'}">${ed.mods.map(m => html`<button class="key ${g.edition === 'fies' ? 'evil' : 'good'}" data-act="m" data-arg="${m}" aria-pressed="${String(e.m.includes(m))}">${modLabel(m)}</button>`)}</div>`}
    ${g.rules.extras.length ? html`<div class="chips" role="group" aria-label="Extrapunkte">${g.rules.extras.map(x => html`<button class="chip" data-act="x" data-arg="${x.id}" aria-pressed="${String(e.x.includes(x.id))}">${x.name} <b>${signed(x.pts)}</b></button>`)}</div>` : ''}
    ${g.rules.brutal && res.flip ? html`<fieldset class="brutal"><legend>Flip 7: Bonus nehmen oder austeilen?</legend><div class="chips"><button class="chip" data-act="h" data-arg="" aria-pressed="${String(!e.h)}">${signed(g.rules.flipBonus)} für ${nameOf(e.pid, g)}</button>${g.order.filter(p => p !== e.pid).map(p => html`<button class="chip" data-act="h" data-arg="${p}" aria-pressed="${String(e.h === p)}">${nameOf(p, g)} ${signed(-g.rules.flipBonus)}</button>`)}</div></fieldset>` : ''}
    <div class="entry-foot"><button class="btn danger slim" data-act="b" aria-pressed="${String(e.b)}">Verzockt</button>
      <button class="btn quiet slim" data-act="mode">${e.mode === 'num' ? 'Karten' : 'Zahl'}</button>
      <button class="btn" data-act="save" ${raw(ready ? '' : 'disabled')}>${next ? 'Weiter: ' + nameOf(next, g) : 'Fertig'}</button></div>
    ${old?.entry ? html`<button class="link center" data-act="clearEntry">Eintrag löschen</button>` : ''}`;
}
const key = n => html`<button class="key" data-act="k" data-arg="${n}">${n}</button>`;

/** Schreibt Einträge und hält bei fertigen Spielen das Endergebnis aktuell. */
function writeCells(g, no, cells) {
  const patch = Object.fromEntries(Object.entries(cells).map(([p, v]) => [`r.${no}.${p}`, v]));
  if (g.status === 'done') {
    const r = { ...g.r, [no]: { ...g.r[no], ...cells } };
    const s = standings({ ...g, r });
    Object.assign(patch, { totals: s.totals, winners: s.leaders });
  }
  S.write([['update', 'games/' + g.id, patch]]);
}

/* ---------- Neues Spiel ---------- */
function initNew() {
  const last = mem.get('last', {}), grp = st.groups?.[last.group] && !st.groups[last.group].archived ? last.group : activeGroups()[0]?.id || null;
  st.neu = { edition: last.edition === 'normal' ? 'normal' : 'fies', group: null, players: [], rules: null, name: '', ses: null };
  if (grp) pickGroup(grp); else st.neu.rules = baseRules(st.neu.edition);
  const recent = list(st.open).sort((a, b) => b.at - a.at)[0];
  if (recent && Date.now() - recent.at < 864e5) st.neu.ses = recent.id;
}
function pickGroup(id) {
  const n = st.neu, g = st.groups[id];
  n.group = id;
  n.players = g.players.filter(p => st.players[p] && !st.players[p].archived);
  if (g.last?.edition) n.edition = g.last.edition;
  n.rules = cleanRules(n.edition, g.last?.edition === n.edition ? g.last.rules : baseRules(n.edition));
}
function pageNew() {
  if (!st.players || !st.groups || !st.config || !st.open) { st.neu ||= { edition: 'normal' }; return loading(); }
  if (!st.neu?.players) initNew();
  const n = st.neu, groups = activeGroups(), open = list(st.open).sort((a, b) => b.at - a.at);
  return html`<a class="back" href="#/spiel">${icon('back')} Abbrechen</a>${top('Neues Spiel')}
  <h2>Welche Edition?</h2><div class="eds">${Object.entries(EDITIONS).map(([k, e]) => html`<button class="ed ${k}" data-act="edition" data-arg="${k}" aria-pressed="${String(n.edition === k)}"><span class="mini">${(k === 'fies' ? ['0', '13', '÷2'] : ['7', '12', '×2']).map((c, i) => html`<i style="--i:${i}">${c}</i>`)}</span><b>${e.name}</b></button>`)}</div>
  ${groups.length ? html`<h2>Welche Runde?</h2><div class="chips" role="group">${groups.map(g => html`<button class="chip" data-act="group" data-arg="${g.id}" aria-pressed="${String(n.group === g.id)}">${g.name} <b>${g.players.length}</b></button>`)}<button class="chip" data-act="group" data-arg="" aria-pressed="${String(!n.group)}">Freie Auswahl</button></div>` : ''}
  <h2>Wer spielt mit?</h2><p class="hint">In Sitzreihenfolge antippen, so geht das Eintragen später reihum.</p>
  <div class="chips people" role="group">${activePlayers().map(p => { const i = n.players.indexOf(p.id); return html`<button class="chip" data-act="toggle" data-arg="${p.id}" aria-pressed="${String(i >= 0)}">${i >= 0 ? html`<b>${i + 1}</b> ` : ''}${p.name}</button>`; })}</div>
  <form class="inline" data-submit="quickPlayer"><label class="sr" for="qp">Neuer Name</label><input id="qp" placeholder="Jemand Neues" maxlength="24" autocomplete="off"><button class="round solid" aria-label="Hinzufügen">${icon('plus')}</button></form>
  <h2>Regeln</h2><button class="ticket" data-act="newRules"><span><b>${EDITIONS[n.edition].name}, ${rulesText(n.edition, n.rules)}</b><small>Antippen zum Anpassen</small></span>${icon('pen')}</button>
  <h2>Sitzung</h2>${open.length ? html`<div class="chips" role="group">${open.map(o => html`<button class="chip" data-act="useSession" data-arg="${o.id}" aria-pressed="${String(n.ses === o.id)}">${o.name}, ${o.code}</button>`)}<button class="chip" data-act="useSession" data-arg="" aria-pressed="${String(!n.ses)}">Neue Sitzung</button></div>` : ''}
  ${n.ses && game(open.find(o => o.id === n.ses)?.game)?.status === 'live' ? html`<p class="hint">Hier läuft noch ein Spiel. Es bleibt offen und steht im Verlauf.</p>` : ''}
  ${n.ses ? '' : html`<label for="sname">Name der Sitzung</label><input id="sname" data-input="sname" value="${n.name}" maxlength="40" placeholder="${st.groups[n.group]?.name || 'Spieleabend'}" autocomplete="off"><p class="hint">Dazu gibt es einen eigenen Code, mit dem Gäste nur diese Sitzung sehen.</p>`}
  <div class="cta"><button class="btn" data-act="start" ${raw(n.players.length < 2 ? 'disabled' : '')}>${n.players.length < 2 ? 'Mindestens zwei auswählen' : `Los geht’s zu ${['', '', 'zweit', 'dritt', 'viert', 'fünft', 'sechst', 'siebt', 'acht', 'neunt', 'zehnt'][n.players.length] || n.players.length}`}</button></div>`;
}
function startGame({ edition, group, players, rules, ses, name, order }) {
  const gid = S.id(), at = Date.now(), ops = [], ids = order || players;
  let sid = ses;
  if (sid) ops.push(['update', 'sessions/' + sid, { game: gid, games: [...(session(sid).games || []), gid], open: true }]);
  else {
    sid = S.id();
    const code = newCode(7), title = name.trim() || st.groups[group]?.name || 'Spieleabend';
    ops.push(['set', 'sessions/' + sid, { code, name: title, group: group || null, at, open: true, game: gid, games: [gid] }], ['set', 'codes/' + code, { role: 'guest', name: title, session: sid, at }]);
  }
  ops.push(['set', 'games/' + gid, { session: sid, group: group || null, edition, rules, order: ids, at, r: {}, cur: 1, status: 'live', names: Object.fromEntries(ids.map(p => [p, { n: nameOf(p), c: st.players[p]?.color ?? 0 }])) }]);
  if (group && st.groups[group]) ops.push(['update', 'groups/' + group, { last: { edition, rules } }]);
  S.write(ops);
  mem.set('last', { edition, group });
  Object.assign(st, { session: sid, tab: 'rang', pick: null, at: null, neu: null });
  go('#/spiel');
}

/* ---------- Regeln anpassen ---------- */
let ruleForm = null;
function openRules(edition, rules, onSave, title = 'Regeln anpassen') {
  ruleForm = { edition, title, onSave, r: JSON.parse(JSON.stringify(rules)) };
  openSheet(rulesView, { onClose: () => { ruleForm = null; } });
}
function rulesView() {
  const { edition, r, title } = ruleForm;
  const step = (k, label, hint, by) => html`<div class="step"><label for="r-${k}">${label}<small>${hint}</small></label><button class="round" type="button" data-act="step" data-arg="${k}" data-by="${-by}" aria-label="${label} verringern">${icon('minus')}</button><input id="r-${k}" data-input="rule" data-k="${k}" inputmode="numeric" value="${r[k]}"><button class="round" type="button" data-act="step" data-arg="${k}" data-by="${by}" aria-label="${label} erhöhen">${icon('plus')}</button></div>`;
  return html`${sheetHead(title)}<form data-submit="rules">
    ${step('target', 'Punkteziel', r.target ? 'wer das erreicht, beendet das Spiel' : 'aus, es zählt nur das Durchgangslimit', 25)}
    ${step('maxRounds', 'Höchstens Durchgänge', Number(r.maxRounds) ? 'danach ist Schluss' : '0 heißt ohne Limit', 1)}
    ${step('flipBonus', 'Bonus für Flip 7', 'Extrapunkte für genug verschiedene Karten', 5)}
    ${step('flipCount', 'Karten für den Bonus', 'im Original sieben', 1)}
    ${edition === 'fies' ? html`<label class="switch"><input type="checkbox" data-input="brutal" ${raw(r.brutal ? 'checked' : '')}><span><b>Brutal-Modus</b><small>Minuspunkte möglich, Flip-7-Bonus darf jemandem abgezogen werden</small></span></label>` : ''}
    <h3>Eigene Extrapunkte</h3><p class="hint">Hausregeln als Knopf beim Eintragen, auch mit Minus.</p>
    <ul class="plain">${r.extras.map((x, i) => html`<li>${x.name}<b>${signed(x.pts)}</b><button type="button" class="round" data-act="delExtra" data-arg="${i}" aria-label="${x.name} löschen">${icon('x')}</button></li>`)}</ul>
    <div class="inline"><label class="sr" for="xn">Bezeichnung</label><input id="xn" placeholder="z. B. Geburtstagskind" maxlength="30" autocomplete="off"><label class="sr" for="xp">Punkte</label><input id="xp" class="short" inputmode="text" placeholder="+5" maxlength="5" autocomplete="off"><button type="button" class="round solid" data-act="addExtra" aria-label="Extrapunkte hinzufügen">${icon('plus')}</button></div>
    <button class="btn">Übernehmen</button></form>`;
}

/* ---------- Verlauf ---------- */
function histRow(g) {
  const done = g.status === 'done', s = standings(g), w = done ? (g.winners?.length ? g.winners : s.leaders) : s.leaders;
  return html`<li data-key="${g.id}"><a class="hrow ${g.edition}" href="#/partie/${g.id}"><span><b>${done ? and(w.map(p => nameOf(p, g))) : 'Läuft noch'}</b><small>${EDITIONS[g.edition].name}, ${g.order.length} Leute, ${s.rounds.length} ${s.rounds.length === 1 ? 'Durchgang' : 'Durchgänge'}</small></span><span class="pts">${num(s.top)}</span></a></li>`;
}
function pageHistory() {
  if (!st.sessions || !st.games) return loading();
  const by = {};
  for (const g of list(st.games)) (by[g.session] ||= []).push(tidy(g));
  const ses = list(st.sessions).filter(s => by[s.id]).sort((a, b) => b.at - a.at);
  return html`${demoBar()}${top('Verlauf', gear())}
  ${ses.length ? ses.map(s => html`<section class="ses" data-key="${s.id}"><header><h2>${s.name}</h2><p>${fmtDate(s.at, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}${s.open ? ', läuft gerade' : ''}</p></header><ul class="hist">${by[s.id].sort((a, b) => b.at - a.at).map(histRow)}</ul></section>`)
    : html`<p class="lead">Hier landen eure Spiele, sobald das erste gestartet ist.</p>`}`;
}

/* ---------- Statistik ---------- */
const statGames = () => list(st.games).map(tidy).filter(g => (st.ed === 'alle' || g.edition === st.ed) && (st.group === 'alle' || g.group === st.group));
const COLS = [['games', 'Spiele', p => p.games], ['wins', 'Siege', p => p.wins], ['rate', 'Quote', p => p.rate, v => fmtNum(v * 100) + ' %'], ['avg', 'Ø Spiel', p => p.avg, v => fmtNum(v)], ['avgRound', 'Ø Durchgang', p => p.avgRound, v => fmtNum(v, 1)], ['best', 'Bestes Spiel', p => p.best], ['flips', 'Flip 7', p => p.flips], ['bustRate', 'Verzockt', p => p.bustRate, v => fmtNum(v * 100) + ' %']];
function pageStats() {
  if (!st.games || !st.sessions) return loading();
  const { players, rec, done } = computeStats(statGames(), nameOf);
  const groups = activeGroups(), N = id => nameOf(id, done.find(g => g.names?.[id]));
  const head = html`${demoBar()}${top('Statistik', gear())}${segs('ed', st.ed, [['alle', 'Alle'], ['normal', 'Normal'], ['fies', 'Voll fies']], 'Edition')}
    ${groups.length ? html`<div class="chips" role="group" aria-label="Runde">${[['alle', 'Alle Runden'], ...groups.map(g => [g.id, g.name])].map(([v, t]) => html`<button class="chip" data-act="seg" data-name="group" data-arg="${v}" aria-pressed="${String(st.group === v)}">${t}</button>`)}</div>` : ''}`;
  if (!done.length) return html`${head}<p class="lead">Noch kein fertiges Spiel in dieser Auswahl.</p>`;
  const col = COLS.find(c => c[0] === st.sort), wins = [...players].sort((a, b) => b.wins - a.wins || b.rate - a.rate || b.avg - a.avg), rows = [...players].sort((a, b) => col[2](b) - col[2](a));
  const months = perMonth(done), mMax = Math.max(...months.map(m => m.count), 1);
  const tile = (cls, label, big, small, gid) => html`<${raw(gid ? 'a href="#/partie/' + gid + '"' : 'div')} class="tile ${cls}"><small>${label}</small><b>${big}</b><span>${small}</span></${raw(gid ? 'a' : 'div')}>`;
  return html`${head}
  <section class="wins"><h2>Siege</h2><p class="hint">Jede Karte ist ein gewonnenes Spiel.</p><ol>${wins.map(p => html`<li data-key="${p.id}"><button data-act="stat" data-arg="${p.id}" style="--c:${colorOf(p.id, done.find(g => g.names?.[p.id]))}"><b>${p.name}</b><span class="stack-cards" style="--k:${p.wins}">${Array.from({ length: Math.min(p.wins, 40) }, () => html`<i></i>`)}</span><span class="n">${p.wins}</span></button></li>`)}</ol></section>
  <h2>Rekorde</h2><div class="tiles">
    ${tile('hero', 'Höchster Endstand', num(rec.top.pts), N(rec.top.id), rec.top.game)}
    ${rec.round ? tile('', 'Bester Durchgang', signed(rec.round.pts), N(rec.round.id), rec.round.game) : ''}
    ${rec.close ? tile('wide', 'Knappstes Spiel', `${rec.close.gap} ${rec.close.gap === 1 ? 'Punkt' : 'Punkte'}`, `${N(rec.close.a)} vor ${N(rec.close.b)}`, rec.close.game) : ''}
    ${rec.streak ? tile('', 'Längste Serie', `${rec.streak.maxStreak} Siege`, rec.streak.name) : ''}
    ${rec.flips ? tile('', 'Meiste Flip 7', rec.flips.flips, rec.flips.name) : ''}
    ${rec.gambler ? tile('', 'Verzockt am öftesten', fmtNum(rec.gambler.bustRate * 100) + ' %', rec.gambler.name) : ''}
    ${tile('', 'Am öftesten dabei', `${rec.active.games} Spiele`, rec.active.name)}
  </div>
  <h2>Spiele pro Monat</h2><div class="months">${months.map(m => html`<div><b>${m.count || ''}</b><i style="--h:${(m.count / mMax * 100).toFixed(0)}%"></i><span>${fmtDate(m.date, { month: 'short' })}</span></div>`)}</div>
  <h2>Alle im Vergleich</h2><div class="pad stat"><table><caption class="sr">Kennzahlen pro Person</caption><thead><tr><th scope="col"><span class="sr">Name</span></th>${COLS.map(([k, t]) => html`<th scope="col" aria-sort="${k === st.sort ? 'descending' : 'none'}"><button data-act="seg" data-name="sort" data-arg="${k}">${t}</button></th>`)}</tr></thead><tbody>${rows.map(p => html`<tr data-key="${p.id}"><th scope="row"><button data-act="stat" data-arg="${p.id}">${p.name}</button></th>${COLS.map(([k, , f, fmt]) => html`<td class="${k === st.sort ? 'on' : ''}">${fmt ? fmt(f(p)) : num(f(p))}</td>`)}</tr>`)}</tbody></table></div>
  <p class="hint">${done.length} fertige Spiele mit ${rec.rounds} Durchgängen.</p>`;
}
function openStat(id) {
  openSheet(() => {
    const { players, done } = computeStats(statGames(), nameOf), p = players.find(x => x.id === id);
    if (!p) return html`${sheetHead(nameOf(id))}<p>Noch kein fertiges Spiel in dieser Auswahl.</p>`;
    const N = x => nameOf(x, done.find(g => g.names?.[x]));
    const vs = Object.entries(p.vs).sort((a, b) => (b[1].won + b[1].lost) - (a[1].won + a[1].lost));
    return html`${sheetHead(p.name)}
    <div class="tiles in"><div class="tile hero"><small>Siegquote</small><b>${fmtNum(p.rate * 100)} %</b><span>${p.wins} von ${p.games} Spielen</span></div>
      <div class="tile"><small>Ø Endstand</small><b>${fmtNum(p.avg)}</b><span>bestes Spiel ${num(p.best)}</span></div>
      <div class="tile"><small>Ø Durchgang</small><b>${fmtNum(p.avgRound, 1)}</b><span>bester ${num(p.bestRound)}</span></div>
      <div class="tile"><small>Verzockt</small><b>${fmtNum(p.bustRate * 100)} %</b><span>${p.busts} von ${p.rounds} Mal</span></div>
      <div class="tile"><small>Flip 7</small><b>${p.flips}</b><span>${p.maxStreak > 1 ? `Serie: ${p.maxStreak} Siege` : 'noch keine Serie'}</span></div></div>
    <h3>Letzte Plätze</h3><p class="places">${p.places.slice(-10).map(x => html`<a class="mc big ${x.rank === 1 ? 'gold' : ''}" href="#/partie/${x.game}" data-act="leave" aria-label="Platz ${x.rank} von ${x.of} am ${fmtDate(x.at)}">${x.rank}</a>`)}</p>
    ${p.fav !== null ? html`<h3>Häufigste Karte</h3><p class="favline">${face(p.fav)} lag ${p.cards[p.fav]} Mal vor ${p.name}.</p>` : ''}
    ${vs.length ? html`<h3>Direkter Vergleich</h3><ul class="vs">${vs.map(([o, v]) => html`<li><span>${N(o)}</span><i style="--w:${v.won + v.lost ? (v.won / (v.won + v.lost) * 100).toFixed(0) : 50}%"></i><b>${v.won} : ${v.lost}</b></li>`)}</ul>` : ''}`;
  });
}

/* ---------- Leute ---------- */
function pagePeople() {
  if (!st.players || !st.groups) return loading();
  const a = isAdmin(), hidden = list(st.players).filter(p => p.archived);
  return html`${demoBar()}${top('Leute', gear())}
  <h2>Runden</h2><p class="hint">Eine Runde ist eine feste Gruppe, die oft zusammen spielt.</p>
  <ul class="plain groups">${activeGroups().map(g => html`<li data-key="${g.id}"><${raw(a ? 'button data-act="editGroup" data-arg="' + g.id + '"' : 'div')}><b>${g.name}</b><small>${and(g.players.filter(p => st.players[p]).map(p => nameOf(p))) || 'noch leer'}</small>${a ? icon('pen') : ''}</${raw(a ? 'button' : 'div')}></li>`)}</ul>
  ${!activeGroups().length && !a ? html`<p class="empty">Noch keine Runde angelegt.</p>` : ''}
  ${a ? html`<button class="btn quiet" data-act="editGroup" data-arg="" ${raw(activePlayers().length < 2 ? 'disabled' : '')}>Neue Runde</button>` : ''}
  <h2>Mitglieder</h2>
  <ul class="plain">${activePlayers().map(p => html`<li data-key="${p.id}"><${raw(a ? 'button data-act="editPlayer" data-arg="' + p.id + '"' : 'div')} style="--c:${colorOf(p.id)}"><i class="tok"></i><b>${p.name}</b>${a ? icon('pen') : ''}</${raw(a ? 'button' : 'div')}></li>`)}</ul>
  ${a ? html`<form class="inline" data-submit="players"><label class="sr" for="names">Neue Mitglieder</label><input id="names" placeholder="Namen, mit Komma getrennt" autocomplete="off"><button class="round solid" aria-label="Hinzufügen">${icon('plus')}</button></form>` : ''}
  ${a && hidden.length ? html`<h2>Ausgeblendet</h2><div class="chips">${hidden.map(p => html`<button class="chip" data-act="unhide" data-arg="${p.id}">${p.name} zurückholen</button>`)}</div>` : ''}`;
}
function addPlayers(text) {
  const have = new Map(list(st.players).map(p => [p.name.toLowerCase(), p])), ops = [], ids = [];
  let c = list(st.players).length;
  for (const n of text.split(/[,;\n]/).map(x => x.trim().slice(0, 24)).filter(Boolean)) {
    const h = have.get(n.toLowerCase());
    if (h) { ids.push(h.id); if (h.archived) ops.push(['update', 'players/' + h.id, { archived: undefined }]); continue; }
    const id = S.id(), p = { name: n, color: c++ % PLAYER_COLORS.length, at: Date.now() };
    have.set(n.toLowerCase(), { ...p, id }); ids.push(id); ops.push(['set', 'players/' + id, p]);
  }
  if (ops.length) S.write(ops);
  return ids;
}
let form = null;
function openPlayer(id) {
  form = { id, name: st.players[id].name, color: st.players[id].color || 0 };
  openSheet(() => html`${sheetHead('Mitglied')}<form data-submit="player"><label for="pn">Name</label><input id="pn" data-input="form" data-k="name" value="${form.name}" maxlength="24" required autocomplete="off">
    <p class="lab">Farbe</p><div class="swatches">${PLAYER_COLORS.map((c, i) => html`<button type="button" style="--c:${c}" data-act="color" data-arg="${i}" aria-pressed="${String(form.color === i)}" aria-label="Farbe ${i + 1}"></button>`)}</div>
    <button class="btn">Speichern</button><button type="button" class="btn quiet" data-act="hide" data-arg="${id}">Ausblenden</button><p class="hint">Ausgeblendete stehen nicht mehr zur Auswahl. Alte Spiele und Statistiken bleiben.</p></form>`);
}
function openGroup(id) {
  const g = st.groups[id];
  form = { id, name: g?.name || '', players: [...(g?.players || [])] };
  openSheet(() => html`${sheetHead(id ? 'Runde bearbeiten' : 'Neue Runde')}<form data-submit="group"><label for="gn">Name</label><input id="gn" data-input="form" data-k="name" value="${form.name}" maxlength="30" required placeholder="z. B. Sonntagsrunde" autocomplete="off">
    <p class="lab">Wer gehört dazu? In Sitzreihenfolge antippen.</p><div class="chips">${activePlayers().map(p => { const i = form.players.indexOf(p.id); return html`<button type="button" class="chip" data-act="member" data-arg="${p.id}" aria-pressed="${String(i >= 0)}">${i >= 0 ? html`<b>${i + 1}</b> ` : ''}${p.name}</button>`; })}</div>
    <button class="btn" ${raw(form.players.length < 2 ? 'disabled' : '')}>Speichern</button>${id ? html`<button type="button" class="btn quiet" data-act="delGroup" data-arg="${id}">Runde löschen</button>` : ''}</form>`);
}

/* ---------- Einstellungen ---------- */
const ROLE = { admin: 'Admin', view: 'Zuschauer', guest: 'Gast' };
const ROLE_TEXT = { admin: 'Du darfst alles eintragen und ändern.', view: 'Du siehst alles, kannst aber nichts ändern.', guest: 'Du siehst nur diese eine Sitzung.' };
function pageSettings() {
  const a = isAdmin();
  if (a) need('codes', () => S.watchAll('codes', put('codes')));
  const codes = list(st.codes).filter(c => c.role !== 'guest').sort((x, y) => (x.role > y.role) - (x.role < y.role) || x.at - y.at);
  return html`<a class="back" href="#/spiel">${icon('back')} Spiel</a>${top('Einstellungen')}
  <div class="card me"><b>${ROLE[st.me.role]}${st.me.name ? `: ${st.me.name}` : ''}</b><p>${ROLE_TEXT[st.me.role]}</p><button class="btn quiet" data-act="logout">${S.mode === 'demo' ? 'Demo verlassen' : 'Mit anderem Code anmelden'}</button></div>
  ${a && st.config ? html`<h2>Zugänge</h2><p class="hint">Zuschauer sehen alles, Admins dürfen auch eintragen. Löschst du einen Code, ist jeder draußen, der ihn benutzt.</p>
    <ul class="plain codes">${codes.map(c => html`<li data-key="${c.id}"><div><b>${c.name}</b><small>${ROLE[c.role]}${c.id === st.me.code ? ', dein Code' : ''}</small></div><code>${c.id}</code><button class="round" data-act="share" data-arg="${c.id}" data-name="${c.name}" data-role="${c.role}" aria-label="Code von ${c.name} teilen">${icon('share')}</button>${c.id === st.me.code ? '' : html`<button class="round" data-act="delCode" data-arg="${c.id}" aria-label="Code von ${c.name} löschen">${icon('trash')}</button>`}</li>`)}</ul>
    <button class="btn quiet" data-act="newCode">Neuer Zugang</button>
    <h2>Standardregeln</h2><ul class="plain groups">${Object.keys(EDITIONS).map(k => html`<li><button data-act="baseRules" data-arg="${k}"><b>${EDITIONS[k].name}</b><small>${rulesText(k, baseRules(k))}</small>${icon('pen')}</button></li>`)}</ul>
    <h2>Name der Gruppe</h2><form class="inline" data-submit="family"><label class="sr" for="fam">Name</label><input id="fam" value="${st.config.family || ''}" maxlength="30"><button class="round solid" aria-label="Speichern">${icon('check')}</button></form>
    ${S.testRights ? html`<h2>Rechte testen</h2><p class="hint">Meldet sich kurz mit einem zweiten Zugang an und prüft, ob Zuschauer und Fremde wirklich nichts ändern können.</p>${st.test ? html`<ul class="plain test">${st.test.map(t => html`<li class="${t.ok ? 'ok' : 'nok'}">${icon(t.ok ? 'check' : 'x')}<span>${t.text}${t.ok ? '' : html`<small>Ergebnis: ${t.got}</small>`}</span></li>`)}</ul>` : ''}<button class="btn quiet" data-act="testRights" ${raw(st.busy ? 'disabled' : '')}>${st.busy ? 'Prüfe…' : 'Jetzt testen'}</button>` : ''}` : ''}
  ${S.mode === 'demo' ? html`<h2>Demo</h2><button class="btn quiet" data-act="demoReset">Beispieldaten zurücksetzen</button>` : ''}
  <p class="hint foot">Privates Fanprojekt, nicht vom Verlag. Punkte nach den Originalregeln, alles anpassbar.</p>`;
}
const linkFor = code => location.origin + location.pathname + '#' + code;
function openShare(code, name, role) {
  const url = linkFor(code);
  const text = role === 'guest' ? `Schau bei „${name}“ live mit:` : role === 'admin' ? 'Dein Admin-Zugang fürs Flipbuch:' : 'Unsere Flip-7-Punkte zum Mitschauen:';
  openSheet(() => html`${sheetHead(role === 'guest' ? 'Mitschauen lassen' : name)}
    <div class="qr">${raw(qrSvg(url))}</div><p class="code xl">${code}</p>
    <p class="center">${role === 'admin' ? 'Achtung: Wer diesen Code hat, darf alles ändern.' : role === 'guest' ? 'Mit diesem Code sieht man nur diese Sitzung.' : 'Mit diesem Code sieht man alles, kann aber nichts ändern.'}</p>
    <div class="stack"><button class="btn" data-act="send" data-url="${url}" data-text="${text}">${navigator.share ? 'Link schicken' : 'Link kopieren'}</button></div>`);
}
function openNewCode() {
  form = { role: 'view', name: '', code: newCode(7) };
  openSheet(() => html`${sheetHead('Neuer Zugang')}<form data-submit="newCode">
    <div class="segs">${[['view', 'Zuschauer'], ['admin', 'Admin']].map(([v, t]) => html`<button type="button" data-act="codeRole" data-arg="${v}" aria-pressed="${String(form.role === v)}">${t}</button>`)}</div>
    <label for="cn">Für wen?</label><input id="cn" data-input="form" data-k="name" value="${form.name}" required maxlength="24" placeholder="${form.role === 'admin' ? 'Name' : 'z. B. Freunde'}" autocomplete="off">
    <label for="cc">Code</label><input id="cc" class="mono" data-input="form" data-k="code" value="${form.code}" required maxlength="24" autocapitalize="characters" autocomplete="off" spellcheck="false"><small>Mindestens 7 Zeichen, nur Buchstaben und Ziffern.</small>
    <button class="btn">Anlegen</button></form>`);
}

/* ---------- Aktionen ---------- */
const G = el => tidy(game(el.dataset.game || el.dataset.arg));
const toggle = (a, v) => { const i = a.indexOf(v); if (i >= 0) a.splice(i, 1); else a.push(v); };
const act = {
  close: () => closeSheet(), answer: () => closeSheet(true), leave: () => closeSheet(),
  seg(v, el) { st[el.dataset.name] = v; draw(); },
  pick(v) { st.pick = v; draw(); },
  session(v) { st.session = v; draw(); },
  share: (v, el) => openShare(v, el.dataset.name, el.dataset.role),
  async send(_, el) {
    const { url, text } = el.dataset;
    try {
      if (navigator.share) await navigator.share({ text, url });
      else { await navigator.clipboard.writeText(url); toast('Link kopiert'); }
    } catch (e) { if (e.name !== 'AbortError') toast('Hat nicht geklappt. Schreib den Code einfach ab.', true); }
  },

  /* Spielen */
  enter: (p, el) => openEntry(el.dataset.game, p, Number(el.dataset.round) || 0),
  player(p, el) {
    const g = G(el);
    if (isAdmin() && g.status !== 'done') return openEntry(g.id, p, 0);
    const id = g.id;
    openSheet(() => { const x = tidy(game(id)), s = standings(x); return html`${sheetHead(nameOf(p, x))}<p>${num(s.totals[p])} Punkte, Platz ${s.rank[p]}</p><ol class="rlist">${s.rounds.map(r => html`<li><span class="rank">${r.no}</span><span class="hand">${hand(r.scores[p].entry, r.scores[p])}</span></li>`)}</ol>`; });
  },
  c(v) {
    const n = Number(v), e = entry, k = e.c.filter(x => x === n).length;
    e.b = false;
    if (n === 13 && k === 1) e.c.push(13); else if (k) e.c = e.c.filter(x => x !== n); else e.c.push(n);
    const g = tidy(game(e.gid)); if (e.c.length < g.rules.flipCount) e.h = null;
    refreshSheet();
  },
  m(v) { toggle(entry.m, v); if (!tidy(game(entry.gid)).rules.brutal) entry.b = false; refreshSheet(); },
  x(v) { toggle(entry.x, v); refreshSheet(); },
  h(v) { entry.h = v || null; refreshSheet(); },
  b() { entry.b = !entry.b; if (entry.b) { entry.c = []; entry.h = null; if (!tidy(game(entry.gid)).rules.brutal) entry.m = []; } refreshSheet(); },
  mode() { entry.mode = entry.mode === 'num' ? 'cards' : 'num'; entry.b = false; entry.h = null; mem.set('mode', entry.mode); refreshSheet(); },
  k(v) {
    const e = entry;
    if (v === 'del') e.n = e.n.slice(0, -1); else if (v === 'neg') e.neg = !e.neg; else if (v === 'flip') { e.f = !e.f; e.h = null; } else if (e.n.length < 4) e.n = String(Number(e.n + v));
    refreshSheet();
  },
  save() {
    const e = entry, g = tidy(game(e.gid)), next = nextMissing(g, e.no, e.pid);
    writeCells(g, e.no, { [e.pid]: entryData() });
    if (next) { const { start } = e; entry = start(next); entry.start = start; refreshSheet(); document.getElementById('sheet').scrollTop = 0; } else closeSheet();
  },
  clearEntry() { const e = entry; writeCells(tidy(game(e.gid)), e.no, { [e.pid]: undefined }); closeSheet(); },
  restBust(_, el) { const g = G(el), s = standings(g); writeCells(g, s.cur, Object.fromEntries(s.missing.map(p => [p, { b: true }]))); },
  next(_, el) { const g = G(el); S.write([['update', 'games/' + g.id, { cur: standings(g).cur + 1 }]]); st.at = null; },
  finish(_, el) {
    const g = G(el), s = standings(g);
    S.write([['update', 'games/' + g.id, { status: 'done', end: Date.now(), totals: s.totals, winners: s.leaders }]]);
  },
  rematch(_, el) { const g = G(el); startGame({ edition: g.edition, group: g.group, players: g.order, rules: g.rules, ses: g.session, name: '' }); },
  async endSession(id) {
    if (!await ask({ title: 'Sitzung beenden?', text: 'Alle Spiele bleiben im Verlauf. Der Sitzungscode zeigt weiterhin das Ergebnis.', yes: 'Beenden' })) return;
    S.write([['update', 'sessions/' + id, { open: false }]]); st.session = null;
  },
  menu(id) {
    openSheet(() => { const g = tidy(game(id)), done = g.status === 'done'; return html`${sheetHead('Spiel')}<div class="stack">
      <a class="btn quiet" href="#/neu">Neues Spiel starten</a><button class="btn quiet" data-act="gameRules" data-arg="${id}">Regeln ändern</button><button class="btn quiet" data-act="gamePlayers" data-arg="${id}">Mitspieler ändern</button>
      ${done ? html`<button class="btn quiet" data-act="reopen" data-arg="${id}">Wieder öffnen</button>` : html`<button class="btn quiet" data-act="finish2" data-arg="${id}">Jetzt schon beenden</button>`}
      <button class="btn danger" data-act="delGame" data-arg="${id}">Spiel löschen</button></div>`; });
  },
  gameRules(id) { closeSheet(); const g = tidy(game(id)); openRules(g.edition, g.rules, rules => {
    const s = standings({ ...g, rules });
    S.write([['update', 'games/' + id, g.status === 'done' ? { rules, totals: s.totals, winners: s.leaders } : { rules }]]); toast('Regeln geändert, alles neu gerechnet');
  }, 'Regeln für dieses Spiel'); },
  gamePlayers(id) {
    closeSheet(); const g = tidy(game(id)); form = { gid: id, players: [...g.order] };
    openSheet(() => html`${sheetHead('Mitspieler')}<form data-submit="gamePlayers"><p class="hint">Wer später einsteigt, startet bei 0. Punkte von Ausgestiegenen bleiben gespeichert, falls sie zurückkommen.</p>
      <div class="chips">${[...new Set([...form.players, ...g.order, ...activePlayers().map(p => p.id)])].map(p => { const i = form.players.indexOf(p); return html`<button type="button" class="chip" data-key="${p}" data-act="member" data-arg="${p}" aria-pressed="${String(i >= 0)}">${i >= 0 ? html`<b>${i + 1}</b> ` : ''}${nameOf(p, g)}</button>`; })}</div>
      <button class="btn" ${raw(form.players.length < 2 ? 'disabled' : '')}>Übernehmen</button></form>`);
  },
  reopen(id) { closeSheet(); const g = game(id); S.write([['update', 'games/' + id, { status: 'live', end: undefined, totals: undefined, winners: undefined }], ['update', 'sessions/' + g.session, { open: true, game: id }]]); st.session = g.session; go('#/spiel'); },
  finish2(id) { closeSheet(); act.finish(0, { dataset: { arg: id } }); },
  async delGame(id) {
    closeSheet();
    if (!await ask({ title: 'Spiel löschen?', text: 'Das Spiel verschwindet auch aus der Statistik. Das lässt sich nicht rückgängig machen.', yes: 'Endgültig löschen', danger: true })) return;
    const g = game(id), s = session(g.session), rest = (s?.games || []).filter(x => x !== id), ops = [['del', 'games/' + id]];
    if (s) { if (rest.length) ops.push(['update', 'sessions/' + s.id, { games: rest, game: rest.at(-1) }]); else ops.push(['del', 'sessions/' + s.id], ['del', 'codes/' + s.code]); }
    S.write(ops); if (route().page === 'partie') go('#/verlauf');
  },

  /* Neues Spiel */
  edition(v) { const n = st.neu, l = st.groups[n.group]?.last; n.edition = v; n.rules = cleanRules(v, l?.edition === v ? l.rules : baseRules(v)); draw(); },
  group(v) { if (v) pickGroup(v); else st.neu.group = null; draw(); },
  toggle(v) { toggle(st.neu.players, v); draw(); },
  newRules() { openRules(st.neu.edition, st.neu.rules, r => { st.neu.rules = r; draw(); }); },
  useSession(v) { st.neu.ses = v || null; draw(); },
  start() { startGame(st.neu); },

  /* Regeln */
  step(k, el) { const r = ruleForm.r; r[k] = Math.max(0, (Number(r[k]) || 0) + Number(el.dataset.by)); r[k] = cleanRules(ruleForm.edition, r)[k]; refreshSheet(); },
  addExtra() {
    const n = document.getElementById('xn'), p = document.getElementById('xp'), pts = parseInt(p.value.replace(/[−–]/g, '-').replace(/[^\d-]/g, ''), 10);
    if (!n.value.trim() || !Number.isFinite(pts)) { toast('Bitte Bezeichnung und Punkte angeben.', true); return false; }
    ruleForm.r.extras.push({ id: 'x' + Date.now().toString(36), name: n.value.trim(), pts }); n.value = ''; p.value = ''; refreshSheet(); return true;
  },
  delExtra(i) { ruleForm.r.extras.splice(Number(i), 1); refreshSheet(); },
  baseRules(k) { openRules(k, baseRules(k), r => { S.write([['update', 'app/config', { ['rules.' + k]: r }]]); toast('Gilt ab dem nächsten Spiel'); }, 'Standard: ' + EDITIONS[k].name); },

  /* Leute */
  editPlayer: openPlayer, editGroup: openGroup, stat: openStat,
  color(i) { form.color = Number(i); refreshSheet(); },
  member(p) { toggle(form.players, p); refreshSheet(); },
  hide(id) { S.write([['update', 'players/' + id, { archived: true }]]); closeSheet(); },
  unhide(id) { S.write([['update', 'players/' + id, { archived: undefined }]]); },
  delGroup(id) { S.write([['update', 'groups/' + id, { archived: true }]]); closeSheet(); toast('Runde gelöscht, die Spiele bleiben'); },

  /* Zugang */
  newCode: openNewCode,
  codeRole(v) { form.role = v; if (form.code.length === 7 || form.code.length === 14) form.code = newCode(v === 'admin' ? 14 : 7); refreshSheet(); },
  async delCode(c) { if (await ask({ title: 'Code löschen?', text: `Wer mit „${st.codes[c].name}“ drin ist, sieht danach nichts mehr.`, yes: 'Code löschen', danger: true })) S.write([['del', 'codes/' + c]]); },
  async logout() {
    if (S.mode === 'demo') { demoFlag(false); location.href = location.pathname; return; }
    if (!await ask({ title: 'Abmelden?', text: isAdmin() ? `Merk dir vorher deinen Admin-Code: ${st.me.code}` : 'Du brauchst den Code dann wieder.', yes: 'Abmelden' })) return;
    dropSubs(); await S.logout(); go('#/spiel');
  },
  async testRights() {
    st.busy = true; st.test = null; draw();
    const view = list(st.codes).find(c => c.role === 'view'), guest = list(st.codes).find(c => c.role === 'guest');
    try { st.test = await S.testRights({ viewCode: view?.id, guestCode: guest?.id, guestSession: guest?.session }); } catch (e) { toast(e.message, true); }
    st.busy = false; draw();
  },
  demo() { demoFlag(true); location.reload(); },
  demoRole() { S.login(isAdmin() ? 'DEMOFAMILIE' : 'DEMOADMIN'); },
  demoReset() { S.reset(); toast('Beispieldaten sind wieder wie am Anfang'); },
};

const submit = {
  login: () => tryLogin(st.login),
  async setup() {
    const s = st.setup, code = normCode(s.code);
    if (code.length < 7) { st.note = 'Der Familien-Code braucht mindestens 7 Zeichen.'; return draw(); }
    st.busy = true; st.note = ''; draw();
    try {
      const at = Date.now();
      await S.setup({ config: { family: s.family.trim(), rules: DEFAULT_RULES }, adminCode: s.admin, codes: [{ id: s.admin, role: 'admin', name: s.name.trim(), at }, { id: code, role: 'view', name: s.family.trim(), at }] });
      st.fresh = false; st.setup = null; go('#/leute');
      openSheet(() => html`${sheetHead('Deine zwei Codes')}<p>Zum Zuschauen, für alle:</p><p class="code xl">${code}</p><p>Dein Admin-Code. Speichere ihn jetzt, zum Beispiel in deinem Passwortmanager. Damit kommst du auf jedem Gerät wieder rein:</p><p class="code xl">${s.admin}</p><button class="btn" data-act="close">Hab ich gespeichert</button>`);
    } catch (e) { st.note = e.message; }
    st.busy = false; draw();
  },
  quickPlayer(f) { const i = f.querySelector('input'), ids = addPlayers(i.value); ids.forEach(id => { if (!st.neu.players.includes(id)) st.neu.players.push(id); }); i.value = ''; draw(); },
  players(f) { const i = f.querySelector('input'); addPlayers(i.value); i.value = ''; },
  player() { if (form.name.trim()) { S.write([['update', 'players/' + form.id, { name: form.name.trim(), color: form.color }]]); closeSheet(); } },
  group() {
    const d = { name: form.name.trim(), players: form.players };
    if (!d.name) return;
    S.write([form.id ? ['update', 'groups/' + form.id, d] : ['set', 'groups/' + S.id(), { ...d, at: Date.now() }]]); closeSheet();
  },
  gamePlayers() {
    const g = tidy(game(form.gid)), names = { ...g.names }; form.players.forEach(p => { names[p] ||= { n: nameOf(p), c: st.players[p]?.color ?? 0 }; });
    const patch = { order: form.players, names };
    if (g.status === 'done') { const s = standings({ ...g, order: form.players }); Object.assign(patch, { totals: s.totals, winners: s.leaders }); }
    S.write([['update', 'games/' + g.id, patch]]); closeSheet();
  },
  rules() {
    // Halb ausgefüllte Extrapunkte nicht stillschweigend verlieren.
    if (document.getElementById('xn').value.trim() && !act.addExtra()) return;
    const { edition, r, onSave } = ruleForm, clean = cleanRules(edition, r);
    if (!clean.target && !clean.maxRounds) return toast('Ohne Punkteziel braucht es ein Durchgangslimit.', true);
    closeSheet(); onSave(clean);
  },
  newCode() {
    const id = normCode(form.code);
    if (id.length < 7) return toast('Der Code braucht mindestens 7 Zeichen.', true);
    if (st.codes[id]) return toast('Diesen Code gibt es schon.', true);
    S.write([['set', 'codes/' + id, { role: form.role, name: form.name.trim(), at: Date.now() }]]);
    openShare(id, form.name.trim(), form.role);
  },
  family(f) { S.write([['update', 'app/config', { family: f.querySelector('input').value.trim() }]]); toast('Gespeichert'); },
};
const input = {
  code(v) { st.login = v; st.note = ''; draw(); },
  setup(v, el) { st.setup[el.dataset.k] = v; draw(); },
  sname(v) { st.neu.name = v; },
  form(v, el) { form[el.dataset.k] = v; },
  rule(v, el) { ruleForm.r[el.dataset.k] = v.replace(/\D/g, ''); },
  brutal(_, el) { ruleForm.r.brutal = el.checked; },
};

async function tryLogin(text) {
  const code = normCode(text);
  if (!code) { st.note = 'Bitte zuerst einen Code eingeben.'; return draw(); }
  st.busy = true; st.note = ''; draw();
  try { await S.login(code); st.login = ''; } catch (e) { st.note = e.message; }
  st.busy = false; draw();
}
/** Link mit Code (#K7MXQ2P): anmelden, oder bei Mitgliedern gleich die Sitzung öffnen. */
async function useLink() {
  const h = decodeURIComponent(location.hash.slice(1));
  if (!h || h.startsWith('/')) return;
  const code = normCode(h);
  history.replaceState(null, '', location.pathname + location.search + '#/spiel');
  if (code.length < 7 || S.mode === 'none') return;
  if (!st.me) { st.login = code; return tryLogin(code); }
  if (code === st.me.code) return;
  try {
    const c = await S.lookup(code), lvl = { guest: 1, view: 2, admin: 3 };
    if (!c) return toast('Dieser Code gilt nicht mehr.', true);
    if (c.role === 'guest' && !isGuest()) { needSession(c.session); st.session = c.session; const s = session(c.session); if (s && !s.open) go('#/partie/' + s.game); draw(); }
    else if (lvl[c.role] >= lvl[st.me.role]) { dropSubs(); await S.login(code); }
  } catch (e) { toast(e.message, true); }
}

document.addEventListener('click', e => { const el = e.target.closest('[data-act]'); if (el && act[el.dataset.act]) act[el.dataset.act](el.dataset.arg, el); });
document.addEventListener('submit', e => { const f = e.target.dataset.submit; if (f) { e.preventDefault(); submit[f]?.(e.target); } });
document.addEventListener('input', e => { const f = e.target.dataset.input; if (f) input[f]?.(e.target.value, e.target); });
document.addEventListener('pointermove', e => plotAt(e));
document.addEventListener('pointerdown', e => plotAt(e));
function plotAt(e) {
  const svg = e.target.closest?.('svg[data-plot]'); if (!svg) return;
  const b = svg.getBoundingClientRect(), n = Number(svg.dataset.plot), x = (e.clientX - b.left) / b.width * 340;
  const i = Math.max(1, Math.min(n, Math.round((x - 34) / (340 - 34 - 12) * n)));
  if (i !== st.at) { st.at = i; draw(); }
}
addEventListener('hashchange', () => { if (location.hash && !location.hash.startsWith('#/')) return useLink(); if (route().page !== 'neu') st.neu = null; if (sheetOpen() && route().page !== 'leute') closeSheet(); st.at = null; draw(); });

/* Sieg feiern, aber nur wenn man gerade zuschaut, wie es passiert. */
const seen = {};
const celebrate = () => { for (const g of [...list(st.one), ...list(st.games)]) if (g) { if (seen[g.id] === 'live' && g.status === 'done') rain(PLAYER_COLORS); seen[g.id] = g.status; } };
setInterval(celebrate, 400);

/* ---------- Start ---------- */
async function boot() {
  const wantDemo = demoFlag() || location.search.includes('demo');
  if (wantDemo) S = await (await import('./store-demo.js')).openDemoStore();
  else if (!firebaseConfig.apiKey) { S = { mode: 'none' }; st.me = null; return draw(); }
  else S = await (await import('./store-firebase.js')).openFirebaseStore(firebaseConfig);

  S.onError = (e, where) => {
    // Gäste dürfen gelöschte Spiele nicht abfragen. Das ist kein Rauswurf, das Spiel ist nur weg.
    if (e.code === 'denied' && where.startsWith('games/')) return;
    if (e.code === 'denied' && where !== 'write') { dropSubs(); st.me = null; st.note = 'Dein Zugang wurde entfernt oder geändert. Bitte nochmal anmelden.'; draw(); }
    else toast(e.code === 'denied' ? 'Nicht gespeichert, dafür fehlen dir die Rechte.' : e.message, true);
  };
  let first = true;
  await S.start(async (me, err) => {
    const change = st.me?.code !== me?.code || st.me?.role !== me?.role;
    if (change) dropSubs();
    if (!me && first) { try { st.fresh = await S.needsSetup(); } catch (e) { st.note = e.message; } }
    if (err) st.note = err.message;
    st.me = me; paint();
    if (first) { first = false; useLink(); }
  });
}
boot().catch(e => {
  console.error(e);
  morph($app, html`<p class="loading">Die App konnte nicht laden. Prüf die Internetverbindung und lade die Seite neu.</p>`);
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
