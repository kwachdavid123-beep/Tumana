// Tumana Service Worker v106
// Goal: the app opens even with no internet, but whenever there IS a connection you always get the NEWEST version.
var CACHE = 'tumana-v106';
var SHELL = '/Tumana/tumana.html';
var PRECACHE = [
  SHELL,
  'https://www.gstatic.com/firebasejs/9.22.0/firebase-app-compat.js',
  'https://www.gstatic.com/firebasejs/9.22.0/firebase-firestore-compat.js'
];

self.addEventListener('install', function(event) {
  self.skipWaiting();
  event.waitUntil(caches.open(CACHE).then(function(cache) {
    return Promise.all(PRECACHE.map(function(url) {
      // cache:'reload' ignores the phone's own HTTP cache, so an old copy is never saved as "latest"
      return cache.add(new Request(url, { cache: 'reload' })).catch(function() {});
    }));
  }));
});

self.addEventListener('activate', function(event) {
  event.waitUntil(caches.keys().then(function(keys) {
    return Promise.all(keys.filter(function(k) { return k !== CACHE; }).map(function(k) { return caches.delete(k); }));
  }).then(function() { return self.clients.claim(); }));
});

// The app itself: newest copy from the network first; the saved copy if the network is slow (3.5s) or gone.
function shellFirst(url) {
  return new Promise(function(resolve) {
    var settled = false;
    function useSaved(fallback) {
      caches.match(SHELL).then(function(c) {
        if (settled) return;
        if (c) { settled = true; resolve(c); }
        else if (fallback) { settled = true; resolve(fallback); }
      });
    }
    var t = setTimeout(function() { useSaved(null); }, 3500);
    fetch(url, { cache: 'no-cache' }).then(function(resp) {
      clearTimeout(t);
      if (resp && resp.ok) {
        var copy = resp.clone();
        caches.open(CACHE).then(function(c) { c.put(SHELL, copy); }); // next open is the newest, even if this one was served from the saved copy
        if (!settled) { settled = true; resolve(resp); }
      } else { useSaved(resp); }
    }).catch(function() {
      clearTimeout(t);
      caches.match(SHELL).then(function(c) { if (!settled) { settled = true; resolve(c || Response.error()); } });
    });
  });
}

self.addEventListener('fetch', function(event) {
  var req = event.request, url = req.url;
  if (req.method !== 'GET') return;
  // Live data and map pictures are not touched here: Firestore keeps its own copy, the phone caches map pictures itself
  if (url.indexOf('firestore.googleapis.com') >= 0 || url.indexOf('firebaseio.com') >= 0 ||
      url.indexOf('identitytoolkit.googleapis.com') >= 0 || url.indexOf('router.project-osrm.org') >= 0 ||
      url.indexOf('tile.openstreetmap') >= 0 || url.indexOf('basemaps.cartocdn.com') >= 0) return;
  if (url.indexOf('/Tumana/tumana.html') >= 0 || (req.mode === 'navigate' && url.indexOf('/Tumana/') >= 0)) {
    event.respondWith(shellFirst(url));
    return;
  }
  if (url.indexOf('gstatic.com/firebasejs') >= 0) { // versioned files: saved copy first
    event.respondWith(caches.match(req).then(function(hit) { return hit || fetch(req); }));
    return;
  }
  event.respondWith(fetch(req).catch(function() {
    return caches.match(req).then(function(c) { return c || Response.error(); });
  }));
});
