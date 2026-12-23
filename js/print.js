/* A small press: whatever is drawn on `layer` (one pixel per dot) is printed as a dot grid.
   Brightness sets size and opacity, a gap always stays visible. Orange on the layer is the signal colour. */
const G = l => { const v = Math.round(Math.max(0, Math.min(1, l)) * 255); return `rgb(${v},${v},${v})`; };
const S = (l = 1) => `rgb(${Math.round(255 * l)},${Math.round(110 * l)},0)`;
const STEPS = 30;
function makePress(canvas, signal = [255, 138, 48]) {
  const out = canvas.getContext('2d');
  const layer = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const press = { cols: 0, rows: 0, cell: 5, layer, signal, fade: null };
  let img, seen, stamps, d, ink;
  press.size = cell => {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    d = Math.max(3, Math.round(cell * dpr)); press.cell = d / dpr;
    canvas.width = Math.max(1, Math.round(canvas.clientWidth * dpr)); canvas.height = Math.max(1, Math.round(canvas.clientHeight * dpr));
    press.cols = Math.ceil(canvas.width / d); press.rows = Math.ceil(canvas.height / d);
    layer.canvas.width = press.cols; layer.canvas.height = press.rows;
    img = out.createImageData(canvas.width, canvas.height); seen = new Int16Array(press.cols * press.rows);
    stamps = Array.from({ length: STEPS + 1 }, (_, k) => {
      const l = k / STEPS, r = d * Math.min(.74, .22 + .72 * Math.sqrt(l)) / 2, a = Math.min(1, .42 + l * .95), s = new Uint8Array(d * d);
      if (k) for (let y = 0; y < d; y++) for (let x = 0; x < d; x++) s[y * d + x] = 255 * a * Math.max(0, Math.min(1, r + .5 - Math.hypot(x + .5 - d / 2, y + .5 - d / 2)));
      return s;
    });
    ink = getComputedStyle(canvas).color.match(/[\d.]+/g).map(Number);
    return press;
  };
  press.again = () => seen.fill(-1);
  press.flush = () => {
    if (!press.cols) return;
    const { cols, rows, fade } = press, px = layer.getImageData(0, 0, cols, rows).data, W = img.width, H = img.height, data = img.data;
    let top = H, bottom = 0;
    for (let j = 0, i = 0; j < rows; j++) for (let c = 0; c < cols; c++, i++) {
      const o = i * 4, r = px[o] * px[o + 3] / 65025, k = r < .035 ? 0 : Math.max(1, Math.round(r * STEPS)), hot = k && px[o + 2] < px[o] * .55 ? 1 : 0, key = k * 2 + hot;
      if (seen[i] === key) continue;
      seen[i] = key;
      const [R, Gr, B] = hot ? press.signal : ink, s = stamps[k], f = fade ? fade[c] : 1, y0 = j * d;
      if (y0 < top) top = y0; if (y0 + d > bottom) bottom = y0 + d;
      for (let y = 0; y < d && y0 + y < H; y++) for (let x = 0; x < d; x++) {
        const X = c * d + x; if (X >= W) break;
        const p = ((y0 + y) * W + X) * 4;
        data[p] = R; data[p + 1] = Gr; data[p + 2] = B; data[p + 3] = s[y * d + x] * f;
      }
    }
    if (bottom > top) out.putImageData(img, 0, 0, 0, top, W, Math.min(H, bottom) - top);
  };
  return press;
}
