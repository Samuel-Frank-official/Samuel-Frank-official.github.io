/* The start page. One number, the time of day, drives the sky, the lamps and the solar tracker.
   Things are rendered, light in the sky is printed in dots.
   Orange is always the one thing the sentence below the title talks about. */
const TAU = Math.PI * 2, DAY = 1440;
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const smooth = (a, b, v) => { const k = clamp((v - a) / (b - a)); return k * k * (3 - 2 * k); };
const mix = (a, b, k) => a + (b - a) * k;

/* Sunrise and sunset for the middle of Austria, good to a few minutes */
function austria(date = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Vienna', hourCycle: 'h23', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(date).map(x => [x.type, +x.value]));
  const minutes = p.hour * 60 + p.minute;
  const utc = date.getUTCHours() * 60 + date.getUTCMinutes();
  const offset = Math.round(((minutes - utc + DAY) % DAY) / 60) * 60;
  const n = Math.round((Date.UTC(date.getUTCFullYear(), p.month - 1, p.day) - Date.UTC(date.getUTCFullYear(), 0, 0)) / 864e5);
  const b = TAU * (n - 81) / 364, eot = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);
  const tilt = -.4093 * Math.cos(TAU * (n + 10) / 365), lat = 47.6 * Math.PI / 180;
  const half = Math.acos(clamp((Math.sin(-.01454) - Math.sin(lat) * Math.sin(tilt)) / (Math.cos(lat) * Math.cos(tilt)), -1, 1)) / TAU * DAY;
  const noon = 720 - 14 * 4 - eot + offset;
  return { minutes, rise: noon - half, set: noon + half, moon: ((date / 864e5 - 10962.76) / 29.530588) % 1 };
}

const hero = $('top'), stage = $('stage'), hour = $('hour'), sky = makePress($('sky')), c = sky.layer;
let sun = austria(), time = sun.minutes, stars = [], W = 0, H = 0, gy = 0, words = [];
let mode = 'live', tween = null, visible = true, over = null;
const ALARM = 405; // minutes after midnight in the picture, not my real alarm

/* ---------- where things are: the picture shows x -58 to 158 and y -30 to 92, seen from this point ---------- */
const EYE = [48.5, 34, 330], TALL = 122, spots = { tracker: [-39, 0, -9, 34, -22], alarm: [30, 24, 47, 46, -34], agents: [54, 24, 80, 46, -32], ephemeris: [32, 49, 65, 78, -24], wheel: [2, 0, 25, 22, -40], homelab: [36, -24, 62, -2, -16] };
const seen = (x, y, z) => { const k = EYE[2] / (EYE[2] - z); return [EYE[0] + (x - EYE[0]) * k, EYE[1] + (y - EYE[1]) * k]; };
const house = lightBox($('house'), HOUSE, { fit: 'height', focus: [(EYE[0] + 58) / 216, 0], onReady: () => refresh() });
function layout() {
  W = $('sky').clientWidth; H = $('sky').clientHeight; if (!W || !H || !stage.clientHeight) return;
  sky.size(W < 700 ? 3.6 : 5);
  const top = $('sky').getBoundingClientRect(), box = stage.getBoundingClientRect(), u = box.height / TALL;
  gy = Math.round((box.top - top.top + 91 * u) / sky.cell); 
  words = [...hero.querySelectorAll('.name, em span')].map(el => { const r = el.getBoundingClientRect(), m = r.height * .16; return [r.left, r.top + m, r.right, r.bottom - m].map((v, i) => (v - (i % 2 ? top.top : top.left)) / sky.cell); });
  let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  stars = Array.from({ length: Math.round(sky.cols * gy / 260) }, () => [Math.floor(rnd() * sky.cols), Math.floor(rnd() * (gy - 4)), .12 + rnd() * rnd() * .85]);
  for (const [name, [x0, y0, x1, y1, z]] of Object.entries(spots)) {
    const s = stage.querySelector(`a[data-spot=${name}]`).style, [a, b] = seen(x0, y1, z), [d, e] = seen(x1, y0, z);
    s.left = box.width / 2 + (a - EYE[0]) * u + 'px'; s.top = (92 - b) * u + 'px'; s.width = (d - a) * u + 'px'; s.height = (b - e) * u + 'px';
  }
  sky.again();
}

