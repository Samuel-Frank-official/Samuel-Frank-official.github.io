// Reine Rechenlogik: Editionen, Wertung, Spielstand. Kein DOM, kein Netz.

export const EDITIONS = {
  normal: {
    name: 'Normal',
    cards: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    mods: ['x2', '+2', '+4', '+6', '+8', '+10'],
  },
  fies: {
    name: 'Voll fies',
    cards: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13],
    mods: ['/2', '-2', '-4', '-6', '-8', '-10'],
  },
};

export const DEFAULT_RULES = {
  normal: { target: 200, maxRounds: 0, flipCount: 7, flipBonus: 15, brutal: false, extras: [] },
  fies: { target: 200, maxRounds: 0, flipCount: 7, flipBonus: 15, brutal: false, extras: [] },
};

export const modLabel = m => m === 'x2' ? '×2' : m === '/2' ? '÷2' : m.replace('-', '−');
export const signed = n => (n < 0 ? '−' + Math.abs(n) : '+' + n);
export const num = n => (n < 0 ? '−' + Math.abs(n) : String(n));

/** Gemeinsame Form für Regeln, auch wenn Felder fehlen oder Unsinn drinsteht. */
export function cleanRules(edition, r = {}) {
  const d = DEFAULT_RULES[edition];
  const int = (v, min, max, fallback) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) && v !== '' && v !== null ? Math.min(max, Math.max(min, n)) : fallback;
  };
  return {
    target: int(r.target, 0, 9999, d.target),
    maxRounds: int(r.maxRounds, 0, 99, d.maxRounds),
    flipCount: int(r.flipCount, 2, edition === 'fies' ? 15 : 13, d.flipCount),
    flipBonus: int(r.flipBonus, 0, 999, d.flipBonus),
    brutal: edition === 'fies' && !!r.brutal,
    extras: (r.extras || []).filter(x => x && x.name).slice(0, 12)
      .map((x, i) => ({ id: x.id || 'x' + i, name: String(x.name).slice(0, 30), pts: int(x.pts, -999, 999, 0) })),
  };
}

/**
 * Wertet einen Eintrag aus.
 * Eintrag: { b: verzockt, c: [Zahlenkarten], m: [Sonderkarten], x: [Extra-IDs],
 *            n: direkt eingetippte Punkte, f: Flip 7 bei direkter Eingabe,
 *            h: Spieler, dem der Bonus abgezogen wird (nur Brutal) }
 */
export function scoreEntry(entry, edition, rules) {
  if (!entry) return { pts: 0, flip: false, bust: false, steps: '' };
  const extras = (entry.x || []).map(id => rules.extras.find(x => x.id === id)).filter(Boolean);
  const extra = extras.reduce((s, x) => s + x.pts, 0);
  const steps = [];
  let pts = 0, flip = false;

  if (entry.n !== undefined && entry.n !== null) {
    pts = entry.n;
    flip = !!entry.f;
    steps.push(num(pts));
    if (flip && !entry.h) { pts += rules.flipBonus; steps.push('+ ' + rules.flipBonus + ' Bonus'); }
  } else {
    const cards = entry.b ? [] : entry.c || [];
    const mods = entry.m || [];
    const sum = cards.reduce((a, b) => a + b, 0);
    flip = cards.length >= rules.flipCount;
    pts = sum;
    if (entry.b) steps.push('Verzockt');
    else if (cards.length) {
      const text = cards.join(' + '), group = cards.length > 1 && mods.some(m => m === 'x2' || m === '/2') && !(edition === 'fies' && cards.includes(0) && !flip);
      steps.push(group ? `(${text})` : text);
    }

    if (edition === 'normal') {
      if (!entry.b) {
        if (mods.includes('x2')) { pts *= 2; steps.push('× 2'); }
        for (const m of mods) if (m !== 'x2') { pts += Number(m); steps.push('+ ' + m.slice(1)); }
      }
    } else {
      // Die Null macht alles zunichte, außer man schafft den Flip 7.
      if (cards.includes(0) && !flip) { pts = 0; steps.push('= 0 wegen der Null'); }
      if (mods.includes('/2') && pts) { pts = Math.floor(pts / 2); steps.push('÷ 2'); }
      // Verzockte kriegen Minuskarten nur im Brutal-Modus ab.
      if (!entry.b || rules.brutal) {
        for (const m of mods) if (m !== '/2') { pts += Number(m); steps.push('− ' + m.slice(1)); }
      }
      if (!rules.brutal && pts < 0) { pts = 0; steps.push('(nicht unter 0)'); }
    }
    if (flip && !entry.h) { pts += rules.flipBonus; steps.push('+ ' + rules.flipBonus + ' Bonus'); }
  }
  for (const x of extras) steps.push(signed(x.pts) + ' ' + x.name);
  return { pts: pts + extra, flip, bust: !!entry.b, steps: steps.join(' ') };
}

/** Punkte aller Spieler in einem Durchgang, inklusive Abzügen durch andere (Brutal). */
export function roundScores(game, no) {
  const cells = game.r?.[no] || {};
  const out = {};
  for (const pid of game.order) out[pid] = { ...scoreEntry(cells[pid], game.edition, game.rules), entry: cells[pid] || null, hits: 0 };
  for (const pid of game.order) {
    const e = cells[pid];
    if (e?.h && out[e.h] && out[pid].flip) { out[e.h].pts -= game.rules.flipBonus; out[e.h].hits += game.rules.flipBonus; }
  }
  return out;
}

export const roundNumbers = game => {
  const max = Math.max(game.cur || 1, ...Object.keys(game.r || {}).filter(k => Object.keys(game.r[k] || {}).length).map(Number));
  return Array.from({ length: max }, (_, i) => i + 1);
};

/** Kompletter Spielstand. */
export function standings(game) {
  const totals = Object.fromEntries(game.order.map(p => [p, 0]));
  const rounds = roundNumbers(game).map(no => {
    const s = roundScores(game, no);
    for (const p of game.order) totals[p] += s[p].pts;
    return { no, scores: s, after: { ...totals } };
  });
  const seat = Object.fromEntries(game.order.map((p, i) => [p, i]));
  const sorted = [...game.order].sort((a, b) => totals[b] - totals[a] || seat[a] - seat[b]);
  const rank = {};
  sorted.forEach((p, i) => { rank[p] = i && totals[p] === totals[sorted[i - 1]] ? rank[sorted[i - 1]] : i + 1; });

  const cur = game.cur || 1;
  const cells = game.r?.[cur] || {};
  const missing = game.order.filter(p => !cells[p]);
  const complete = missing.length === 0;
  const top = sorted.length ? totals[sorted[0]] : 0;
  const leaders = sorted.filter(p => totals[p] === top);
  const byTarget = game.rules.target > 0 && top >= game.rules.target;
  const byRounds = game.rules.maxRounds > 0 && cur >= game.rules.maxRounds;
  const over = complete && (byTarget || byRounds);
  return { totals, rounds, sorted, rank, cur, missing, complete, over, leaders, tie: leaders.length > 1, top };
}

export const rulesText = (edition, r) => [
  r.target ? `bis ${r.target} Punkte` : 'ohne Punkteziel',
  r.maxRounds ? `höchstens ${r.maxRounds} Durchgänge` : null,
  `Flip ${r.flipCount} gibt ${signed(r.flipBonus)}`,
  r.brutal ? 'Brutal-Modus' : null,
  r.extras.length ? `${r.extras.length} ${r.extras.length === 1 ? 'Extrapunkt-Regel' : 'Extrapunkt-Regeln'}` : null,
].filter(Boolean).join(', ');
