// Demo-Speicher: gleiche Schnittstelle wie Firebase, alles bleibt in diesem Browser.
import { DEFAULT_RULES, cleanRules, standings } from './rules.js';

const KEY = 'flipbuch-demo';

function seed() {
  // Erfundene Beispieldaten mit festem Zufall, damit die Demo immer gleich aussieht.
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const pick = a => a[Math.floor(rnd() * a.length)];
  const d = {
    'app/setup': { at: 1 },
    'app/config': { family: 'Demo', rules: { normal: cleanRules('normal', DEFAULT_RULES.normal), fies: cleanRules('fies', { ...DEFAULT_RULES.fies, extras: [{ id: 'x0', name: 'Kuchen gebracht', pts: 5 }] }) } },
    'codes/DEMOADMIN': { role: 'admin', name: 'Admin', at: 1 },
    'codes/DEMOFAMILIE': { role: 'view', name: 'Familie', at: 1 },
  };
  const names = ['Anna', 'Bruno', 'Carla', 'David', 'Eva', 'Felix'];
  names.forEach((n, i) => { d['players/p' + i] = { name: n, color: i, at: i }; });
  d['groups/g0'] = { name: 'Spieleabend', players: ['p0', 'p1', 'p2', 'p3'], at: 1 };
  d['groups/g1'] = { name: 'Alle zusammen', players: ['p0', 'p1', 'p2', 'p3', 'p4', 'p5'], at: 2 };

  const hand = ed => {
    const deck = [0];
    for (let n = 1; n <= (ed === 'fies' ? 13 : 12); n++) for (let k = 0; k < n; k++) deck.push(n);
    const c = [], m = [], stop = 3 + Math.floor(rnd() ** 1.7 * 4.8);
    while (c.length < 7) {
      const n = deck.splice(Math.floor(rnd() * deck.length), 1)[0];
      if (c.includes(n) && !(n === 13 && c.filter(x => x === 13).length < 2)) return { b: true };
      c.push(n);
      if (c.length >= stop && !(ed === 'fies' && c.includes(0))) break;
    }
    if (rnd() < .28) m.push(pick(ed === 'fies' ? ['/2', '-2', '-4', '-6', '-8', '-10'] : ['x2', '+2', '+4', '+6', '+8', '+10']));
    return m.length ? { c, m } : { c };
  };
  const now = Date.now(), DAY = 864e5;
  [152, 118, 97, 61, 40, 33, 12, 5, 0].forEach((ago, i) => {
    const live = ago === 0, ed = i % 2 && !live ? 'normal' : 'fies', grp = i % 3 === 1 ? 'g1' : 'g0', sid = 's' + i, gid = 'm' + i;
    const at = now - ago * DAY - (live ? 24e5 : 0), order = d['groups/' + grp].players;
    const g = {
      session: sid, group: grp, edition: ed, rules: d['app/config'].rules[ed], order, at, r: {}, cur: 1, status: 'live',
      names: Object.fromEntries(order.map(p => [p, { n: d['players/' + p].name, c: d['players/' + p].color }])),
    };
    for (let no = 1; no < 60; no++) {
      g.cur = no;
      g.r[no] = Object.fromEntries(order.map(p => [p, hand(ed)]));
      const st = standings(g);
      if (live && no === 4) { delete g.r[no][order[3]]; break; }
      if (st.over && !st.tie) { Object.assign(g, { status: 'done', end: at + no * 4e5, totals: st.totals, winners: st.leaders }); break; }
    }
    d['games/' + gid] = g;
    const code = ('DEMO' + 'ABCDEFGHJ'[i] + '7X').slice(0, 7);
    d['sessions/' + sid] = { code, name: d['groups/' + grp].name, group: grp, at, open: live, game: gid, games: [gid] };
    d['codes/' + code] = { role: 'guest', name: d['groups/' + grp].name, session: sid, at };
  });
  return d;
}

export async function openDemoStore() {
  let data;
  const load = () => { try { data = JSON.parse(localStorage.getItem(KEY)) || null; } catch { data = data || null; } };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* privater Modus: bleibt im Speicher */ } };
  load();
  if (!data) { data = { docs: seed(), me: 'DEMOADMIN' }; save(); }

  const subs = new Set();
  const clone = x => JSON.parse(JSON.stringify(x));
  const one = p => (data.docs[p] ? { ...clone(data.docs[p]), id: p.split('/')[1] } : null);
  const all = (col, w) => Object.keys(data.docs).filter(k => k.startsWith(col + '/')).map(one).filter(x => !w || x[w[0]] === w[1]);
  const flush = () => queueMicrotask(() => subs.forEach(f => f()));
  const sub = f => { subs.add(f); queueMicrotask(f); return () => subs.delete(f); };
  addEventListener('storage', e => { if (e.key === KEY) { load(); if (data) flush(); } });

  let onMe = () => {};
  const tellMe = () => { const c = one('codes/' + data.me); onMe(c ? { ...c, code: c.id } : null); };
  const rnd = () => 'd' + Math.random().toString(36).slice(2, 11);

  return {
    mode: 'demo',
    onError: () => {},
    id: rnd,
    async start(cb) { onMe = cb; tellMe(); },
    async needsSetup() { return false; },
    async lookup(code) { return one('codes/' + code); },
    async login(code) {
      if (!one('codes/' + code)) throw Object.assign(new Error('Diesen Code gibt es in der Demo nicht.'), { code: 'wrong' });
      data.me = code; save(); tellMe();
    },
    async logout() { data.me = null; save(); tellMe(); },
    reset() { data = { docs: seed(), me: 'DEMOADMIN' }; save(); tellMe(); flush(); },
    watch: (path, cb) => sub(() => cb(one(path))),
    watchAll: (col, cb, w) => sub(() => cb(all(col, w))),
    async write(ops) {
      for (const [op, path, v] of ops) {
        if (op === 'set') data.docs[path] = clone(v);
        if (op === 'del') delete data.docs[path];
        if (op === 'update' && data.docs[path]) for (const [k, x] of Object.entries(v)) {
          const keys = k.split('.'), last = keys.pop();
          let o = data.docs[path];
          for (const key of keys) o = o[key] ||= {};
          if (x === undefined) delete o[last]; else o[last] = clone(x);
        }
      }
      save(); flush();
    },
  };
}
