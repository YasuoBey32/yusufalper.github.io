// AlperKalkan service worker: uygulama kabuğu önbellekten (çevrimdışı çalışır), imza veritabanı ağ öncelikli.
const CACHE = 'alperkalkan-v1.0.1-g1';
const CORE = ['./', 'index.html', 'css/app.css?v=2', 'js/app.js?v=2', 'js/appclass.js', 'js/ui.js', 'js/scanui.js', 'js/tools.js', 'js/engines.js', 'js/urlcheck.js', 'js/db.js', 'js/hash.js', 'js/axml.js', 'js/dex.js', 'js/ole.js', 'js/rules.js', 'js/report.js', 'js/vt.js', 'js/native.js', 'js/config.js', 'js/encyclopedia.js',
  'vendor/fflate.min.js', 'vendor/jsQR.js', 'rules/perm-rules.json', 'manifest.webmanifest', 'icons/icon-180.png', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/emblem.png', 'icons/favicon-64.png',
  'fonts/unbounded-latin-300-800.woff2', 'fonts/unbounded-latin-ext-300-800.woff2', 'fonts/manrope-latin-300-800.woff2', 'fonts/manrope-latin-ext-300-800.woff2', 'fonts/jetbrains-mono-latin-400.woff2'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(CORE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k.indexOf('alperkalkan-') === 0 && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (/\/db\/[^/]+$/.test(u.pathname)) { // veritabanı: önce ağ, çevrimdışıysa önbellek
    e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
    return;
  }
  e.respondWith(caches.match(e.request, { ignoreSearch: false }).then((hit) => hit || caches.match(e.request, { ignoreSearch: true }).then((h2) => h2 || fetch(e.request).then((r) => {
    if (r.ok) { const cp = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, cp)); }
    return r;
  }))));
});