/* ---------- the sky, in dots ---------- */
function light(t) {
  const day = smooth(sun.rise - 25, sun.rise + 55, t) * (1 - smooth(sun.set - 55, sun.set + 25, t));
  return { day, low: 1 - smooth(10, 95, Math.min(Math.abs(t - sun.rise), Math.abs(t - sun.set))) };
}
const track = () => [sky.cols * .05, sky.cols * .95];
function body(t) { // sun or moon, in dots
  const up = t > sun.rise - 24 && t < sun.set + 24, len = sun.set - sun.rise + 48;
  const f = up ? (t - sun.rise + 24) / len : ((t - sun.set - 24 + DAY) % DAY) / (DAY - len), [a, b] = track(), high = (W < 700 ? 96 : 150) / sky.cell;
  return { up, f, x: mix(a, b, f), y: gy + 9 - (gy + 9 - high) * Math.pow(Math.sin(Math.PI * f), .6) };
}
const grain = (x, y) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };
function drawSky(t, hot) {
  const { cols, rows } = sky, { day, low } = light(t), s = body(t), img = c.createImageData(cols, rows), px = img.data, R = s.up ? 9 : 7, reach = W < 700 ? 900 : 2300;
  const put = (x, y, l, on) => { const o = (y * cols + x) * 4, v = Math.min(1, l) * 255; px[o] = v; px[o + 1] = on ? v * .43 : v; px[o + 2] = on ? 0 : v; };
  for (let i = 3; i < px.length; i += 4) px[i] = 255;
  if (day < .95) for (const [x, y, l] of stars) put(x, y, l * (1 - day));
  const end = Math.min(gy, rows);
  if (s.up) for (let y = 0; y < end; y++) for (let x = 0; x < cols; x++) {
    let l = Math.exp(-((x - s.x) ** 2 + (y - s.y) ** 2) / reach) * (.34 * day + .34 * low) * smooth(gy + 2, gy - 12, y);
    if (l > .05) for (const [x0, y0, x1, y1] of words) l *= 1 - .72 * clamp(1 - Math.hypot(Math.max(x0 - x, x - x1, 0), Math.max(y0 - y, y - y1, 0)) / 12); // step back behind words
    if (l < .2) l = grain(x, y) * .2 < l ? Math.max(.05, l * .8) : 0; // thin light falls apart into loose dots
    if (l > .03) put(x, y, l);
  }
  const a = sun.moon * TAU, lx = Math.sin(a), lz = -Math.cos(a), X = Math.round(s.x), Y = Math.round(s.y);
  for (let j = -R - 2; j <= R + 2; j++) for (let i = -R - 2; i <= R + 2; i++) {
    const x = X + i, y = Y + j, d = Math.hypot(i, j) / (R + .3);
    if (y >= end || y < 0 || x < 0 || x >= cols || d > 1.22) continue;
    put(x, y, d > 1 ? 0 : s.up ? 1 - .45 * d * d : clamp(i / R * lx + Math.sqrt(1 - d * d) * lz, .05, 1), hot === 'sun' && s.up);
  }
  c.putImageData(img, 0, 0); sky.flush();
  $('grab').style.transform = `translate(${s.x * sky.cell}px,${Math.min(s.y, gy - 6) * sky.cell}px)`;
}

