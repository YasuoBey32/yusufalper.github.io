/* SOSYA web: internet yokken de açılsın */
var C='sosya-web-v1', F=['./','index.html','style.css?v=1','native-web.js?v=1','app.js?v=1','icon.png','icon-180.png','icon-192.png','icon-512.png','manifest.webmanifest'];
self.addEventListener('install',function(e){ e.waitUntil(caches.open(C).then(function(c){ return c.addAll(F); })); self.skipWaiting(); });
self.addEventListener('activate',function(e){ e.waitUntil(caches.keys().then(function(k){ return Promise.all(k.filter(function(x){ return x!==C; }).map(function(x){ return caches.delete(x); })); }).then(function(){ return self.clients.claim(); })); });
self.addEventListener('fetch',function(e){
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin) return;
  e.respondWith(fetch(e.request).then(function(r){ var cp=r.clone(); caches.open(C).then(function(c){ c.put(e.request,cp); }); return r; }).catch(function(){ return caches.match(e.request,{ignoreSearch:false}).then(function(m){ return m||caches.match('index.html'); }); }));
});
