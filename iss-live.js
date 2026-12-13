/* The station, now. Live position comes from wheretheiss.at's public API,
 * refreshed every five seconds; if that feed cannot be reached the page
 * falls back to the captured data/iss.json and says so, rather than
 * showing an empty panel. The grid is plain latitude and longitude lines,
 * not a map, so nothing here pretends to be a picture of the Earth. */
(function () {
  "use strict";

  var API = "https://api.wheretheiss.at/v1/satellites/25544";
  var FALLBACK = "data/iss.json";
  var EVERY = 5000;
  var timer = null;

  function el(id) { return document.getElementById(id); }

  function clock(iso) {
    var d = new Date(iso);
    return isNaN(d) ? iso : d.toLocaleTimeString("en-GB", {
      hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "UTC"
    });
  }

  function place(lat, lon) {
    return Math.abs(lat).toFixed(2) + "\u00b0 " + (lat >= 0 ? "N" : "S") + ", " +
           Math.abs(lon).toFixed(2) + "\u00b0 " + (lon >= 0 ? "E" : "W");
  }

  function paint(v, live) {
    var lat = Number(v.latitude);
    var lon = Number(v.longitude);
    var dot = el("iss-dot");
    var halo = el("iss-halo");
    if (dot) {
      var x = ((lon + 180) / 360) * 360;
      var y = ((90 - lat) / 180) * 180;
      dot.setAttribute("cx", x.toFixed(1));
      dot.setAttribute("cy", y.toFixed(1));
      if (halo) {
        halo.setAttribute("cx", x.toFixed(1));
        halo.setAttribute("cy", y.toFixed(1));
      }
    }
    if (el("iss-alt")) el("iss-alt").textContent = Math.round(v.altitude_km || v.altitude).toLocaleString("en-GB");
    if (el("iss-speed")) el("iss-speed").textContent = Math.round(v.velocity_kmh || v.velocity).toLocaleString("en-GB");
    if (el("iss-place")) el("iss-place").textContent = place(lat, lon);
    if (el("iss-light")) {
      el("iss-light").textContent = v.visibility === "daylight" ? "In sunlight" : "In Earth\u2019s shadow";
      el("iss-light").className = "iss-chip" + (v.visibility === "daylight" ? " sunlit" : "");
    }
    if (el("iss-status")) {
      el("iss-status").textContent = live
        ? "Live position, read at " + clock(new Date(v.timestamp * 1000).toISOString()) +
          " UTC \u00b7 refreshed every five seconds."
        : "The live feed could not be reached from this page, so these are the last captured figures, " +
          "read at " + clock(v.observed_utc) + " UTC on " + (v.observed_utc || "").slice(0, 10) + ".";
    }
  }

  function withTimeout(promise, ms) {
    return new Promise(function (resolve, reject) {
      var id = setTimeout(function () { reject(new Error("timeout")); }, ms);
      promise.then(function (v) { clearTimeout(id); resolve(v); },
                   function (e) { clearTimeout(id); reject(e); });
    });
  }

  function poll() {
    withTimeout(fetch(API, { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }), 4000)
      .then(function (v) { paint(v, true); })
      .catch(function () {
        fetch(FALLBACK, { cache: "no-cache" })
          .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
          .then(function (v) { paint(v, false); })
          .catch(function () {
            if (el("iss-status")) {
              el("iss-status").textContent = "The station\u2019s position could not be read just now.";
            }
          });
      });
  }

  function start() {
    if (!el("iss-place")) return;
    poll();
    timer = setInterval(poll, EVERY);
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) {
        clearInterval(timer);
        timer = null;
      } else if (!timer) {
        poll();
        timer = setInterval(poll, EVERY);
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
