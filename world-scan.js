/* XieCast world scan: direct browser reads of open global feeds every 15 s.
   This is a scanner, not an official warning service. A failed feed is shown
   as failed, never as a quiet zero. */
(function () {
  "use strict";

  var INTERVAL_MS = 15000;
  var FEED_EVERY = { usgs: 15000, eonet: 30000, nws: 60000, ea: 60000 };
  var lastRead = {};
  var state = {
    at: null,
    busy: false,
    quakes: [],
    events: [],
    warnings: [],
    floods: [],
    feeds: {
      usgs: { ok: false, count: 0, error: "waiting" },
      eonet: { ok: false, count: 0, error: "waiting" },
      nws: { ok: false, count: 0, error: "waiting" },
      ea: { ok: false, count: 0, error: "waiting" }
    }
  };
  var alertOn = false;
  var seen = null;
  var timer = null;

  function feature(geometry, properties) {
    return { type: "Feature", geometry: geometry, properties: properties };
  }

  function getJSON(url, timeoutMs) {
    var controller = typeof AbortController === "function" ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { controller.abort(); }, timeoutMs || 12000) : null;
    var options = { cache: "no-store" };
    if (controller) options.signal = controller.signal;
    return fetch(url, options).then(function (response) {
      if (!response.ok) throw new Error("HTTP " + response.status);
      return response.json();
    }).then(function (data) {
      if (timer) clearTimeout(timer);
      return data;
    }).catch(function (error) {
      if (timer) clearTimeout(timer);
      throw error;
    });
  }

  function stormType(text) {
    if (/tornado/i.test(text)) return "tornado";
    if (/hurricane|typhoon|cyclone|severe storm|storm/i.test(text)) return "cyclone";
    return "";
  }

  function readUSGS() {
    return getJSON("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson").then(function (data) {
      var features = (data.features || []).filter(function (item) {
        return item.geometry && item.properties && item.properties.mag != null && Number(item.properties.mag) >= 2.5;
      }).map(function (item) {
        return feature(item.geometry, {
          headline: "M" + Number(item.properties.mag).toFixed(1) + " earthquake",
          mag: item.properties.mag,
          depth: item.geometry.coordinates && item.geometry.coordinates[2],
          felt: item.properties.felt,
          tsunami: item.properties.tsunami,
          alert: item.properties.alert,
          status: item.properties.status,
          area: item.properties.place,
          when: item.properties.time,
          url: item.properties.url,
          description: item.properties.type
        });
      });
      return { ok: true, count: features.length, features: features };
    });
  }

  function readEONET() {
    return getJSON("https://eonet.gsfc.nasa.gov/api/v3/events?status=open&days=30").then(function (data) {
      var features = [];
      (data.events || []).forEach(function (event) {
        var geometry = (event.geometry || []).slice(-1)[0];
        if (!geometry || geometry.type !== "Point" || !geometry.coordinates) return;
        var category = event.categories && event.categories[0] ? event.categories[0].title : "Natural event";
        var text = category + " " + (event.title || "");
        features.push(feature({ type: "Point", coordinates: geometry.coordinates }, {
          headline: event.title,
          category: category,
          short: event.title,
          when: geometry.date,
          description: event.description,
          source: "NASA EONET",
          country: "",
          area: category,
          url: event.sources && event.sources[0] ? event.sources[0].url : "",
          colour: category === "Wildfires" ? "#ef4444" : category === "Volcanoes" ? "#c084fc" : category === "Floods" ? "#38bdf8" : "#fb923c",
          stormType: stormType(text)
        }));
      });
      return { ok: true, count: features.length, features: features };
    });
  }

  function readNWS() {
    return getJSON("https://api.weather.gov/alerts/active?status=actual&message_type=alert&severity=Extreme,Severe").then(function (data) {
      var features = (data.features || []).filter(function (item) {
        return item.properties && item.geometry;
      });
      var significant = features.filter(function (item) {
        var severity = String(item.properties.severity || "").toLowerCase();
        return severity === "extreme" || severity === "severe";
      });
      return { ok: true, count: features.length, significant: significant.length, features: significant };
    });
  }

  function readEA() {
    return getJSON("https://environment.data.gov.uk/flood-monitoring/id/floods").then(function (data) {
      var items = (data.items || []).filter(function (item) { return item && item["@id"]; });
      var severe = items.filter(function (item) {
        var level = String(item.severityLevel || item.severity || "").toLowerCase();
        return level === "severe" || level === "severe flood warning";
      });
      return { ok: true, count: items.length, significant: severe.length, features: severe };
    });
  }

  function failed(name, error) {
    state.feeds[name] = { ok: false, count: 0, error: error && error.message ? error.message : String(error || "failed") };
  }

  function text(value) {
    return String(value == null ? "" : value);
  }

  function render() {
    var parts = [];
    ["usgs", "eonet", "nws", "ea"].forEach(function (name) {
      var feed = state.feeds[name];
      var label = { usgs: "USGS quakes", eonet: "EONET events", nws: "NWS alerts", ea: "EA floods" }[name];
      parts.push(feed.ok ? label + " " + feed.count : label + " failed");
    });
    var status = "World scan " + (state.at ? state.at.slice(11, 19) + " UTC" : "starting") + " · " + parts.join(" · ") + " · quakes 15 s · other feeds 30–60 s";
    document.querySelectorAll("[data-worldscan-status]").forEach(function (node) { node.textContent = status; });
    document.querySelectorAll("[data-worldscan-quakes]").forEach(function (node) { node.textContent = state.feeds.usgs.ok ? state.feeds.usgs.count : "failed"; });
    document.querySelectorAll("[data-worldscan-events]").forEach(function (node) { node.textContent = state.feeds.eonet.ok ? state.feeds.eonet.count : "failed"; });
    document.querySelectorAll("[data-worldscan-warnings]").forEach(function (node) { node.textContent = state.feeds.nws.ok ? state.feeds.nws.count : "failed"; });
    document.querySelectorAll("[data-worldscan-floods]").forEach(function (node) { node.textContent = state.feeds.ea.ok ? state.feeds.ea.count : "failed"; });
  }

  function idsOf() {
    var ids = [];
    state.quakes.forEach(function (item) { if (Number(item.properties.mag) >= 4.5) ids.push("q:" + item.properties.when + ":" + item.properties.area); });
    state.events.forEach(function (item) { ids.push("e:" + item.properties.headline + ":" + item.properties.when); });
    state.warnings.forEach(function (item) { ids.push("w:" + item.properties.id); });
    state.floods.forEach(function (item) { ids.push("f:" + (item["@id"] || (item.properties && item.properties["@id"]) || "")); });
    return ids;
  }

  function maybeAlert() {
    if (!alertOn || !seen) return;
    var fresh = [];
    state.quakes.forEach(function (item) {
      var key = "q:" + item.properties.when + ":" + item.properties.area;
      if (!seen[key] && Number(item.properties.mag) >= 4.5) fresh.push("M" + Number(item.properties.mag).toFixed(1) + " " + text(item.properties.area));
    });
    state.events.forEach(function (item) {
      var key = "e:" + item.properties.headline + ":" + item.properties.when;
      if (!seen[key]) fresh.push(text(item.properties.headline));
    });
    state.warnings.forEach(function (item) {
      var key = "w:" + item.properties.id;
      if (!seen[key]) fresh.push(text(item.properties.headline || item.properties.event));
    });
    state.floods.forEach(function (item) {
      var key = "f:" + (item["@id"] || (item.properties && item.properties["@id"]) || "");
      if (!seen[key]) fresh.push(text(item.description || item.severity || (item.properties && (item.properties.description || item.properties.severity))));
    });
    seen = {};
    idsOf().forEach(function (id) { seen[id] = true; });
    if (!fresh.length) return;
    var body = fresh.length + " new world-scan event" + (fresh.length === 1 ? "" : "s") + ". First: " + fresh[0] + ".";
    try {
      new Notification("XieEmergency world scan", { body: body, tag: "xie-worldscan" });
    } catch (error) { /* notification permission or API unavailable */ }
    document.querySelectorAll("[data-worldscan-alert-status]").forEach(function (node) { node.textContent = body; });
  }

  function scan(force) {
    if (state.busy || document.hidden) return Promise.resolve();
    var now = Date.now();
    var jobs = [];
    if (force || !lastRead.usgs || now - lastRead.usgs >= FEED_EVERY.usgs) {
      lastRead.usgs = now;
      jobs.push(readUSGS().then(function (result) { state.feeds.usgs = result; state.quakes = result.features; }).catch(function (error) { failed("usgs", error); state.quakes = []; }));
    }
    if (force || !lastRead.eonet || now - lastRead.eonet >= FEED_EVERY.eonet) {
      lastRead.eonet = now;
      jobs.push(readEONET().then(function (result) { state.feeds.eonet = result; state.events = result.features; }).catch(function (error) { failed("eonet", error); state.events = []; }));
    }
    if (force || !lastRead.nws || now - lastRead.nws >= FEED_EVERY.nws) {
      lastRead.nws = now;
      jobs.push(readNWS().then(function (result) { state.feeds.nws = result; state.warnings = result.features || []; }).catch(function (error) { failed("nws", error); state.warnings = []; }));
    }
    if (force || !lastRead.ea || now - lastRead.ea >= FEED_EVERY.ea) {
      lastRead.ea = now;
      jobs.push(readEA().then(function (result) { state.feeds.ea = result; state.floods = result.features || []; }).catch(function (error) { failed("ea", error); state.floods = []; }));
    }
    if (!jobs.length) { render(); return Promise.resolve(); }
    state.busy = true;
    return Promise.all(jobs).then(function () {
      state.at = new Date().toISOString();
      state.busy = false;
      render();
      maybeAlert();
      try {
        window.dispatchEvent(new CustomEvent("xie:worldscan", { detail: state }));
      } catch (error) { /* older browsers */ }
      if (window.XIE_GLOBE && window.XIE_GLOBE.applyWorldScan) window.XIE_GLOBE.applyWorldScan(state);
    }).catch(function () { state.busy = false; });
  }

  function enableAlerts() {
    var button = document.querySelector("[data-worldscan-alert-button]");
    var note = document.querySelector("[data-worldscan-alert-status]");
    if (!("Notification" in window)) {
      if (note) note.textContent = "This browser does not offer notifications.";
      if (button) button.disabled = true;
      return;
    }
    Notification.requestPermission().then(function (permission) {
      if (permission !== "granted") {
        if (note) note.textContent = "Permission was not granted. Press the button again if you change your mind.";
        return;
      }
      alertOn = true;
      seen = {};
      idsOf().forEach(function (id) { seen[id] = true; });
      if (button) { button.disabled = true; button.textContent = "World-scan alerts on"; }
      if (note) note.textContent = "Alerts are on while this page stays open. Checking every 15 seconds. A new M4.5+ quake, open EONET event or severe official warning can trigger one notification.";
    });
  }

  document.addEventListener("click", function (event) {
    var button = event.target && event.target.closest && event.target.closest("[data-worldscan-alert-button]");
    if (button) enableAlerts();
  });

  window.XIE_WORLD_SCAN = {
    scan: scan,
    state: state,
    enableAlerts: enableAlerts,
    latest: function () { return state; }
  };

  render();
  scan(true);
  if (window.XIE_GLOBE && window.XIE_GLOBE.onReady) {
    window.XIE_GLOBE.onReady(function () { scan(true); });
  }
  timer = setInterval(function () {
    if (document.hidden) return;
    scan();
  }, INTERVAL_MS);
  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) scan(true);
  });
  window.addEventListener("pagehide", function () { if (timer) clearInterval(timer); });
})();
