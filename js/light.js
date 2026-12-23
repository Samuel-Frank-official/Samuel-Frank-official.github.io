/* The pictures are rendered once per lamp, as grey layers. This mixes them on the graphics card,
   so every light in a picture can be dimmed, coloured or switched off at any time.
   pic = { w, h, mask, layers: { name: [src, scale, x, y, w, h] }, tiles?: { cols, pad, x, y, w, h, mask, layers } } */
function lightBox(canvas, pic, { fit = 'cover', focus = [.5, .5], film = .3, onReady } = {}) {
  const gl = canvas.getContext('webgl2', { antialias: false }) || canvas.getContext('webgl', { antialias: false });
  if (!gl) return null; // the still image below the canvas stays visible
  const two = typeof WebGL2RenderingContext !== 'undefined' && gl instanceof WebGL2RenderingContext;
  const names = Object.keys(pic.layers), slots = [...names]; if (pic.mask) slots.push('mask');
  const packs = Math.ceil(slots.length / 4), tiles = pic.tiles, tileNames = tiles ? Object.keys(tiles.layers) : [], colour = {};
  [...names, ...tileNames.map(n => 'tile.' + n)].forEach(n => { colour[n] = [0, 0, 0]; });

  const shader = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
  const program = frag => {
    const p = gl.createProgram();
    gl.attachShader(p, shader(gl.VERTEX_SHADER, 'attribute vec2 a;varying vec2 v;uniform vec4 at;void main(){v=a;vec2 q=at.xy+a*at.zw;gl_Position=vec4(q*2.-1.,0.,1.);}'));
    gl.attachShader(p, shader(gl.FRAGMENT_SHADER, 'precision highp float;varying vec2 v;' + frag));
    gl.bindAttribLocation(p, 0, 'a'); gl.linkProgram(p); return p;
  };
  const copy = program('uniform sampler2D t;void main(){gl_FragColor=vec4(texture2D(t,v).r);}');
  const dot4 = i => `vec4(${[0, 1, 2, 3].map(k => i * 4 + k < names.length ? '1.' : '0.').join()})`;
  const mix = program(`uniform vec4 view;uniform vec3 c[${packs * 4}];${[...Array(packs)].map((_, i) => `uniform sampler2D p${i};`).join('')}
    ${tiles ? 'uniform sampler2D q0,q1;uniform vec3 d[4];uniform vec4 box;uniform vec2 o0,o1;uniform vec2 pad;uniform float k,n;' : ''}
    void main(){vec2 u=view.xy+vec2(v.x,1.-v.y)*view.zw;if(u.x<0.||u.y<0.||u.x>1.||u.y>1.){gl_FragColor=vec4(0.);return;}
    vec3 L=vec3(0.);float a=1.;vec4 s;
    ${[...Array(packs)].map((_, i) => `s=texture2D(p${i},u);${pic.mask && i === packs - 1 ? `a=s.${'rgba'[(slots.length - 1) % 4]};` : ''}s=pow(s,vec4(2.2))*${dot4(i)};L+=c[${i * 4}]*s.r+c[${i * 4 + 1}]*s.g+c[${i * 4 + 2}]*s.b+c[${i * 4 + 3}]*s.a;`).join('\n')}
    ${tiles ? `vec2 w=(u-box.xy)/box.zw;if(w.x>0.&&w.y>0.&&w.x<1.&&w.y<1.){w=pad+w*(1.-2.*pad);vec2 x=(w+o0)/n,y=(w+o1)/n;s=pow(mix(texture2D(q0,x),texture2D(q0,y),k),vec4(2.2));a=mix(texture2D(q1,x).r,texture2D(q1,y).r,k);L=d[0]*s.r+d[1]*s.g+d[2]*s.b+d[3]*s.a;}` : ''}
    L/=max(a,.02);float m=max(L.r,max(L.g,L.b))+1e-5;vec3 film=clamp(L*(2.51*L+.03)/(L*(2.43*L+.59)+.14),0.,1.);
    float top=clamp(m*(2.51*m+.03)/(m*(2.43*m+.59)+.14),0.,1.);L=pow(mix(L*top/m,film,${film.toFixed(2)}),vec3(1./2.2)); // keep the hue of coloured light
    L+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/255.;gl_FragColor=vec4(L*a,a);}`);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const texture = (w, h) => {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    if (w) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    return t;
  };
  const target = (w, h) => { // four layers share one texture, one per colour channel
    const tex = texture(w, h), fb = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); return { tex, fb, w, h };
  };
  const main = [...Array(packs)].map(() => target(pic.w, pic.h));
  const side = tiles && [tiles.w + 2 * tiles.pad, tiles.h + 2 * tiles.pad], strip = tiles ? [0, 1].map(() => target(side[0] * tiles.cols, side[1] * tiles.cols)) : [];
  function put(img, to, channel, x, y, w, h) {
    const t = texture(); gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, gl.LUMINANCE, gl.UNSIGNED_BYTE, img);
    gl.useProgram(copy); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(gl.getUniformLocation(copy, 't'), 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb); gl.viewport(0, 0, to.w, to.h); gl.colorMask(channel === 0, channel === 1, channel === 2, channel === 3);
    gl.uniform4f(gl.getUniformLocation(copy, 'at'), x / to.w, y / to.h, w / to.w, h / to.h); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    gl.colorMask(true, true, true, true); gl.deleteTexture(t); gl.bindTexture(gl.TEXTURE_2D, to.tex);
    if (two) { gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); }
  }
  const box = { ready: false, pose: [0, 0, 1] }, loaded = new Set(), spot = {};
  const fetchOne = (key, src, place) => loaded.has(key) ? null : (loaded.add(key), new Promise(done => {
    const img = new Image(); img.onload = () => { if (!gl.isContextLost()) place(img); done(); }; img.onerror = done; img.src = src;
  }));
  /* load(['amb', 'moon']) brings in just these layers, load() brings in the rest */
  box.load = async (wanted = names) => {
    const jobs = wanted.filter(n => pic.layers[n]).map(n => { const i = names.indexOf(n), [src, , x = 0, y = 0, w = pic.w, h = pic.h] = pic.layers[n]; return fetchOne(n, src, img => put(img, main[i >> 2], i & 3, x, y, w, h)); });
    if (pic.mask) jobs.push(fetchOne('mask', pic.mask, img => put(img, main[packs - 1], (slots.length - 1) & 3, 0, 0, pic.w, pic.h)));
    if (tiles) { tileNames.forEach((n, i) => jobs.push(fetchOne('tile.' + n, tiles.layers[n][0], img => put(img, strip[0], i, 0, 0, strip[0].w, strip[0].h)))); jobs.push(fetchOne('tilemask', tiles.mask, img => put(img, strip[1], 0, 0, 0, strip[1].w, strip[1].h))); }
    await Promise.all(jobs);
    stale = true; if (!box.ready) { box.ready = true; canvas.classList.add('on'); onReady?.(); }
    box.draw();
  };
  let stale = true, last = '';
  box.set = (name, rgb) => { if (rgb.some((v, i) => Math.abs(v - colour[name][i]) > .006 || !v !== !colour[name][i])) { colour[name] = rgb; stale = true; } };
  box.draw = () => { // does nothing while the light stays the same
    if (!box.ready || gl.isContextLost()) return;
    const cw = canvas.clientWidth, ch = canvas.clientHeight; if (!cw || !ch) return;
    const wide = cw / ch, own = pic.w / pic.h; let vw, vh;
    if (fit === 'height') { vh = 1; vw = wide / own; } else if (wide > own) { vw = 1; vh = own / wide; } else { vh = 1; vw = wide / own; }
    const dpr = Math.min(devicePixelRatio || 1, 2, vw * pic.w * 1.2 / cw), W = Math.round(cw * dpr), H = Math.round(ch * dpr);
    if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
    const now = [W, H, ...box.pose].join(); if (!stale && now === last) return; stale = false; last = now;
    const u = n => (spot[n] ??= gl.getUniformLocation(mix, n)), at = (f, v) => fit === 'height' ? f - v / 2 : (1 - v) * f;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.useProgram(mix);
    gl.uniform4f(u('at'), 0, 0, 1, 1); gl.uniform4f(u('view'), at(focus[0], vw), fit === 'height' ? 0 : (1 - vh) * focus[1], vw, vh);
    const c = new Float32Array(packs * 12); names.forEach((n, i) => c.set(colour[n].map(v => v * pic.layers[n][1]), i * 3)); gl.uniform3fv(u('c'), c);
    main.forEach((m, i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, m.tex); gl.uniform1i(u('p' + i), i); });
    if (tiles) {
      strip.forEach((m, i) => { gl.activeTexture(gl.TEXTURE0 + packs + i); gl.bindTexture(gl.TEXTURE_2D, m.tex); gl.uniform1i(u('q' + i), packs + i); });
      const d = new Float32Array(12); tileNames.forEach((n, i) => d.set(colour['tile.' + n].map(v => v * tiles.layers[n][1]), i * 3)); gl.uniform3fv(u('d'), d);
      const [p, q, k] = box.pose, cell = i => [i % tiles.cols, Math.floor(i / tiles.cols)];
      gl.uniform2fv(u('o0'), cell(p)); gl.uniform2fv(u('o1'), cell(q)); gl.uniform1f(u('k'), k); gl.uniform1f(u('n'), tiles.cols); gl.uniform2f(u('pad'), tiles.pad / side[0], tiles.pad / side[1]);
      gl.uniform4f(u('box'), tiles.x / pic.w, tiles.y / pic.h, tiles.w / pic.w, tiles.h / pic.h);
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  };
  canvas.addEventListener('webglcontextlost', () => { box.ready = false; canvas.classList.remove('on'); });
  return box;
}
/* Pictures further down are only loaded when they come close */
const whenNear = (el, fn) => { const o = new IntersectionObserver(e => { if (e.some(x => x.isIntersecting)) { o.disconnect(); fn(); } }, { rootMargin: '900px 0px' }); o.observe(el); };
