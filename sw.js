/* XieCast service worker — Stage 0: the installable shell only.
 *
 * What this does:
 *   - Precaches the app shell (page, styles, script, manifest, icons and
 *     the current data files) so an installed XieCast opens offline.
 *   - Data files (data/*.json): network-first, cache as fallback — an
 *     installed app shows the newest numbers we have ever fetched, and
 *     never invents fresher ones.
 *   - Navigations: network-first — a returning visitor always gets
 *     the current page when the network answers, so a new section
 *     can never be pinned out of sight by an old cached copy; the
 *     cached page is only the offline fallback.
 *   - Other shell assets (script, styles, icons): stale-while-
 *     revalidate — the cached copy answers immediately AND the
 *     network copy is fetched in the background to refresh the
 *     cache, so the next load runs the newest published shell.
 *     (An earlier version of this worker was cache-first with no
 *     revalidation at all: pushes that did not change this file
 *     never reached returning visitors, who kept the shell from
 *     the day their worker last updated — no crypto board, no
 *     city boards. The two strategies above are the fix, and the
 *     cache-name bump to v7 is what carries it to installed
 *     copies: the browser only installs this worker because its
 *     bytes changed.)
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

var CACHE_NAME = "xiecast-shell-v15";

var SHELL_FILES = [
  "./",
  "index.html",
  "weather.html",
  "weather-globe.html",
  "hazards.html",
  "hazards-live.html",
  "hazards-earthquakes.html",
  "hazards-events.html",
  "hazards-gdacs.html",
  "hazards-england-floods.html",
  "hazards-flood-watch.html",
  "hazards-enso.html",
  "hazards-services.html",
  "table-pager.js",
  "weather-board.css",
  "hazards-page.css",
  "sectors.html",
  "pricing.html",
  "xieflight.html",
  "xiepower.html",
  "xiepower-v2.js",
  "xiescan.html",
  "style.css",
  "app.js",
  "xiescan.js",
  "manifest.webmanifest",
  "icon-192.png",
  "icon-512.png",
  "icon-maskable-512.png",
  "apple-touch-icon.png"
];

var DATA_FILES = [
  "data/forecast.json",
  "data/trackers.json",
  "data/power/outages.json"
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

  /* The founders crests are drawings that get redrawn; the browser's own
   * cache, with a version on the URL, is the right place for them. Serving
   * them from the shell cache is how a redraw went unseen. */
  if (url.pathname.indexOf("/nft/") !== -1) return;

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

  if (request.mode === "navigate") {
    /* Network-first for the page itself: the current page wins
     * whenever the network answers, and the fresh copy replaces
     * the cached one. The cache answers only when the network
     * cannot — an offline visitor still gets the last page we
     * served them, never a blank screen. */
    event.respondWith(
      fetch(request).then(function (response) {
        if (response && response.ok) {
          var copy = response.clone();
          caches.open(CACHE_NAME).then(function (cache) {
            cache.put("index.html", copy);
          });
        }
        return response;
      }).catch(function () {
        return caches.match("index.html");
      })
    );
    return;
  }

  /* Stale-while-revalidate for the rest of the shell: the cached
   * copy answers immediately, and the network copy is fetched on
   * every request to refresh the cache for the next load. A shell
   * change therefore reaches a returning visitor one load after
   * it is published at the latest, without this file changing. */
  var network = fetch(request).then(function (response) {
    if (response && response.ok) {
      var copy = response.clone();
      return caches.open(CACHE_NAME).then(function (cache) {
        return cache.put(request, copy);
      }).then(function () { return response; });
    }
    return response;
  }).catch(function () { return null; });
  event.waitUntil(network);
  event.respondWith(
    caches.match(request, { ignoreSearch: true }).then(function (cached) {
      if (cached) return cached;
      return network.then(function (response) {
        return response || Response.error();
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
