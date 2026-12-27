import { standings } from './rules.js';

/** Alle Kennzahlen aus fertigen Spielen. games: beliebige Reihenfolge. */
export function computeStats(games, nameOf) {
  const done = games.filter(g => g.status === 'done').sort((a, b) => a.at - b.at);
  const P = {};
  const get = (id, g) => P[id] ||= {
    id, name: nameOf(id, g), games: 0, wins: 0, points: 0, best: -Infinity, rounds: 0, roundPoints: 0,
    bestRound: -Infinity, busts: 0, flips: 0, cards: {}, places: [], streak: 0, maxStreak: 0, vs: {},
  };
  const rec = { games: done.length, rounds: 0, top: null, round: null, close: null };

  for (const g of done) {
    const s = standings(g);
    const winners = g.winners?.length ? g.winners : s.leaders;
    for (const id of g.order) {
      const p = get(id, g), t = s.totals[id];
      p.games++; p.points += t; p.best = Math.max(p.best, t);
      p.places.push({ rank: s.rank[id], of: g.order.length, game: g.id, at: g.at });
      if (winners.includes(id)) { p.wins++; p.streak++; p.maxStreak = Math.max(p.maxStreak, p.streak); } else p.streak = 0;
      if (!rec.top || t > rec.top.pts) rec.top = { pts: t, id, game: g.id };
      for (const o of g.order) if (o !== id) {
        const v = p.vs[o] ||= { won: 0, lost: 0 };
        if (t > s.totals[o]) v.won++; else if (t < s.totals[o]) v.lost++;
      }
    }
    if (s.sorted.length > 1) {
      const gap = s.totals[s.sorted[0]] - s.totals[s.sorted[1]];
      if (!rec.close || gap < rec.close.gap) rec.close = { gap, a: s.sorted[0], b: s.sorted[1], game: g.id };
    }
    for (const r of s.rounds) {
      let any = false;
      for (const id of g.order) {
        const c = r.scores[id];
        if (!c.entry) continue;
        any = true;
        const p = get(id, g);
        p.rounds++; p.roundPoints += c.pts;
        if (c.bust) p.busts++;
        if (c.flip) p.flips++;
        for (const n of c.entry.c || []) if (!c.bust) p.cards[n] = (p.cards[n] || 0) + 1;
        if (c.pts > p.bestRound) p.bestRound = c.pts;
        if (!rec.round || c.pts > rec.round.pts) rec.round = { pts: c.pts, id, game: g.id, no: r.no };
      }
      if (any) rec.rounds++;
    }
  }

  const players = Object.values(P).map(p => ({
    ...p,
    rate: p.wins / p.games,
    avg: p.points / p.games,
    avgRound: p.rounds ? p.roundPoints / p.rounds : 0,
    bustRate: p.rounds ? p.busts / p.rounds : 0,
    fav: Object.entries(p.cards).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null,
  }));
  const maxBy = (f, ok = () => true) => players.filter(ok).reduce((a, b) => (!a || f(b) > f(a) ? b : a), null);
  rec.active = maxBy(p => p.games);
  rec.streak = maxBy(p => p.maxStreak, p => p.maxStreak > 1);
  rec.flips = maxBy(p => p.flips, p => p.flips > 0);
  rec.gambler = maxBy(p => p.bustRate, p => p.rounds >= 5 && p.busts > 0);
  return { players, rec, done };
}

/** Spiele pro Monat für die letzten n Monate. */
export function perMonth(games, n = 6, now = new Date()) {
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - (n - 1 - i), 1);
    const e = new Date(d.getFullYear(), d.getMonth() + 1, 1);
    return { date: d, count: games.filter(g => g.at >= +d && g.at < +e).length };
  });
}
