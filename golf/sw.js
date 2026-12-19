/* Highercombe Golf: keeps the app and the map pictures you've seen on the phone, so it works with no signal.
   App files: network first (so updates arrive), saved copy when offline. Map tiles: saved copy first. */
var APP = 'hc-golf-app-v1', TILES = 'hc-golf-tiles-v1';
var SHELL = ['./', 'course.json', 'manifest.webmanifest', 'icon-192.png', 'vendor/leaflet.js', 'vendor/leaflet.css',
  '../shared/ace.css?v=20261213a', '../shared/fonts/manrope.woff2', '../shared/fonts/rajdhani-700.woff2'];
self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(APP).then(function (c) { return c.addAll(SHELL); }).then(function () { return self.skipWaiting(); }));
});
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf('hc-golf-') === 0 && k !== APP && k !== TILES; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var req = e.request, url = new URL(req.url);
  if (req.method !== 'GET') return;
  if (/arcgisonline\.com$|tile\.openstreetmap\.org$/.test(url.hostname)) {
    e.respondWith(caches.open(TILES).then(function (c) {
      return c.match(req.url).then(function (hit) {
        return hit || fetch(req).then(function (res) { if (res.ok || res.type === 'opaque') c.put(req.url, res.clone()); return res; });
      });
    }));
    return;
  }
  if (url.origin !== location.origin) return;
  e.respondWith(fetch(req).then(function (res) {
    if (res.ok) { var copy = res.clone(); caches.open(APP).then(function (c) { c.put(req, copy); }); }
    return res;
  }).catch(function () { return caches.match(req, { ignoreSearch: url.pathname.slice(-1) === '/' }); }));
});