/* ---------- the light in the house ---------- */
const WARM = [1, .8, .58], COOL = [.92, .96, 1], SIGNAL = [1, .29, .04], NOON = [1, .98, .95], DUSK = [1, .66, .36];
const GLOW = { alarm: ['alarm', 1.1], agents: ['laptop', 1.5], ephemeris: ['telescope', 1], wheel: ['wheel', .55], homelab: ['server', 1.25], printer: ['printer', 3], lamp: ['bed', 8], tracker: ['tile.glow', 1] };
const level = {}, ease = (key, to, dt, ms = 260) => (level[key] = still.matches || level[key] === undefined ? to : Math.abs(to - level[key]) < .004 ? to : level[key] + (to - level[key]) * (1 - Math.exp(-dt / ms)));
let pose = { from: 0, to: 0, at: -1e9 };
function lightHouse(t, hot, ms, dt) {
  if (!house) return;
  const { day, low } = light(t), night = 1 - day, tint = NOON.map((v, i) => mix(v, DUSK[i], low)), put = (name, k, rgb) => house.set(name, rgb.map(v => v * k));
  put('amb', .045 + .5 * day, COOL); put('tile.amb', .045 + .5 * day, COOL); put('moon', 1.9 * night + .1, COOL); put('tile.moon', 1.9 * night + .1, COOL);
  const f = clamp((t - sun.rise) / (sun.set - sun.rise)) * 8, i = Math.min(7, Math.floor(f)), power = day * mix(.95, .75, low);
  for (let n = 0; n < 9; n++) put('sun' + n, power * (n === i ? 1 - f + i : n === i + 1 ? f - i : 0), tint);
  put('tile.sun', power, tint);
  // the tracker turns in steps, like the real one, and goes back east after sunset
  const step = t > sun.rise && t < sun.set + 26 ? Math.round(f) : 0;
  if (step !== pose.to) pose = { from: pose.to, to: step, at: ms };
  house.pose = [pose.from, pose.to, still.matches ? 1 : clamp((ms - pose.at) / 300)];
  // lamps
  const desk = t > 1075 && t <= 1330, on = { bed: t > 1275 && t < 1330 || t > ALARM + 25 && t < 440, study: desk, kitchen: t > ALARM + 10 && t < 465 || t > 1000 && t < 1190, living: t > 1050 && t < 1300 };
  const lamp = Object.fromEntries(Object.keys(on).map(n => [n, WARM.map(v => v * 7.5 * ease(n, +on[n], dt))]));
  const base = { alarm: [0, 0, 0], laptop: COOL.map(v => v * .5 * ease('desk', +desk, dt)), telescope: [0, 0, 0], wheel: [0, 0, 0], server: COOL.map(v => v * .16), printer: WARM.map(v => v * .35 * ease('print', +(t > 480 && t < 1330), dt)), bed: lamp.bed, 'tile.glow': [0, 0, 0] };
  put('study', 1, lamp.study); put('kitchen', 1, lamp.kitchen); put('living', 1, lamp.living); put('cellar', .5, COOL);
  // the thing the sentence names glows, and breathes slowly
  const breath = still.matches ? 1 : .9 + .1 * Math.sin(ms / 1100);
  for (const key in GLOW) {
    const [name, power] = GLOW[key], k = ease('hot.' + key, +(hot === key), dt) * power * breath * (key === 'alarm' && !over ? mix(.12, 1, clamp((t - ALARM + 30) / 30)) : 1);
    house.set(name, base[name].map((v, i) => v * (1 - level['hot.' + key]) + SIGNAL[i] * k));
  }
  house.draw();
}

