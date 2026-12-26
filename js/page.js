const $ = id => document.getElementById(id);
const still = matchMedia('(prefers-reduced-motion: reduce)');
let lang = 'en';
const onLang = [];

/* One pressed button per group */
const buttons = group => [...group.querySelectorAll('button')];
const mark = (group, i) => buttons(group).forEach((c, n) => c.setAttribute('aria-pressed', n === i));
const marked = group => buttons(group).findIndex(b => b.getAttribute('aria-pressed') === 'true');
const choose = (group, fn) => buttons(group).forEach((b, i) => b.addEventListener('click', () => { mark(group, i); fn(i); }));
document.querySelectorAll('[data-for]').forEach(b => b.addEventListener('click', () => $(b.dataset.for).click()));

/* The menu shows where you are */
const here = [...document.querySelectorAll('.bar a[href^="#"]:not(.brand), .dock a')];
const spy = new IntersectionObserver(list => list.forEach(e => {
  const id = e.target.id === 'move' ? 'homelab' : e.target.id;
  if (e.isIntersecting) here.forEach(a => a.getAttribute('href') === '#' + id ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current'));
}), { rootMargin: '-45% 0px -50% 0px' });
document.querySelectorAll('section, .hero').forEach(s => spy.observe(s));

/* ---------- Solar tracker: the fault that was not in the code ---------- */
const plugNotes = {
  en: ['With the laptop connected <b>everything runs</b>', 'Without the laptop the board gives up <b>and the motor stops</b>', 'The old supply was too weak. With a stronger one <b>it runs alone</b>'],
  de: ['Mit dem Laptop dran <b>läuft alles</b>', 'Ohne Laptop gibt das Board auf, <b>und der Motor bleibt stehen</b>', 'Das alte Netzteil war zu schwach. Mit einem stärkeren <b>läuft es allein</b>']
};
const SPARK = [1, .29, .04], WHITE = [1, .98, .95], times = (rgb, k) => rgb.map(v => v * k);
const plug = { usb: 1, led: 1, raf: 0 };
let board = null;
function drawBoard() {
  if (!board) return;
  const { usb, led } = plug;
  board.set('board-usb', times(WHITE, usb)); board.set('board-solo', times(WHITE, 1 - usb));
  board.set('board-usb-led', times(SPARK, usb * led * 1.5)); board.set('board-solo-led', times(SPARK, (1 - usb) * led * 1.5));
  board.draw();
}
function setPlug(state, move = true) {
  const from = { ...plug }, t0 = performance.now(), usb = state ? 0 : 1, lit = state === 1 ? 0 : 1, begin = parseFloat(($('volts').textContent || '4.9').replace(',', '.')) || 4.5, goal = [4.9, 4.5][state];
  $('plugNote').innerHTML = plugNotes[lang][state];
  cancelAnimationFrame(plug.raf);
  const step = now => {
    const ms = still.matches || !move ? 1e5 : now - t0, k = 1 - Math.pow(1 - Math.min(1, ms / 300), 3);
    plug.usb = from.usb + (usb - from.usb) * k;
    // without the laptop the light flickers twice, then it is gone
    plug.led = lit ? from.led + (1 - from.led) * k : ms > 900 ? 0 : from.led * (Math.sin(ms / 38) > -.2 ? 1 - ms / 1100 : .08);
    const v = goal ? (begin + (goal - begin) * k).toFixed(1) + ' V' : 'OK';
    $('volts').textContent = lang === 'de' ? v.replace('.', ',') : v;
    drawBoard();
    if (ms < 1000) plug.raf = requestAnimationFrame(step);
  };
  step(t0);
}
choose($('plugStates'), i => setPlug(i));
onLang.push(() => setPlug(marked($('plugStates')), false));
whenNear($('board'), () => { board = lightBox($('board'), BOARD, { focus: [.3, .5], onReady: drawBoard }); board?.load(); });
new ResizeObserver(drawBoard).observe($('board'));

/* ---------- Sunrise alarm: the colours the lamp really mixes, from dark red to 100, 72 and 32 percent ---------- */
const sunrise = [[0, [1, .02, 0], 0], [.12, [1, .03, 0], .35], [.4, [1, .13, .01], 1.5], [.68, [1, .36, .07], 2.7], [1, [1, .72, .32], 4.4]];
let lampBox = null;
function setRise() {
  const m = +$('rise').value, f = m / 30, n = Math.max(1, sunrise.findIndex(s => s[0] >= f)), [p, a, la] = sunrise[n - 1], [q, b, lb] = sunrise[n], k = (f - p) / (q - p), power = la + (lb - la) * k;
  $('riseOut').textContent = `${Math.floor(m)} min`; $('rise').setAttribute('aria-valuetext', `${m} min`);
  if (!lampBox) return;
  const room = .42 - .23 * f; // the studio light steps back as the lamp takes over
  lampBox.set('lamp-key', times(WHITE, room)); lampBox.set('lamp-rim', times(WHITE, room * 1.7)); lampBox.set('lamp-light', a.map((v, i) => (v + (b[i] - v) * k) * power));
  lampBox.draw();
}
$('rise').addEventListener('input', setRise); setRise();
whenNear($('lamp'), () => { lampBox = lightBox($('lamp'), LAMP, { focus: [.5, .4], film: .8, onReady: setRise }); setRise(); lampBox?.load(); });
new ResizeObserver(() => lampBox?.draw()).observe($('lamp'));

/* ---------- Ephemeris ---------- */
choose($('views'), i => [...$('shots').children].forEach((img, n) => { img.hidden = n !== i; }));

/* ---------- Health data: what the assistant can answer at each level ---------- */
const STEPS_BY_HOUR = [0, 310, 1204, 420, 180, 260, 1430, 300, 240, 520, 900, 2356, 210, 330, 610, 142];
const replies = {
  en: [["I can't tell. I have no access to your activity data."], ['You were on your feet a fair bit.', [['9,412', 'steps'], ['6.8 km', 'walked']]], ['Most of your steps came from a walk around 5 pm.', [['9,412', 'steps'], ['17:00', 'busiest hour']], true]],
  de: [['Das weiß ich nicht. Ich habe keinen Zugriff auf deine Aktivitätsdaten.'], ['Du warst ordentlich auf den Beinen.', [['9.412', 'Schritte'], ['6,8 km', 'gegangen']]], ['Die meisten Schritte kamen von einem Spaziergang gegen 17 Uhr.', [['9.412', 'Schritte'], ['17:00', 'aktivste Stunde']], true]]
};
function setLevel() {
  const [text, values = [], hours] = replies[lang][marked($('levels'))];
  $('reply').textContent = text;
  $('data').innerHTML = values.map(([v, l]) => `<div><span class="value">${v}</span><span class="label">${l}</span></div>`).join('') + (hours ? `<div class="bars" role="img" aria-label="${lang === 'de' ? 'Schritte pro Stunde, am meisten um 17 Uhr' : 'Steps per hour, most of them at 5 pm'}">${STEPS_BY_HOUR.map(v => `<i${v === 2356 ? ' class="top"' : ''} style="height:${Math.max(1.5, v / 23.56)}%"></i>`).join('')}</div><p class="label hours"><span>06:00</span><span>21:00</span></p>` : '');
}
choose($('levels'), setLevel);
onLang.push(setLevel);

/* ---------- Homelab: follow a signal ---------- */
const routes = [
  { way: ['phone', 'tailscale', 'ha', 'panels'],
    en: ['On the train I want to know <b>if the panels are turning</b>', 'Tailscale links my phone to home, <b>and the router has no open port</b>', 'Home Assistant collects <b>everything the house reports</b>', 'The tracker sends its position over MQTT: <b>all is well</b>'],
    de: ['Im Zug will ich wissen, <b>ob sich die Paneele drehen</b>', 'Tailscale verbindet mein Handy mit zu Hause, <b>und am Router ist kein Port offen</b>', 'Home Assistant sammelt <b>alles, was das Haus meldet</b>', 'Die Anlage schickt ihre Position über MQTT: <b>alles in Ordnung</b>'] },
  { way: ['laptop', 'pihole', 'net'],
    en: ['Before a page can load, <b>the laptop asks for an address</b>', 'Pi-hole hears every one of these questions. <b>Known ad servers get no answer</b>', 'Only the rest goes out. The page loads, <b>the ads do not</b>'],
    de: ['Bevor eine Seite lädt, <b>fragt der Laptop nach einer Adresse</b>', 'Pi-hole hört jede dieser Fragen. <b>Bekannte Werbeserver bekommen keine Antwort</b>', 'Nur der Rest geht hinaus. Die Seite lädt, <b>die Werbung nicht</b>'] },
  { way: ['n8n', 'proxy', 'laptop'],
    en: ['n8n looks for missing or expiring certificates <b>every 15 minutes</b>', 'The new one goes straight to the web proxy. <b>I do nothing</b>', 'The browser shows a proper lock <b>instead of a warning</b>'],
    de: ['n8n sucht fehlende oder ablaufende Zertifikate, <b>alle 15 Minuten</b>', 'Das neue geht direkt an den Web-Proxy. <b>Ich mache nichts</b>', 'Der Browser zeigt ein richtiges Schloss <b>statt einer Warnung</b>'] },
  { way: ['arcane', 'agent', 'me', 'arcane'],
    en: ['Arcane manages my Docker stacks <b>and finds the update</b>', 'An AI agent reads the alert <b>and writes me one line</b>', 'Now <b>I decide</b>', 'The new version starts <b>only after my yes</b>'],
    de: ['Arcane verwaltet meine Docker-Stacks <b>und findet das Update</b>', 'Ein KI-Agent liest die Meldung <b>und schreibt mir eine Zeile</b>', 'Jetzt <b>entscheide ich</b>', 'Die neue Version startet <b>erst nach meinem Ja</b>'] },
  { way: ['clock'],
    en: ['The alarm clock knows the time by itself. <b>Sorry, no excuse</b>'],
    de: ['Der Lichtwecker kennt die Uhrzeit selbst. <b>Leider keine Ausrede</b>'] }
];
const about = {
  en: { phone: 'My phone reaches the house from anywhere, through Tailscale.', tailscale: 'Tailscale is a private network between my own devices.', ha: 'Home Assistant is the centre of the smart home, with dashboards for solar and everything else.', panels: 'The solar tracker reports its position and any fault.', laptop: 'Any laptop in the house. It should not have to know how all this works.', pihole: 'Pi-hole answers name lookups for the whole house and drops known ad servers.', proxy: 'The web proxy gives every service at home its own name and an encrypted connection.', n8n: 'n8n runs small automations, like the certificate check.', net: 'The internet. The alarm clock, for one, works fine without it.', cloud: 'Nextcloud keeps the files of the whole family on our own disks.', eph: 'Ephemeris, my space dashboard, is one of the Docker stacks I built myself.', clock: 'The alarm clock runs ESPHome and gets its updates over Wi-Fi.', me: 'Me. I still have the last word.', agent: 'The SysAdmin agent checks the server every morning. More about it below.', arcane: 'Arcane manages the Docker stacks and scans every image.', kuma: 'Uptime Kuma checks all services and shows when one stops answering.' },
  de: { phone: 'Mein Handy erreicht das Haus über Tailscale von überall.', tailscale: 'Tailscale ist ein privates Netz zwischen meinen eigenen Geräten.', ha: 'Home Assistant ist die Zentrale im Smart Home, mit Dashboards für Solar und alles andere.', panels: 'Die Solarnachführung meldet ihre Position und jede Störung.', laptop: 'Irgendein Laptop im Haus. Er muss nicht wissen, wie das alles funktioniert.', pihole: 'Pi-hole beantwortet die Namensanfragen im ganzen Haus und blockt bekannte Werbeserver.', proxy: 'Der Web-Proxy gibt jedem Dienst zu Hause einen eigenen Namen und eine verschlüsselte Verbindung.', n8n: 'n8n erledigt kleine Automatisierungen, zum Beispiel die Zertifikate.', net: 'Das Internet. Der Lichtwecker kommt zum Beispiel gut ohne aus.', cloud: 'Nextcloud speichert die Dateien der ganzen Familie auf eigenen Platten.', eph: 'Ephemeris, mein Weltraum-Dashboard, ist einer der Docker-Stacks, die ich selbst gebaut habe.', clock: 'Der Lichtwecker läuft mit ESPHome und bekommt Updates über WLAN.', me: 'Ich. Das letzte Wort habe immer noch ich.', agent: 'Der SysAdmin-Agent prüft jeden Morgen den Server. Mehr dazu weiter unten.', arcane: 'Arcane verwaltet die Docker-Stacks und prüft jedes Image.', kuma: 'Uptime Kuma überwacht alle Dienste und zeigt, wenn einer nicht mehr antwortet.' }
};
const map = $('map'), node = id => map.querySelector(`[data-node=${id}]`);
let route = 0, signalRun = 0, shown = null;
function wirePath(way) {
  const box = map.getBoundingClientRect(), at = id => { const r = node(id).firstChild.getBoundingClientRect(); return [r.left - box.left + r.width / 2, r.top - box.top + r.height / 2]; };
  let d = '';
  way.forEach((id, i) => {
    const [x, y] = at(id);
    if (!i) { d = `M${x} ${y}`; return; }
    const [a, b] = at(way[i - 1]), wide = Math.abs(x - a) > box.width * .34, lift = wide ? 46 : 0; // jump over what lies between
    d += `Q${(a + x) / 2} ${(b + y) / 2 - lift} ${x} ${y}`;
  });
  return d;
}
function tell(fn) { shown = fn; $('step').innerHTML = `<span>${fn()}</span>`; }
const place = (l, len) => {
  const wire = $('wire'), on = $('wireOn'), pulse = $('pulse');
  on.style.strokeDasharray = `${len ? l / len : 0} 2`; // the part already travelled
  if (len) { const p = wire.getPointAtLength(l); pulse.setAttribute('cx', p.x); pulse.setAttribute('cy', p.y); }
};
function lay(i) { // the route, before anything moves
  route = i; signalRun++; const { way } = routes[i], d = wirePath(way);
  map.querySelectorAll('button').forEach(b => { b.classList.toggle('way', way.includes(b.dataset.node)); b.classList.remove('hot', 'been'); });
  $('wire').setAttribute('d', d); $('wireOn').setAttribute('d', d);
  const { left, top } = map.getBoundingClientRect(), r = node(way[0]).firstChild.getBoundingClientRect();
  $('pulse').setAttribute('cx', r.left - left + r.width / 2); $('pulse').setAttribute('cy', r.top - top + r.height / 2);
  const len = way.length > 1 ? $('wire').getTotalLength() : 0;
  place(0, len); node(way[0]).classList.add('hot'); tell(() => routes[i][lang][0]);
  return len;
}
function follow(i) {
  const len = lay(i), run = signalRun, { way } = routes[i], on = $('wireOn'), d = $('wire').getAttribute('d');
  const stops = way.map((_, n) => { if (!n) return 0; on.setAttribute('d', wirePath(way.slice(0, n + 1))); return on.getTotalLength(); });
  on.setAttribute('d', d);
  if (still.matches) { place(len, len); way.forEach(id => node(id).classList.add('been')); tell(() => routes[i][lang].join('. ')); return; }
  let n = 0, wait = performance.now() + 1500, t0 = 0;
  const step = now => {
    if (run !== signalRun || n >= way.length - 1) return;
    if (now > wait) {
      t0 ||= now; const k = Math.min(1, (now - t0) / 1000), e = k * k * (3 - 2 * k);
      place(stops[n] + (stops[n + 1] - stops[n]) * e, len);
      if (k === 1) { node(way[n]).classList.replace('hot', 'been'); n++; node(way[n]).classList.add('hot'); const m = n; tell(() => routes[i][lang][m]); t0 = 0; wait = now + 2900; }
    }
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
choose($('scenarios'), follow);
$('follow').addEventListener('click', () => follow(route));
map.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; signalRun++; map.querySelectorAll('.hot').forEach(x => x.classList.remove('hot')); b.classList.add('hot'); const id = b.dataset.node; tell(() => about[lang][id]); });
new ResizeObserver(() => lay(route)).observe(map);
onLang.push(() => { if (shown) tell(shown); });

/* ---------- 74,318 files, one dot each ---------- */
const N = 74318, files = $('files'), fx = files.getContext('2d');
const ax = new Float32Array(N), ay = new Float32Array(N), bx = new Float32Array(N), by = new Float32Array(N), delay = new Float32Array(N), arc = new Float32Array(N), ink = new Uint32Array(N);
let img = null, buf = null, dotSize = 1, moveRun = 0, moved = 0;
const number = n => n.toLocaleString(lang === 'de' ? 'de-AT' : 'en-US').replace(/\u00a0/g, '.');
const count = n => { moved = n; $('filesNote').textContent = number(n); };
function layoutFiles() {
  if (!files.clientWidth || !files.clientHeight) { buf = null; return; }
  const dpr = Math.min(devicePixelRatio || 1, 2), w = files.width = Math.round(files.clientWidth * dpr), h = files.height = Math.round(files.clientHeight * dpr);
  img = fx.createImageData(w, h); buf = new Uint32Array(img.data.buffer);
  const pad = 1 * dpr, dw = (w - pad * 2) * .43, dh = h - pad * 2, cell = Math.sqrt(dw * dh / N), cols = Math.floor(dw / cell);
  dotSize = cell > 2.6 ? 2 : 1;
  let seed = 11; const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < N; i++) {
    const c = i % cols, r = Math.floor(i / cols), x = c * cell, y = r * cell;
    ax[i] = pad + x + (rnd() - .5) * cell * .5; ay[i] = pad + y + (rnd() - .5) * cell * .5;
    bx[i] = w - pad - dw + x + (rnd() - .5) * cell * .3; by[i] = pad + y + (rnd() - .5) * cell * .3;
    delay[i] = (1 - c / cols) * .5 + rnd() * .16; arc[i] = (rnd() - .5) * h * .13;
    const v = 105 + Math.round(rnd() * 136); ink[i] = 0xff000000 | (v - 2 << 16) | (v << 8) | v;
  }
}
function paintFiles(p) { // p runs from 0 to 1
  if (!buf) return 0;
  buf.fill(0);
  const w = files.width, h = files.height, slot = 12 * (w / files.clientWidth) | 0, side = w * .43; let done = 0;
  // the free places on both disks stay visible
  for (let y = slot >> 1; y < h - 1; y += slot) for (let x = slot >> 1; x < w - 1; x += slot) if (x < side || x > w - side) { const o = y * w + x; buf[o] = buf[o + 1] = buf[o + w] = buf[o + w + 1] = 0x55f2f4f4; }
  for (let i = 0; i < N; i++) {
    let k = (p * 1.0001 - delay[i]) / .34; k = k < 0 ? 0 : k > 1 ? 1 : k; if (k === 1) done++;
    const e = k * k * (3 - 2 * k), x = ax[i] + (bx[i] - ax[i]) * e | 0, y = ay[i] + (by[i] - ay[i]) * e + arc[i] * 4 * e * (1 - e) | 0;
    if (x < 0 || y < 0 || x >= w - 1 || y >= h - 1) continue;
    const o = y * w + x, col = k > 0 && k < 1 ? 0xff308aff : ink[i];
    buf[o] = col; if (dotSize > 1) { buf[o + 1] = col; buf[o + w] = col; buf[o + w + 1] = col; }
  }
  fx.putImageData(img, 0, 0); return done;
}
function moveFiles() {
  const run = ++moveRun, t0 = performance.now();
  filesAt = 1;
  if (still.matches) { count(paintFiles(1)); return; }
  const step = now => { if (run !== moveRun) return; const p = Math.min(1, (now - t0) / 9000); count(paintFiles(p)); if (p < 1) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}
layoutFiles(); paintFiles(0); count(N); let filesAt = 0; // they wait on the old disk until someone moves them
let filesWidth = files.clientWidth;
$('again').addEventListener('click', moveFiles);
new ResizeObserver(() => { if (files.clientWidth !== filesWidth) { filesWidth = files.clientWidth; moveRun++; layoutFiles(); paintFiles(filesAt); count(N); } }).observe(files);
onLang.push(() => count(moved));

/* ---------- Agents: a ball that hands out the work ---------- */
const roster = $('roster'), ball = $('ball'), team = [...roster.querySelectorAll('button')];
let agent = -1, ballRun = 0, ballAt = null;
const spotOf = b => [b.offsetLeft + b.offsetWidth / 2 - ball.offsetWidth / 2, b.offsetTop - ball.offsetHeight * .5];
function handTo(i) {
  if (i === agent) return;
  agent = i; const b = team[i], run = ++ballRun, [x1, y1] = spotOf(b), [x0, y0] = ballAt || [x1, y1], t0 = performance.now();
  const ms = still.matches || !ballAt ? 0 : 420, lift = 30 + Math.abs(x1 - x0) * .06;
  const land = () => { team.forEach(t => t.classList.toggle('on', t === b)); const job = lang === 'de' ? b.dataset.jobDe : b.dataset.job; $('job').innerHTML = `<span><b>${b.textContent}</b> ${(job[0].toLowerCase() + job.slice(1)).replace(/\.$/, '')}</span>`; };
  const step = now => {
    if (run !== ballRun) return;
    const k = ms ? Math.min(1, (now - t0) / ms) : 1;
    ballAt = [x0 + (x1 - x0) * k, y0 + (y1 - y0) * k - lift * 4 * k * (1 - k)];
    const squash = k > .92 && k < 1 ? .7 : 1;
    ball.style.transform = `translate(${ballAt[0]}px,${ballAt[1]}px) scale(${2 - squash},${squash})`;
    if (k < 1) requestAnimationFrame(step); else land();
  };
  step(t0);
}
team.forEach((b, i) => { for (const type of ['pointerenter', 'focus', 'click']) b.addEventListener(type, () => handTo(i)); });
const again = () => { const i = Math.max(0, agent); agent = -1; ballAt = null; handTo(i); };
new ResizeObserver(again).observe(roster);
onLang.push(again);

/* ---------- Language: German lives in data-de next to the English text ---------- */
const texts = [...document.querySelectorAll('[data-de]')].map(el => ({ el, en: el.innerHTML, de: el.dataset.de }));
const labels = [...document.querySelectorAll('[data-de-alt]')].map(el => [el, 'alt', el.alt, el.dataset.deAlt]).concat([...document.querySelectorAll('[data-de-label]')].map(el => [el, 'aria-label', el.getAttribute('aria-label'), el.dataset.deLabel]));
function setLang(next) {
  lang = next;
  document.documentElement.lang = lang;
  texts.forEach(x => { x.el.innerHTML = x[lang]; });
  labels.forEach(([el, name, en, de]) => el.setAttribute(name, lang === 'de' ? de : en));
  $('hour').setAttribute('aria-label', lang === 'de' ? 'Tageszeit' : 'Time of day');
  $('rise').setAttribute('aria-label', lang === 'de' ? 'Minuten seit Beginn des Sonnenaufgangs' : 'Minutes into the sunrise');
  $('lang').textContent = lang === 'en' ? 'Deutsch' : 'English';
  $('lang').lang = lang === 'en' ? 'de' : 'en';
  onLang.forEach(fn => fn());
}
function readStoredLang() {
  try {
    return localStorage.getItem('lang');
  } catch {
    return null;
  }
}
function writeStoredLang(value) {
  try {
    localStorage.setItem('lang', value);
  } catch {
    return;
  }
}
$('lang').addEventListener('click', () => {
  setLang(lang === 'en' ? 'de' : 'en');
  writeStoredLang(lang);
});
setLang(readStoredLang() === 'de' ? 'de' : 'en');
