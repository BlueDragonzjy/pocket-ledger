// 口袋記帳：離線快取。App 檔案第一次載入後會存在手機上，之後沒網路也能開啟。
// 改了 index.html 之後，把下面的版本號加 1，手機才會換成新版。
var CACHE = 'pocket-ledger-v12';
var ASSETS = ['./', 'index.html', 'config.js', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'];

self.addEventListener('install', function (e) {
  e.waitUntil(
    caches.open(CACHE).then(function (c) { return c.addAll(ASSETS); }).then(function () { return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function (e) {
  e.waitUntil(
    caches.keys()
      .then(function (keys) {
        return Promise.all(keys.filter(function (k) { return k !== CACHE; }).map(function (k) { return caches.delete(k); }));
      })
      .then(function () { return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // 字型與同步服務一律走網路

  // 有網路時優先拿最新檔案（最多等 4 秒），沒網路或太慢就用手機裡存的版本。
  e.respondWith(
    new Promise(function (resolve) {
      var done = false;
      function fallback() {
        caches.match(req, { ignoreSearch: true }).then(function (hit) {
          return hit || caches.match('index.html');
        }).then(function (r) { if (!done) { done = true; resolve(r || Response.error()); } });
      }
      var timer = setTimeout(fallback, 4000);
      fetch(req, { cache: 'no-cache' }).then(function (res) {
        clearTimeout(timer);
        if (res && res.ok) {
          var copy = res.clone();
          caches.open(CACHE).then(function (c) { c.put(req, copy); });
          if (!done) { done = true; resolve(res); }
        } else { fallback(); }
      }).catch(function () { clearTimeout(timer); fallback(); });
    })
  );
});
