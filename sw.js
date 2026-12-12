/* XieCast service worker — Stage 0: the installable shell only.
 *
 * What this does:
 *   - Precaches the app shell (page, styles, script, manifest, icons and
 *     the current data files) so an installed XieCast opens offline.
 *   - Data files (data/*.json): network-first, cache as fallback — an
 *     installed app shows the newest numbers we have ever fetched, and
 *     never invents fresher ones.
 *   - Shell assets: cache-first, refreshed from the network in the
 *     background of the next successful fetch.
 *   - Navigations that fail entirely fall back to the cached page.
 *
 * What this deliberately does NOT do (Stage 0, per the alerts design):
 *   - No push subscription is created, collected or stored anywhere.
 *     The `push` listener below is the design's stub only: if the
 *     browser ever wakes this worker with a push (it cannot today —
 *     nothing can subscribe), it shows one generic notification rather
 *     than staying silent, which is the behaviour the platform requires.
 *
 * All paths are relative to this file so the shell works unchanged on
 * any origin or path the site is served from.
 */

var CACHE_NAME = "xiecast-shell-v2";

var SHELL_FILES = [
  "./",
  "index.html",
  "style.css",
  "app.js",
  "manifest.webmanifest",
  "icon-192.png",
  "icon-512.png",
  "icon-maskable-512.png",
  "apple-touch-icon.png"
];

var DATA_FILES = [
  "data/forecast.json",
  "data/trackers.json"
];

self.addEventListener("install", function (event) {
  event.waitUntil(
    caches.open(CACHE_NAME).then(function (cache) {
      return cache.addAll(SHELL_FILES.concat(DATA_FILES));
    }).then(function () {
      return self.skipWaiting();
    })
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches.keys().then(function (names) {
      return Promise.all(names.map(function (name) {
        if (name !== CACHE_NAME) return caches.delete(name);
        return null;
      }));
    }).then(function () {
      return self.clients.claim();
    })
  );
});

function isDataRequest(url) {
  return url.pathname.indexOf("/data/") !== -1 ||
    url.pathname.slice(-5) === ".json";
}

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET") return;

  var url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (isDataRequest(url)) {
    /* Network-first for data: fresh numbers win; the cache is only a
     * fallback for a dead connection. */
    event.respondWith(
      fetch(request).then(function (response) {
        if (response && response.ok) {
          var copy = response.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put(request, copy);
          });
        }
        return response;
      }).catch(function () {
        return caches.match(request, { ignoreSearch: true });
      })
    );
    return;
  }

  /* Cache-first for the shell and everything else same-origin. */
  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then(function (cached) {
      if (cached) return cached;
      return fetch(request).then(function (response) {
        if (response && response.ok) {
          var copy = response.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put(request, copy);
          });
        }
        return response;
      }).catch(function () {
        if (request.mode === "navigate") {
          return caches.match("index.html");
        }
        return Response.error();
      });
    })
  );
});

/* Push stub (design §6.2): no subscription exists in Stage 0 and this
 * worker never creates one. If a push ever arrived, the platform
 * requires a visible notification — so show a generic one. */
self.addEventListener("push", function (event) {
  event.waitUntil(
    self.registration.showNotification("XieCast", {
      body: "Open XieCast for the latest forecasts and trackers.",
      icon: "icon-192.png",
      badge: "icon-192.png"
    })
  );
});

self.addEventListener("notificationclick", function (event) {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true })
      .then(function (clientList) {
        for (var i = 0; i < clientList.length; i++) {
          if ("focus" in clientList[i]) return clientList[i].focus();
        }
        if (self.clients.openWindow) return self.clients.openWindow("./");
        return null;
      })
  );
});
