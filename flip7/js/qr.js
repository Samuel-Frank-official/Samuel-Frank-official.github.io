// Kleiner QR-Code-Erzeuger: Byte-Modus, Fehlerkorrektur M, Version 1 bis 10.
const ECC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];

const EXP = [], LOG = [];
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 285; }
const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

const rawModules = v => {
  let r = (16 * v + 128) * v + 64;
  if (v >= 2) { const n = Math.floor(v / 7) + 2; r -= (25 * n - 10) * n - 55; if (v >= 7) r -= 36; }
  return r;
};

export function qrMatrix(text) {
  const bytes = [...new TextEncoder().encode(text)];
  let v = 1, dataLen;
  for (; v <= 10; v++) {
    dataLen = Math.floor(rawModules(v) / 8) - ECC[v] * BLOCKS[v];
    if (bytes.length + 2 + (v > 9 ? 1 : 0) <= dataLen) break;
  }
  if (v > 10) throw new Error('Text zu lang für den QR-Code');

  const bits = [];
  const put = (val, len) => { for (let i = len - 1; i >= 0; i--) bits.push((val >> i) & 1); };
  put(4, 4); put(bytes.length, v > 9 ? 16 : 8); bytes.forEach(b => put(b, 8));
  put(0, Math.min(4, dataLen * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let p = 0xec; data.length < dataLen; p ^= 0xec ^ 0x11) data.push(p);

  // Reed-Solomon
  let gen = Array(ECC[v]).fill(0); gen[ECC[v] - 1] = 1;
  for (let i = 0, root = 1; i < ECC[v]; i++, root = mul(root, 2)) for (let j = 0; j < ECC[v]; j++) gen[j] = mul(gen[j], root) ^ (gen[j + 1] || 0);
  const total = Math.floor(rawModules(v) / 8), nb = BLOCKS[v], short = nb - (total % nb), len = Math.floor(total / nb);
  const blocks = [];
  for (let i = 0, k = 0; i < nb; i++) {
    const d = data.slice(k, k += len - ECC[v] + (i < short ? 0 : 1));
    const rem = Array(ECC[v]).fill(0);
    for (const b of d) { const f = b ^ rem.shift(); rem.push(0); gen.forEach((g, j) => { rem[j] ^= mul(g, f); }); }
    blocks.push({ d, e: rem });
  }
  const code = [];
  for (let i = 0; i <= len - ECC[v]; i++) blocks.forEach(b => { if (i < b.d.length) code.push(b.d[i]); });
  for (let i = 0; i < ECC[v]; i++) blocks.forEach(b => code.push(b.e[i]));

  const n = v * 4 + 17, m = Array.from({ length: n }, () => Array(n).fill(false)), fix = m.map(r => r.map(() => false));
  const set = (x, y, on) => { if (x >= 0 && y >= 0 && x < n && y < n) { m[y][x] = !!on; fix[y][x] = true; } };
  for (let i = 0; i < n; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  for (const [cx, cy] of [[3, 3], [n - 4, 3], [3, n - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
    const d = Math.max(Math.abs(dx), Math.abs(dy)); set(cx + dx, cy + dy, d !== 2 && d !== 4);
  }
  if (v > 1) {
    const cnt = Math.floor(v / 7) + 2, step = Math.floor((v * 8 + cnt * 3 + 5) / (cnt * 4 - 4)) * 2;
    const pos = [6]; for (let p = n - 7; pos.length < cnt; p -= step) pos.splice(1, 0, p);
    pos.forEach((x, i) => pos.forEach((y, j) => {
      if ((i === 0 && j === 0) || (i === 0 && j === cnt - 1) || (i === cnt - 1 && j === 0)) return;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(x + dx, y + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }));
  }
  if (v >= 7) {
    let r = v; for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
    const b = (v << 12) | r;
    for (let i = 0; i < 18; i++) { const on = (b >> i) & 1, a = n - 11 + (i % 3), c = Math.floor(i / 3); set(a, c, on); set(c, a, on); }
  }
  const format = mask => {
    const d = mask; let r = d; for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const b = ((d << 10) | r) ^ 0x5412, bit = i => (b >> i) & 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(n - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, n - 15 + i, bit(i));
    set(8, n - 8, true);
  };
  format(0);
  let i = 0;
  for (let right = n - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let k = 0; k < n; k++) for (let j = 0; j < 2; j++) {
      const x = right - j, y = ((right + 1) & 2) === 0 ? n - 1 - k : k;
      if (!fix[y][x] && i < code.length * 8) { m[y][x] = !!((code[i >> 3] >> (7 - (i & 7))) & 1); i++; }
    }
  }
  const masks = [(x, y) => (x + y) % 2, (x, y) => y % 2, x => x % 3, (x, y) => (x + y) % 3, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2, (x, y) => ((x * y) % 2) + ((x * y) % 3), (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2];
  const flip = k => { for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (!fix[y][x] && masks[k](x, y) === 0) m[y][x] = !m[y][x]; };
  const penalty = () => {
    let p = 0, dark = 0;
    for (const get of [(a, b) => m[a][b], (a, b) => m[b][a]]) for (let a = 0; a < n; a++) for (let b = 0, run = 0, last = null; b < n; b++) {
      const c = get(a, b); if (c === last) { run++; if (run === 5) p += 3; else if (run > 5) p++; } else { last = c; run = 1; }
    }
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { dark += m[y][x]; if (x && y && m[y][x] === m[y - 1][x] && m[y][x] === m[y][x - 1] && m[y][x] === m[y - 1][x - 1]) p += 3; }
    return p + Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
  };
  let best = 0, low = Infinity;
  for (let k = 0; k < 8; k++) { format(k); flip(k); const p = penalty(); if (p < low) { low = p; best = k; } flip(k); }
  format(best); flip(best);
  return m;
}

export function qrSvg(text) {
  const m = qrMatrix(text), n = m.length;
  let d = '';
  m.forEach((r, y) => r.forEach((on, x) => { if (on) d += `M${x + 4} ${y + 4}h1v1h-1z`; }));
  return `<svg viewBox="0 0 ${n + 8} ${n + 8}" role="img" aria-label="QR-Code zum Öffnen der Sitzung" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#2B1140"/></svg>`;
}
