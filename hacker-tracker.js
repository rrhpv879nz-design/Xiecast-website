/* Xie Hacker Tracker: GDELT incident map plus MITRE and CISA detail. */
(function () {
  "use strict";

  var INCIDENTS_URL = "data/security/hacker-incidents.json";
  var HISTORY_URL = "data/security/hacker-history.json";
  var REFERENCE_URL = "data/security/hacker-reference.json";
  var PAGE_SIZE = 60;

  var state = {
    data: null,
    incidents: [],
    history: [],
    archiveReady: false,
    countries: [],
    groups: [],
    techniques: [],
    vulns: [],
    refReady: false,
    tab: "reports",
    search: "",
    filter: "",
    limit: PAGE_SIZE,
    map: null,
    mapReady: false,
    loadedAt: null
  };

  var el = {};

  function $(id) { return document.getElementById(id); }

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
  }

  function fetchJson(url, cacheMode) {
    return fetch(url + (url.indexOf("?") === -1 ? "?t=" : "&t=") + Date.now(), {
      cache: cacheMode || "no-store",
      headers: { "Accept": "application/json" }
    }).then(function (response) {
      if (!response.ok) throw new Error("HTTP " + response.status);
      return response.json();
    });
  }

  function fmtDate(value) {
    if (!value) return "Time not published";
    var date = new Date(value);
    if (isNaN(date.getTime())) return esc(value);
    try {
      return date.toLocaleString("en-GB", {
        day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit",
        timeZone: "UTC", hour12: false
      }) + " UTC";
    } catch (err) {
      return date.toISOString().replace("T", " ").slice(0, 16) + " UTC";
    }
  }

  function setBadge(kind, text) {
    if (!el.badge) return;
    el.badge.className = "hacker-badge" + (kind ? " " + kind : "");
    el.badge.textContent = text;
  }

  function setMapStatus(text) {
    if (el.mapStatus) el.mapStatus.textContent = text;
  }

  function updateStatus(data) {
    var source = data && data.source_updated_at ? new Date(data.source_updated_at) : null;
    var ageMin = source && !isNaN(source.getTime()) ? (Date.now() - source.getTime()) / 60000 : null;
    var kind = "ok";
    var label = "Feed OK";
    if (ageMin == null) { kind = "stale"; label = "Time unknown"; }
    else if (ageMin > 90) { kind = "stale"; label = "Stale"; }
    setBadge(kind, label);
    var checked = state.loadedAt ? state.loadedAt.toLocaleTimeString("en-GB", { hour12: false }) : "—";
    var sourceText = source && !isNaN(source.getTime())
      ? source.toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC", hour12: false }) + " UTC"
      : "not published";
    var windowText = data && data.window_hours ? data.window_hours + " h window" : "current window";
    if (el.updated) el.updated.textContent = "Checked " + checked + " · GDELT " + sourceText + " · " + windowText;
    if (el.mapStatus) {
      var n = data && data.incidents ? data.incidents.length : 0;
      var c = data && data.countries ? data.countries.length : 0;
      el.mapStatus.textContent = n + " report" + (n === 1 ? "" : "s") + " in " + c + " countr" + (c === 1 ? "y" : "ies");
    }
  }

  function reportRows() {
    return state.history.length ? state.history : state.incidents;
  }

  function reportCountries() {
    var by = {};
    reportRows().forEach(function (row) {
      var key = row.country_code || row.country || "Unknown";
      by[key] = { country: row.country || key, country_code: row.country_code || "", count: 0 };
    });
    reportRows().forEach(function (row) {
      var key = row.country_code || row.country || "Unknown";
      if (by[key]) by[key].count += 1;
    });
    return Object.keys(by).map(function (key) { return by[key]; }).sort(function (a, b) { return b.count - a.count; });
  }

  function updateStats() {
    var data = state.data || {};
    var n = state.incidents.length;
    var archived = reportRows().length;
    if (el.statReports) el.statReports.textContent = n;
    if (el.statWindow) el.statWindow.textContent = data.window_hours ? "last " + data.window_hours + " h" : "last 24 h";
    if (el.statArchive) el.statArchive.textContent = archived;
    if (el.statCountries) el.statCountries.textContent = state.countries.length || uniqueCountries();
    if (el.statSources) el.statSources.textContent = (data.stats && data.stats.sources) || uniqueSources();
    if (el.statGroups) el.statGroups.textContent = state.groups.length || "—";
    if (el.statTechniques) el.statTechniques.textContent = state.techniques.length || "—";
    if (el.statVulns) el.statVulns.textContent = state.vulns.length || "—";
    if (el.tabReports) el.tabReports.textContent = archived;
    if (el.tabGroups) el.tabGroups.textContent = state.groups.length || "—";
    if (el.tabTechniques) el.tabTechniques.textContent = state.techniques.length || "—";
    if (el.tabVulns) el.tabVulns.textContent = state.vulns.length || "—";
  }

  function uniqueCountries() {
    var seen = {};
    state.incidents.forEach(function (r) { seen[r.country_code || r.country] = 1; });
    return Object.keys(seen).length;
  }

  function uniqueSources() {
    var seen = {};
    state.incidents.forEach(function (r) { seen[r.source] = 1; });
    return Object.keys(seen).length;
  }

  function loadIncidents() {
    setBadge("", "Checking…");
    fetchJson(INCIDENTS_URL).then(function (data) {
      state.data = data;
      state.incidents = Array.isArray(data.incidents) ? data.incidents : [];
      if (!state.history.length) state.history = state.incidents.slice();
      state.countries = Array.isArray(data.countries) ? data.countries : [];
      state.loadedAt = new Date();
      updateStatus(data);
      updateStats();
      updateFilterOptions();
      updateMap();
      render();
    }).catch(function () {
      setBadge("offline", "Feed unavailable");
      if (el.updated) {
        el.updated.textContent = state.loadedAt
          ? "Showing the last data from " + state.loadedAt.toLocaleTimeString("en-GB", { hour12: false }) + ". The page will retry in 60 seconds."
          : "The incident feed is unavailable. The page will retry in 60 seconds.";
      }
      setMapStatus("Feed unavailable");
      render();
    });
  }

  function loadHistory() {
    fetchJson(HISTORY_URL).then(function (data) {
      state.history = data && Array.isArray(data.incidents) ? data.incidents : [];
      state.archiveReady = true;
      updateStats();
      updateFilterOptions();
      render();
    }).catch(function () {
      state.archiveReady = true;
      updateStats();
      render();
    });
  }

  function loadReference() {
    fetchJson(REFERENCE_URL, "no-cache").then(function (data) {
      state.groups = data && data.groups && Array.isArray(data.groups.groups) ? data.groups.groups : [];
      state.techniques = data && data.techniques && Array.isArray(data.techniques.techniques) ? data.techniques.techniques : [];
      state.vulns = data && data.vulnerabilities && Array.isArray(data.vulnerabilities.vulnerabilities) ? data.vulnerabilities.vulnerabilities : [];
      state.refReady = true;
      updateStats();
      render();
    }).catch(function () {
      state.refReady = true;
      updateStats();
      render();
    });
  }

  function emptyFC() {
    return { type: "FeatureCollection", features: [] };
  }

  function countryFeatures() {
    var by = {};
    state.incidents.forEach(function (r) {
      var lat = Number(r.lat);
      var lon = Number(r.lon);
      if (!isFinite(lat) || !isFinite(lon)) return;
      var key = r.country_code || r.country || "Unknown";
      if (!by[key]) {
        by[key] = { country: r.country || key, code: r.country_code || "", lat: 0, lon: 0, count: 0, reports: [] };
      }
      var c = by[key];
      c.count += 1;
      c.lat += lat;
      c.lon += lon;
      c.reports.push(r);
    });
    var features = [];
    Object.keys(by).forEach(function (key) {
      var c = by[key];
      c.lat = c.lat / c.count;
      c.lon = c.lon / c.count;
      c.reports.sort(function (a, b) { return String(b.published).localeCompare(String(a.published)); });
      var reports = c.reports.slice(0, 8);
      features.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: [c.lon, c.lat] },
        properties: {
          country: c.country,
          code: c.code,
          count: c.count,
          reports: JSON.stringify(reports)
        }
      });
    });
    return { type: "FeatureCollection", features: features };
  }

  function addMaskImage() {
    var canvas = document.createElement("canvas");
    canvas.width = 64;
    canvas.height = 64;
    var ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, 64, 64);
    ctx.fillStyle = "#0b1220";
    ctx.strokeStyle = "#ff4d5e";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(13, 57);
    ctx.quadraticCurveTo(7, 18, 32, 7);
    ctx.quadraticCurveTo(57, 18, 51, 57);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#111c2e";
    ctx.beginPath();
    ctx.ellipse(32, 34, 13, 15, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#38bdf8";
    ctx.beginPath();
    ctx.ellipse(26, 32, 3.1, 2.2, 0, 0, Math.PI * 2);
    ctx.ellipse(38, 32, 3.1, 2.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#fbbf24";
    ctx.font = "bold 11px monospace";
    ctx.textAlign = "center";
    ctx.fillText(">_", 32, 50);
    state.map.addImage("hacker-mask", ctx.getImageData(0, 0, 64, 64), { pixelRatio: 2 });
  }

  function initMap() {
    if (!window.maplibregl) {
      setMapStatus("The 3D map library did not load. The detailed list still works.");
      return;
    }
    try {
      state.map = new maplibregl.Map({
        container: "hacker-map",
        style: "globe-style.json",
        center: [15, 18],
        zoom: 1.35,
        attributionControl: false
      });
    } catch (err) {
      setMapStatus("The 3D map could not start. The detailed list still works.");
      return;
    }
    state.map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
    state.map.addControl(new maplibregl.AttributionControl({
      compact: true,
      customAttribution: "© OpenStreetMap contributors · GDELT · MITRE ATT&CK · CISA"
    }), "bottom-right");
    state.map.on("load", function () {
      try { state.map.setProjection({ type: "globe" }); } catch (err) { /* flat map is fine */ }
      try { addMaskImage(); } catch (err) { /* icon failure must not stop the map */ }
      state.map.addSource("hacker-countries", { type: "geojson", data: emptyFC() });
      state.map.addLayer({
        id: "hacker-glow",
        type: "circle",
        source: "hacker-countries",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["get", "count"], 1, 17, 20, 44],
          "circle-color": "#ff4d5e",
          "circle-opacity": 0.16,
          "circle-blur": 0.8
        }
      });
      state.map.addLayer({
        id: "hacker-mask",
        type: "symbol",
        source: "hacker-countries",
        layout: {
          "icon-image": "hacker-mask",
          "icon-size": ["interpolate", ["linear"], ["get", "count"], 1, 0.5, 20, 0.9],
          "icon-allow-overlap": true,
          "icon-ignore-placement": true
        }
      });
      state.map.addLayer({
        id: "hacker-count",
        type: "symbol",
        source: "hacker-countries",
        layout: {
          "text-field": ["to-string", ["get", "count"]],
          "text-font": ["Noto Sans Regular"],
          "text-size": 11,
          "text-offset": [0, 1.55],
          "text-allow-overlap": true,
          "text-ignore-placement": true
        },
        paint: {
          "text-color": "#fbbf24",
          "text-halo-color": "#04060c",
          "text-halo-width": 2
        }
      });
      ["hacker-mask", "hacker-glow"].forEach(function (layer) {
        state.map.on("click", layer, function (event) { showPopup(event); });
        state.map.on("mouseenter", layer, function () { state.map.getCanvas().style.cursor = "pointer"; });
        state.map.on("mouseleave", layer, function () { state.map.getCanvas().style.cursor = ""; });
      });
      state.mapReady = true;
      updateMap();
    });
    state.map.on("error", function () {
      if (!state.mapReady) setMapStatus("The 3D map is still loading. The detailed list works now.");
    });
  }

  function updateMap() {
    if (!state.mapReady || !state.map) return;
    var source = state.map.getSource("hacker-countries");
    if (source) source.setData(countryFeatures());
  }

  function showPopup(event) {
    var props = event.features && event.features[0] ? event.features[0].properties : null;
    if (!props) return;
    var reports = [];
    try { reports = JSON.parse(props.reports || "[]"); } catch (err) { reports = []; }
    var items = reports.map(function (r) {
      return "<li><a href=\"" + esc(r.source_url) + "\" target=\"_blank\" rel=\"noopener noreferrer\">" + esc(r.title) + "</a>" +
        "<span>" + esc(r.source) + " · " + esc(fmtDate(r.published)) + "</span></li>";
    }).join("");
    var html = "<div class=\"hacker-popup\">" +
      "<div class=\"kicker\">Reported cyber incident</div>" +
      "<h3>" + esc(props.country) + "</h3>" +
      "<p class=\"sub\">" + esc(props.count) + " report" + (Number(props.count) === 1 ? "" : "s") + " in the last 24 hours</p>" +
      "<ul>" + (items || "<li><span>No report details.</span></li>") + "</ul>" +
      "<p class=\"note\">Rough country location from the news report, not the attacker's location. Reports are unverified.</p>" +
      "</div>";
    new maplibregl.Popup({ maxWidth: "390px" })
      .setLngLat(event.lngLat)
      .setHTML(html)
      .addTo(state.map);
  }

  function setTab(tab) {
    state.tab = tab;
    state.search = "";
    state.filter = "";
    state.limit = PAGE_SIZE;
    if (el.search) el.search.value = "";
    Array.prototype.forEach.call(document.querySelectorAll(".hacker-tab"), function (button) {
      var active = button.getAttribute("data-tab") === tab;
      button.classList.toggle("active", active);
      button.setAttribute("aria-selected", active ? "true" : "false");
    });
    updateFilterOptions();
    render();
  }

  function updateFilterOptions() {
    if (!el.filter) return;
    var options = [];
    if (state.tab === "reports") {
      options.push("<option value=\"\">All countries</option>");
      var sorted = reportCountries();
      sorted.forEach(function (c) {
        options.push("<option value=\"" + esc(c.country_code || c.country) + "\">" + esc(c.country) + " (" + esc(c.count) + ")</option>");
      });
      if (el.search) el.search.placeholder = "Search reports by title, country or source…";
    } else if (state.tab === "techniques") {
      options.push("<option value=\"\">All tactics</option>");
      var tactics = {};
      state.techniques.forEach(function (t) {
        (t.tactics || []).forEach(function (tactic) { tactics[tactic] = 1; });
      });
      Object.keys(tactics).sort().forEach(function (tactic) {
        options.push("<option value=\"" + esc(tactic) + "\">" + esc(tactic) + "</option>");
      });
      if (el.search) el.search.placeholder = "Search techniques by name, ID, tactic or description…";
    } else if (state.tab === "vulnerabilities") {
      options.push("<option value=\"\">All exploited CVEs</option>");
      options.push("<option value=\"Known\">Known ransomware use</option>");
      options.push("<option value=\"Unknown\">Ransomware use unknown</option>");
      if (el.search) el.search.placeholder = "Search CVEs by vendor, product or description…";
    } else {
      options.push("<option value=\"\">All groups</option>");
      if (el.search) el.search.placeholder = "Search groups by name, alias, ID or description…";
    }
    el.filter.innerHTML = options.join("");
    el.filter.value = "";
  }

  function filtered() {
    var query = state.search.trim().toLowerCase();
    var filter = state.filter;
    if (state.tab === "reports") {
      return reportRows().filter(function (r) {
        if (filter && String(r.country_code || r.country) !== filter) return false;
        if (!query) return true;
        return [r.title, r.country, r.source, r.summary].join(" ").toLowerCase().indexOf(query) !== -1;
      }).sort(function (a, b) { return String(b.published).localeCompare(String(a.published)); });
    }
    if (state.tab === "groups") {
      return state.groups.filter(function (g) {
        if (!query) return true;
        return [g.name, g.id, (g.aliases || []).join(" "), g.description].join(" ").toLowerCase().indexOf(query) !== -1;
      });
    }
    if (state.tab === "techniques") {
      return state.techniques.filter(function (t) {
        if (filter && (t.tactics || []).indexOf(filter) === -1) return false;
        if (!query) return true;
        return [t.name, t.id, (t.tactics || []).join(" "), (t.platforms || []).join(" "), t.description].join(" ").toLowerCase().indexOf(query) !== -1;
      });
    }
    return state.vulns.filter(function (v) {
      if (filter && String(v.ransomware || "Unknown") !== filter) return false;
      if (!query) return true;
      return [v.cve, v.vendor, v.product, v.name, v.description].join(" ").toLowerCase().indexOf(query) !== -1;
    });
  }

  function cardReport(r) {
    var published = new Date(r.published).getTime();
    var recent = isFinite(published) && Date.now() - published <= 24 * 60 * 60 * 1000;
    return "<article class=\"hacker-item\">" +
      "<div class=\"row\"><span class=\"tag\">" + (recent ? "Last 24 h" : "Archive") + "</span><span class=\"when\">" + esc(fmtDate(r.published)) + "</span></div>" +
      "<h3>" + esc(r.title) + "</h3>" +
      "<p><strong>" + esc(r.country) + "</strong> · " + esc(r.source) + "</p>" +
      "<p class=\"summary\">" + esc(r.summary) + "</p>" +
      "<a href=\"" + esc(r.source_url) + "\" target=\"_blank\" rel=\"noopener noreferrer\">Open source report ↗</a>" +
      "</article>";
  }

  function cardGroup(g) {
    var aliases = (g.aliases || []).slice(0, 6).join(", ");
    return "<article class=\"hacker-item\">" +
      "<div class=\"row\"><span class=\"id\">" + esc(g.id) + "</span><span class=\"tag grey\">Group</span></div>" +
      "<h3>" + esc(g.name) + "</h3>" +
      "<p><strong>Aliases:</strong> " + (aliases ? esc(aliases) : "None published") + "</p>" +
      "<p><strong>Origin:</strong> not mapped; see the MITRE description.</p>" +
      "<p class=\"summary\">" + esc(g.description) + "</p>" +
      "<a href=\"" + esc(g.url) + "\" target=\"_blank\" rel=\"noopener noreferrer\">MITRE ATT&amp;CK group page ↗</a>" +
      "</article>";
  }

  function cardTechnique(t) {
    return "<article class=\"hacker-item\">" +
      "<div class=\"row\"><span class=\"id\">" + esc(t.id) + "</span><span class=\"tag grey\">Technique</span></div>" +
      "<h3>" + esc(t.name) + "</h3>" +
      "<p><strong>Tactic:</strong> " + esc((t.tactics || []).join(", ") || "Not published") + "</p>" +
      "<p><strong>Platforms:</strong> " + esc((t.platforms || []).join(", ") || "Not published") + "</p>" +
      "<p class=\"summary\">" + esc(t.description) + "</p>" +
      "<a href=\"" + esc(t.url) + "\" target=\"_blank\" rel=\"noopener noreferrer\">MITRE ATT&amp;CK technique page ↗</a>" +
      "</article>";
  }

  function cardVuln(v) {
    var ransomware = v.ransomware === "Known" ? "Known ransomware use" : "Ransomware use " + String(v.ransomware || "unknown").toLowerCase();
    return "<article class=\"hacker-item\">" +
      "<div class=\"row\"><span class=\"id\">" + esc(v.cve) + "</span><span class=\"tag amber\">KEV</span></div>" +
      "<h3>" + esc(v.name) + "</h3>" +
      "<p><strong>" + esc(v.vendor) + "</strong> · " + esc(v.product) + " · added " + esc(v.added || "date not published") + "</p>" +
      "<p><strong>" + esc(ransomware) + "</strong></p>" +
      "<p class=\"summary\">" + esc(v.description) + "</p>" +
      "<a href=\"" + esc(v.url) + "\" target=\"_blank\" rel=\"noopener noreferrer\">CISA KEV entry ↗</a>" +
      "</article>";
  }

  function render() {
    if (!el.list) return;
    var rows = filtered();
    var cards = [];
    if (state.tab === "reports" && !reportRows().length) {
      el.list.innerHTML = "<p class=\"hacker-empty\">No archived reports yet. The map fills from GDELT every hour; the page checks again in 60 seconds.</p>";
      if (el.count) el.count.textContent = "0 reports";
      if (el.more) el.more.hidden = true;
      return;
    }
    if ((state.tab === "groups" || state.tab === "techniques" || state.tab === "vulnerabilities") && !state.refReady) {
      el.list.innerHTML = "<p class=\"hacker-empty\">Loading the MITRE and CISA reference data…</p>";
      if (el.count) el.count.textContent = "Loading";
      if (el.more) el.more.hidden = true;
      return;
    }
    rows.slice(0, state.limit).forEach(function (row) {
      if (state.tab === "reports") cards.push(cardReport(row));
      else if (state.tab === "groups") cards.push(cardGroup(row));
      else if (state.tab === "techniques") cards.push(cardTechnique(row));
      else cards.push(cardVuln(row));
    });
    el.list.innerHTML = cards.length ? cards.join("") : "<p class=\"hacker-empty\">No matching entries. Try a different search or filter.</p>";
    if (el.count) el.count.textContent = "Showing " + Math.min(state.limit, rows.length) + " of " + rows.length;
    if (el.more) {
      var left = rows.length - state.limit;
      el.more.hidden = left <= 0;
      el.more.textContent = "Show more (" + Math.max(0, left) + " left)";
    }
  }

  function bind() {
    el.badge = $("hacker-feed-badge");
    el.updated = $("hacker-updated");
    el.mapStatus = $("hacker-map-status");
    el.search = $("hacker-search");
    el.filter = $("hacker-filter");
    el.count = $("hacker-count");
    el.list = $("hacker-list");
    el.more = $("hacker-more");
    el.statReports = $("stat-reports");
    el.statWindow = $("stat-window");
    el.statArchive = $("stat-archive");
    el.statCountries = $("stat-countries");
    el.statSources = $("stat-sources");
    el.statGroups = $("stat-groups");
    el.statTechniques = $("stat-techniques");
    el.statVulns = $("stat-vulns");
    el.tabReports = $("tab-reports");
    el.tabGroups = $("tab-groups");
    el.tabTechniques = $("tab-techniques");
    el.tabVulns = $("tab-vulns");

    Array.prototype.forEach.call(document.querySelectorAll(".hacker-tab"), function (button) {
      button.addEventListener("click", function () { setTab(button.getAttribute("data-tab")); });
    });
    if (el.search) {
      var timer = null;
      el.search.addEventListener("input", function () {
        clearTimeout(timer);
        timer = setTimeout(function () {
          state.search = el.search.value || "";
          state.limit = PAGE_SIZE;
          render();
        }, 120);
      });
    }
    if (el.filter) {
      el.filter.addEventListener("change", function () {
        state.filter = el.filter.value || "";
        state.limit = PAGE_SIZE;
        render();
      });
    }
    if (el.more) {
      el.more.addEventListener("click", function () {
        state.limit += PAGE_SIZE;
        render();
      });
    }
    var refresh = $("hacker-refresh");
    if (refresh) refresh.addEventListener("click", loadIncidents);
  }

  function init() {
    bind();
    updateFilterOptions();
    loadReference();
    loadHistory();
    loadIncidents();
    initMap();
    setInterval(loadIncidents, 60000);
    setInterval(loadReference, 6 * 60 * 60 * 1000);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