/* ---------- words: the bold part is the orange part ---------- */
const THING = { asleep: 'homelab', fade: 'alarm', up: 'tracker', east: 'sun', climb: 'sun', noon: 'wheel', west: 'sun', back: 'tracker', evening: 'printer', bed: 'lamp' };
const story = {
  en: { asleep: 'Everyone is asleep, <b>except the server</b>', fade: 'First light comes from <b>the alarm clock</b>', up: 'Everyone is up, <b>the panels wait for the sun</b>', east: 'The day begins with <b>the sun in the east</b>', climb: 'The panels turn with <b>the sun</b>', noon: 'Nobody can decide what to eat, <b>so the wheel does</b>', west: 'The panels lean into <b>the last of the sun</b>', back: 'The sun is gone, <b>the panels drive back east</b>', evening: 'Lights are on, <b>the 3D printer keeps going</b>', bed: 'Last one to go out is <b>the bedroom lamp</b>',
    tracker: 'It follows the sun all day: <b>the solar tracker</b>', alarm: 'It wakes me with light: <b>the alarm clock</b>', ephemeris: 'It knows the next rocket launch: <b>Ephemeris</b>', homelab: 'It runs everything here: <b>the server</b>', agents: 'It talks to 17 AI agents: <b>the laptop</b>', wheel: 'It picks dinner: <b>Essens-Hub</b>' },
  de: { asleep: 'Alle schlafen, <b>nur der Server nicht</b>', fade: 'Das erste Licht kommt vom <b>Lichtwecker</b>', up: 'Alle sind wach, <b>die Paneele warten auf die Sonne</b>', east: 'Der Tag beginnt mit <b>der Sonne im Osten</b>', climb: 'Die Paneele drehen sich mit <b>der Sonne</b>', noon: 'Niemand weiß, was es zu essen gibt, <b>also entscheidet das Rad</b>', west: 'Die Paneele holen sich <b>die letzte Sonne</b>', back: 'Die Sonne ist weg, <b>die Paneele fahren zurück nach Osten</b>', evening: 'Das Licht ist an, <b>der <span class="nw">3D-Drucker</span> macht weiter</b>', bed: 'Zuletzt geht sie aus: <b>die Lampe im Schlafzimmer</b>',
    tracker: 'Sie folgt der Sonne: <b>die Solarnachführung</b>', alarm: 'Er weckt mich mit Licht: <b>der Lichtwecker</b>', ephemeris: 'Es kennt den nächsten Raketenstart: <b>Ephemeris</b>', homelab: 'Er hält hier alles am Laufen: <b>der Server</b>', agents: 'Er spricht mit 17 KI-Agenten: <b>der Laptop</b>', wheel: 'Es entscheidet, was es gibt: <b>Essens-Hub</b>' }
};
function chapter(t) {
  const f = (t - sun.rise) / (sun.set - sun.rise);
  if (t > ALARM - 30 && t <= ALARM + 4) return 'fade';
  if (t > 1330 || t <= ALARM - 30) return 'asleep';
  if (f < 0) return 'up';
  if (t > 690 && t < 765) return 'noon';
  if (f < .2) return 'east'; if (f < .6) return 'climb'; if (f < 1) return 'west';
  if (t < sun.set + 60) return 'back';
  return t > 1275 ? 'bed' : 'evening';
}
let said = '';
function speak(t) {
  const line = story[lang][over || chapter(t)], clock = `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  if (clock + line === said) return; said = clock + line;
  $('hourOut').textContent = clock; if ($('now').innerHTML !== `<span>${line}</span>`) $('now').innerHTML = `<span>${line}</span>`;
  hour.value = t; hour.setAttribute('aria-valuetext', `${clock}. ${$('now').textContent}`);
}

/* ---------- time ---------- */
const run = (from, span, ms, then, ease) => { tween = { from, span, start: performance.now(), ms, then, ease }; start(); };
const wrap = t => ((t % DAY) + DAY) % DAY;
function setMode(m) { // one button: it plays a day, or brings you back to now
  mode = m; const back = m !== 'live', de = lang === 'de', text = back ? (de ? 'Zurück zu jetzt' : 'Back to now') : (de ? 'Einen Tag abspielen' : 'Play one day');
  $('play').classList.toggle('back', back); $('play').setAttribute('aria-label', text); $('play').title = text;
}
let raf = 0, slow = 0, last = 0, drawn = '';
function frame(ms) {
  raf = 0;
  if (!visible || document.hidden) return;
  if (ms - last > 32) {
    const dt = Math.min(120, ms - last); last = ms;
    if (tween) {
      const k = clamp((ms - tween.start) / tween.ms);
      time = wrap(tween.from + tween.span * (tween.ease ? k * k * (3 - 2 * k) : k));
      if (k === 1) { const then = tween.then; tween = null; then?.(); }
    } else if (mode === 'live' && ms > slow) { sun = austria(); time = sun.minutes; slow = ms + 5000; }
    draw(ms, dt);
  }
  if (!still.matches) start();
}
function draw(ms = performance.now(), dt = 1e4) {
  if (!sky.cols) return;
  const hot = over || THING[chapter(time)], key = `${time.toFixed(1)} ${hot === 'sun'} ${sky.cols} ${gy}`;
  if (key !== drawn) { drawn = key; drawSky(time, hot); } // the sky only changes with the time
  lightHouse(time, hot, ms, dt); speak(time);
}
function start() { if (!raf) raf = requestAnimationFrame(frame); }
const refresh = () => still.matches ? draw() : start();
function toNow() { tween = null; sun = austria(); const span = wrap(sun.minutes - time); if (still.matches) { time = sun.minutes; setMode('live'); draw(); } else run(time, span, 1200 + span * 2, () => setMode('live'), true); }

hour.addEventListener('input', () => { tween = null; setMode('scrub'); time = +hour.value; refresh(); });
$('play').addEventListener('click', () => { if (mode !== 'live') { toNow(); return; } setMode('play'); if (still.matches) { setMode('scrub'); time = wrap(time + 60); draw(); } else run(time, DAY, 34000, () => setMode('live')); });

/* Pull the sun or the moon across the sky */
let pull = null;
const grab = $('grab');
grab.addEventListener('pointerdown', e => { grab.setPointerCapture(e.pointerId); pull = body(time).x * sky.cell - e.clientX; tween = null; setMode('scrub'); });
grab.addEventListener('pointermove', e => {
  if (pull === null) return;
  const [a, b] = track(), f = ((e.clientX + pull) / sky.cell - a) / (b - a), len = sun.set - sun.rise + 48, { up } = body(time);
  time = up ? wrap(sun.rise - 24 + clamp(f, -.01, 1.01) * len) : wrap(sun.set + 24 + clamp(f, -.01, 1.01) * (DAY - len));
  if ((f < 0 || f > 1) && body(time).up !== up) pull = body(time).x * sky.cell - e.clientX;
  refresh();
});
for (const type of ['pointerup', 'pointercancel']) grab.addEventListener(type, () => { pull = null; });

/* Point at something and the sentence tells you what it is */
stage.querySelectorAll('a[data-spot]').forEach(el => {
  const enter = () => { over = el.dataset.spot; refresh(); }, leave = () => { over = null; refresh(); };
  el.addEventListener('pointerenter', e => { if (e.pointerType !== 'touch') enter(); }); el.addEventListener('focus', enter);
  el.addEventListener('pointerleave', leave); el.addEventListener('blur', leave);
});

new IntersectionObserver(e => { visible = e[0].isIntersecting; if (visible) start(); }).observe(stage);
document.addEventListener('visibilitychange', start);
new ResizeObserver(() => { if (hero.clientWidth && ($('sky').clientWidth !== W || $('sky').clientHeight !== H)) { layout(); drawn = ''; draw(performance.now(), 16); } }).observe($('sky'));
document.fonts?.ready.then(() => { layout(); drawn = ''; draw(performance.now(), 16); });
onLang.push(() => { said = ''; setMode(mode); layout(); drawn = ''; speak(time); refresh(); });
layout(); setMode('live');
/* First the light that is needed now, then the rest of the day */
const urgent = () => { const f = clamp((sun.minutes - sun.rise) / (sun.set - sun.rise)) * 8, i = Math.min(7, Math.floor(f)); return ['amb', 'moon', 'cellar', 'server', 'sun' + i, 'sun' + (i + 1), 'bed', 'study', 'kitchen', 'living']; };
house?.load(urgent()).then(() => house.load());
/* Opening: the last five hours, once */
if (still.matches) draw();
else { const to = sun.minutes; time = wrap(to - 300); draw(); run(time, 300, 7000, null, true); }
