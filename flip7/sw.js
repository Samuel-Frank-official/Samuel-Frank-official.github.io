// Erst das Netz, sonst der letzte Stand. So läuft die App auch ohne Empfang weiter und bleibt trotzdem aktuell.
const CACHE = 'flipbuch-1';
const FILES = ['./', 'index.html', 'css/app.css', 'manifest.webmanifest', 'fonts/boldonse.woff', 'fonts/outfit-400.woff', 'fonts/outfit-700.woff', 'img/icon-192.png',
  ...['app', 'ui', 'rules', 'stats', 'qr', 'config', 'store-firebase', 'store-demo'].map(f => `js/${f}.js`)];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('flipbuch-') && x !== CACHE).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url), sdk = u.host === 'www.gstatic.com' && u.pathname.startsWith('/firebasejs/');
  if (e.request.method !== 'GET' || (u.origin !== location.origin && !sdk)) return;
  const net = () => fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(e.request, c)); } return r; });
  // Das SDK hat eine feste Versionsnummer und ändert sich nie: zuerst aus dem Speicher.
  e.respondWith(sdk ? caches.match(e.request).then(r => r || net()) : Promise.race([net(), new Promise((_, no) => setTimeout(no, 3500))]).catch(() => caches.match(e.request, { ignoreSearch: true }).then(r => r || net())));
});
