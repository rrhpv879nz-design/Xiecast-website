/* XieCast globe basics: warnings, rivers, cyclones, air/heat, rain, wind,
   stations, population exposure, tsunami/volcano/aurora and radar time slider.
   Every feed is optional. A failed fetch leaves the layer empty and says so. */
(function () {
  "use strict";

  var API = window.XIE_GLOBE;
  if (!API || !API.onReady) return;

  var map;
  var statusEl = document.getElementById("globe-extra-status");
  var population = [];
  var windCities = [];
  var windParticles = [];
  var windTimer = null;
  var radarFrames = [];
  var radarIndex = 0;
  var radarSourceReady = false;
  var radarLoading = false;
  var radarSampleTimer = null;
  var radarTileCache = {};
  var radarSymbolsBusy = false;
  var stationsLoaded = false;
  var populationLoaded = false;
  var lang = "en";
  var counts = { warnings: 0, rivers: 0, cyclones: 0, extra: 0, cities: 0, stations: 0, population: 0, radar: 0, radarSymbols: 0 };
  var popup = null;
  var EMPTY = { type: "FeatureCollection", features: [] };
  var groups = {
    warnings: ["warn-fill", "warn-line"],
    rivers: ["river-gauge"],
    cyclones: ["cyc-fill", "cyc-line", "cyc-track", "cyc-point", "cyc-eye", "cyc-label"],
    air: ["air-circle"],
    heat: ["heat-circle"],
    rainacc: ["rainacc-cloud"],
    wind: ["wind-particles"],
    stations: ["station-circle", "station-label"],
    population: ["pop-circle"],
    extra: ["extra-fill", "extra-point", "aurora-fill", "aurora-line"],
    radar: ["radar"],
    "radar-symbols": ["radar-symbols"]
  };

  function t(key) {
    var pack = (window.XIE_GLOBE_I18N || {})[lang] || (window.XIE_GLOBE_I18N || {}).en || {};
    return pack[key] || ((window.XIE_GLOBE_I18N || {}).en || {})[key] || key;
  }

  function applyLanguage(code) {
    if (!(window.XIE_GLOBE_I18N || {})[code]) code = "en";
    lang = code;
    window.XIE_GLOBE_LANG = code;
    if (API.refreshStatus) API.refreshStatus();
    document.documentElement.dir = code === "ar" ? "rtl" : "ltr";
    document.querySelectorAll("[data-globe-i18n]").forEach(function (node) {
      node.textContent = t(node.getAttribute("data-globe-i18n"));
    });
    document.querySelectorAll("[data-globe-i18n-placeholder]").forEach(function (node) {
      node.placeholder = t(node.getAttribute("data-globe-i18n-placeholder"));
    });
    if (radarFrames.length) {
      var label = document.getElementById("radar-label");
      if (label) label.textContent = t(radarIndex >= radarFrames.length - (radarFrames.nowcastCount || 0) ? "radar_forecast" : "radar_past");
    }
    updateStatus();
  }

  function initialLanguage() {
    var fromUrl = (location.search.match(/[?&]lang=([a-z]{2})/) || [])[1];
    var stored = null;
    try { stored = localStorage.getItem("xie.lang"); } catch (e) {}
    var browser = String(navigator.language || "en").slice(0, 2).toLowerCase();
    return fromUrl || stored || browser || "en";
  }

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
    });
  }

  function when(value) {
    if (!value) return "";
    var date = new Date(value);
    if (isNaN(date.getTime())) return String(value);
    return date.toISOString().replace("T", " ").slice(0, 16) + " UTC";
  }

  function setStatus(text) {
    if (statusEl) statusEl.textContent = text;
  }

  function getJSON(url) {
    return fetch(url, { cache: "no-store" }).then(function (response) {
      if (!response.ok) throw new Error("HTTP " + response.status);
      return response.json();
    });
  }

  function setData(id, data) {
    var source = map.getSource(id);
    if (source) source.setData(data);
  }

  function addSource(id, data) {
    if (!map.getSource(id)) map.addSource(id, { type: "geojson", data: data || EMPTY });
  }

  function addLayer(def, before) {
    if (map.getLayer(def.id)) return;
    var anchor = before && map.getLayer(before) ? before : undefined;
    map.addLayer(def, anchor);
  }

  function feature(geometry, properties) {
    return { type: "Feature", geometry: geometry, properties: properties };
  }

  function pointFeature(lat, lon, properties) {
    return feature({ type: "Point", coordinates: [Number(lon), Number(lat)] }, properties);
  }

  function popupFor(props, geometry, lngLat) {
    if ((props.temp_c != null || props.temp != null) && !props.kind && !props.flight_category && API && API.cityPopup) {
      API.cityPopup(props, lngLat);
      return;
    }
    var title = props.headline || props.name || props.event || props.title || "Map feature";
    var detail = [];
    if (props.source) detail.push(props.source);
    if (props.eventtype) detail.push(props.eventtype);
    if (props.country) detail.push(props.country);
    if (props.area) detail.push(props.area);
    if (props.severity) detail.push(props.severity);
    if (props.temp_c != null) detail.push(Math.round(Number(props.temp_c)) + "°C");
    if (props.us_aqi != null) detail.push("AQI " + Math.round(Number(props.us_aqi)));
    if (props.rain_24h != null) detail.push(Number(props.rain_24h).toFixed(1) + " mm / 24 h");
    if (props.wind_kmh != null) detail.push(Math.round(Number(props.wind_kmh)) + " km/h wind");
    if (props.pop != null) detail.push(Number(props.pop).toLocaleString() + " people");
    if (props.mag != null) detail.push("M" + Number(props.mag).toFixed(1));
    if (props.depth != null) detail.push(Number(props.depth).toFixed(1) + " km deep");
    if (props.status) detail.push(props.status);
    if (props.customers != null) detail.push(Number(props.customers).toLocaleString() + " customers");
    if (props.network) detail.push(props.network);
    if (props.peak_m3s != null) detail.push("peak " + Number(props.peak_m3s).toFixed(1) + " m³/s");
    if (props.p75_m3s != null) detail.push("75th pct " + Number(props.p75_m3s).toFixed(1) + " m³/s");
    if (props.ratio != null) detail.push("×" + Number(props.ratio).toFixed(1) + " 75th pct");
    if (props.rain_1h != null) detail.push(Number(props.rain_1h).toFixed(1) + " mm / 1 h");
    if (props.uv != null) detail.push("UV " + Number(props.uv).toFixed(1));
    if (props.humidity_pct != null) detail.push(Number(props.humidity_pct).toFixed(0) + "% humidity");
    if (props.pressure_hpa != null) detail.push(Number(props.pressure_hpa).toFixed(0) + " hPa");
    if (props.cloud_pct != null) detail.push(Number(props.cloud_pct).toFixed(0) + "% cloud");
    if (props.visibility_km != null) detail.push(Number(props.visibility_km).toFixed(1) + " km visibility");
    if (props.ceiling_ft != null) detail.push(Number(props.ceiling_ft).toLocaleString() + " ft ceiling");
    if (props.flight_category) detail.push(props.flight_category);
    if (props.alert) detail.push("alert " + props.alert);
    if (props.expires) detail.push("expires " + when(props.expires));
    if (props.when) detail.push(when(props.when));
    var html = "<div class='xie-popup'><strong class='xie-popup-title'>" + esc(title) + "</strong>";
    if (detail.length) html += "<div class='xie-popup-sub'>" + esc(detail.join(" · ")) + "</div>";
    if (geometry) {
      var exposure = populationInside(geometry);
      if (exposure > 0) html += "<div class='xie-popup-note'>About " + exposure.toLocaleString() + " people in named city points inside this area (not a census).</div>";
    }
    if (props.description) html += "<div class='xie-popup-text'>" + esc(String(props.description).slice(0, 1400)) + "</div>";
    if (props.url) html += "<a class='xie-popup-link' href='" + esc(props.url) + "' target='_blank' rel='noopener'>Official source</a>";
    html += "</div>";
    if (popup) popup.remove();
    var at = lngLat || popupPosition(geometry);
    var offset = [0, 10];
    try {
      var height = map.getCanvas().clientHeight;
      var y = map.project(at).y;
      if (y >= height * 0.5) offset = [0, -Math.min(300, Math.max(120, y - 20))];
    } catch (error) {}
    popup = new maplibregl.Popup({ closeButton: true, offset: offset, anchor: "top", maxWidth: "380px" }).setLngLat(at).setHTML(html).addTo(map);
  }

  function popupPosition(geometry) {
    if (geometry && geometry.type === "Point") return geometry.coordinates;
    return map.getCenter();
  }

  function pointInRing(lon, lat, ring) {
    var inside = false;
    for (var i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      var xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
      if (((yi > lat) !== (yj > lat)) && (lon < (xj - xi) * (lat - yi) / (yj - yi) + xi)) inside = !inside;
    }
    return inside;
  }

  function pointInGeometry(lon, lat, geometry) {
    if (!geometry) return false;
    if (geometry.type === "Polygon") {
      if (!pointInRing(lon, lat, geometry.coordinates[0])) return false;
      for (var h = 1; h < geometry.coordinates.length; h++) if (pointInRing(lon, lat, geometry.coordinates[h])) return false;
      return true;
    }
    if (geometry.type === "MultiPolygon") {
      return geometry.coordinates.some(function (polygon) { return pointInGeometry(lon, lat, { type: "Polygon", coordinates: polygon }); });
    }
    return false;
  }

  function populationInside(geometry) {
    if (!population.length || !geometry) return 0;
    var total = 0;
    population.forEach(function (place) {
      if (pointInGeometry(place.lon, place.lat, geometry)) total += Number(place.pop) || 0;
    });
    return total;
  }

  function bindPopup(layer) {
    map.on("click", layer, function (event) {
      if (!event.features || !event.features.length) return;
      popupFor(event.features[0].properties || {}, event.features[0].geometry, event.lngLat);
    });
    map.on("mouseenter", layer, function () { map.getCanvas().style.cursor = "pointer"; });
    map.on("mouseleave", layer, function () { map.getCanvas().style.cursor = ""; });
  }

  function layerVisible(name) {
    var box = document.querySelector('[data-globe-extra="' + name + '"]');
    return !box || box.checked;
  }

  function setGroup(name, visible) {
    (groups[name] || []).forEach(function (id) {
      if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
    });
  }

  function addCycloneIcon() {
    if (map.hasImage("cyclone-eye")) return;
    var size = 64;
    var canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    var ctx = canvas.getContext("2d");
    ctx.translate(32, 32);
    var glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 31);
    glow.addColorStop(0, "rgba(251,146,60,.30)");
    glow.addColorStop(1, "rgba(251,146,60,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, 31, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineCap = "round";
    ctx.strokeStyle = "#fb923c";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(-4, 2);
    ctx.bezierCurveTo(-18, -6, -20, -20, -8, -26);
    ctx.bezierCurveTo(4, -32, 16, -22, 16, -8);
    ctx.stroke();
    ctx.strokeStyle = "#fde68a";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(4, -2);
    ctx.bezierCurveTo(18, 6, 20, 20, 8, 26);
    ctx.bezierCurveTo(-4, 32, -16, 22, -16, 8);
    ctx.stroke();
    ctx.fillStyle = "#fff7ed";
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#431407";
    ctx.beginPath();
    ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
    ctx.fill();
    map.addImage("cyclone-eye", ctx.getImageData(0, 0, size, size));
  }

  function addRadarIcons() {
    [
      ["radar-light", "#38bdf8", "rain"],
      ["radar-moderate", "#facc15", "rain"],
      ["radar-heavy", "#ef4444", "rain"],
      ["radar-snow", "#bae6fd", "snow"],
      ["radar-ice", "#c4b5fd", "ice"]
    ].forEach(function (item) {
      if (map.hasImage(item[0])) return;
      var size = 36;
      var canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      var ctx = canvas.getContext("2d");
      ctx.fillStyle = item[1];
      ctx.strokeStyle = "rgba(255,255,255,.95)";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(11, 15, 6, Math.PI, 0);
      ctx.arc(18, 12, 8, Math.PI, 0);
      ctx.arc(26, 16, 5.5, Math.PI, 0);
      ctx.lineTo(27, 21);
      ctx.lineTo(7, 21);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (item[2] === "snow" || item[2] === "ice") {
        ctx.fillStyle = "#ffffff";
        [10, 17, 24].forEach(function (x) {
          ctx.beginPath();
          ctx.arc(x, 27, item[2] === "ice" ? 2.1 : 1.8, 0, Math.PI * 2);
          ctx.fill();
        });
      } else {
        ctx.strokeStyle = item[1];
        ctx.lineWidth = 2.2;
        ctx.lineCap = "round";
        [10, 17, 24].forEach(function (x) {
          ctx.beginPath();
          ctx.moveTo(x, 24);
          ctx.lineTo(x - 2, 30);
          ctx.stroke();
        });
      }
      map.addImage(item[0], ctx.getImageData(0, 0, size, size));
    });
  }

  function addLayers() {
    addCycloneIcon();
    addSource("warnings");
    addSource("cyclones");
    addSource("extra");
    addSource("river-gauges");
    addSource("city-basics");
    addSource("stations");
    addSource("population");
    addSource("wind");
    addSource("aurora");

    addLayer({
      id: "warn-fill", type: "fill", source: "warnings",
      paint: {
        "fill-color": ["match", ["get", "severity"], "Extreme", "#ef4444", "Severe", "#fb923c", "Moderate", "#facc15", "Minor", "#38bdf8", "#94a3b8"],
        "fill-opacity": 0.16
      }
    }, "flood-fill");
    addLayer({
      id: "warn-line", type: "line", source: "warnings",
      paint: {
        "line-color": ["match", ["get", "severity"], "Extreme", "#ef4444", "Severe", "#fb923c", "Moderate", "#facc15", "Minor", "#38bdf8", "#94a3b8"],
        "line-width": 1.2, "line-opacity": 0.85
      }
    }, "flood-fill");

    addLayer({
      id: "cyc-fill", type: "fill", source: "cyclones",
      filter: ["==", "$type", "Polygon"],
      paint: { "fill-color": "#fb923c", "fill-opacity": 0.10 }
    }, "flood-fill");
    addLayer({
      id: "cyc-line", type: "line", source: "cyclones",
      filter: ["==", "$type", "Polygon"],
      paint: { "line-color": "#fdba74", "line-width": 1, "line-opacity": 0.7 }
    }, "flood-fill");
    addLayer({
      id: "cyc-track", type: "line", source: "cyclones",
      filter: ["==", "$type", "LineString"],
      paint: { "line-color": "#fb923c", "line-width": 1.6, "line-opacity": 0.9, "line-dasharray": [2, 1.4] }
    }, "cyc-point");
    addLayer({
      id: "cyc-point", type: "circle", source: "cyclones",
      filter: ["==", "$type", "Point"],
      paint: { "circle-radius": 5, "circle-color": "#fb923c", "circle-stroke-color": "#fff7ed", "circle-stroke-width": 1 }
    });
    addLayer({
      id: "cyc-eye", type: "symbol", source: "cyclones",
      filter: ["==", "$type", "Point"], minzoom: 1.4,
      layout: {
        "icon-image": "cyclone-eye",
        "icon-size": ["interpolate", ["linear"], ["zoom"], 1, 0.5, 5, 0.75, 9, 1.0],
        "icon-allow-overlap": true,
        "icon-ignore-placement": true
      }
    });
    addLayer({
      id: "cyc-label", type: "symbol", source: "cyclones",
      filter: ["==", "$type", "Point"], minzoom: 1.8,
      layout: { "text-field": ["get", "name"], "text-size": 10, "text-offset": [0, 1.3], "text-anchor": "top", "text-allow-overlap": false },
      paint: { "text-color": "#fed7aa", "text-halo-color": "rgba(2,8,14,.92)", "text-halo-width": 1.1 }
    });

    addLayer({
      id: "extra-fill", type: "fill", source: "extra",
      filter: ["==", "$type", "Polygon"],
      paint: {
        "fill-color": ["match", ["get", "eventtype"], "VO", "#c084fc", "TS", "#22d3ee", "FL", "#38bdf8", "WF", "#ef4444", "#94a3b8"],
        "fill-opacity": 0.12
      }
    }, "flood-fill");
    addLayer({
      id: "extra-point", type: "circle", source: "extra",
      filter: ["==", "$type", "Point"],
      paint: {
        "circle-radius": 4,
        "circle-color": ["match", ["get", "eventtype"], "VO", "#c084fc", "TS", "#22d3ee", "FL", "#38bdf8", "WF", "#ef4444", "#94a3b8"],
        "circle-stroke-color": "#fff", "circle-stroke-width": 0.7
      }
    });

    addLayer({
      id: "river-gauge", type: "circle", source: "river-gauges",
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 2, 6, 5],
        "circle-color": ["match", ["get", "band"], "exceptional", "#ef4444", "notably high", "#fb923c", "high", "#facc15", "normal", "#5eead4", "low", "#38bdf8", "notably low", "#818cf8", "#94a3b8"],
        "circle-stroke-color": "#ecfeff", "circle-stroke-width": 0.7, "circle-opacity": 0.9
      }
    });

    addLayer({
      id: "air-circle", type: "circle", source: "city-basics",
      layout: { visibility: "none" },
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 4, 5, 7],
        "circle-color": ["interpolate", ["linear"], ["coalesce", ["get", "us_aqi"], -1], 0, "#22c55e", 50, "#facc15", 100, "#fb923c", 150, "#ef4444", 200, "#a855f7", 300, "#7f1d1d"],
        "circle-opacity": 0.9, "circle-stroke-color": "#fff", "circle-stroke-width": 0.6
      }
    });
    addLayer({
      id: "heat-circle", type: "circle", source: "city-basics",
      layout: { visibility: "none" },
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 4, 5, 7],
        "circle-color": ["interpolate", ["linear"], ["coalesce", ["get", "apparent_c"], 0], -20, "#38bdf8", 0, "#67e8f9", 15, "#facc15", 25, "#fb923c", 35, "#ef4444", 45, "#7f1d1d"],
        "circle-opacity": 0.88, "circle-stroke-color": "#fff", "circle-stroke-width": 0.55
      }
    });
    addLayer({
      id: "rainacc-cloud", type: "symbol", source: "city-basics",
      filter: [">", ["coalesce", ["get", "rain_24h"], 0], 0],
      layout: {
        visibility: "none",
        "icon-image": "rain-cloud",
        "icon-size": ["interpolate", ["linear"], ["zoom"], 1, 0.5, 5, 0.75, 9, 1.05],
        "icon-allow-overlap": true,
        "icon-ignore-placement": true
      }
    });

    addLayer({
      id: "wind-particles", type: "circle", source: "wind",
      layout: { visibility: "none" },
      paint: { "circle-radius": 2.3, "circle-color": "#dff8ff", "circle-opacity": 0.95 }
    });

    addLayer({
      id: "station-circle", type: "circle", source: "stations",
      layout: { visibility: "none" },
      paint: {
        "circle-radius": 3,
        "circle-color": ["match", ["get", "kind"], "metar", "#fbbf24", "buoy", "#22d3ee", "#e2e8f0"],
        "circle-stroke-color": "#fff", "circle-stroke-width": 0.7
      }
    });
    addLayer({
      id: "station-label", type: "symbol", source: "stations", minzoom: 3.2,
      layout: { visibility: "none", "text-field": ["get", "id"], "text-size": 8, "text-offset": [0, 1.2], "text-anchor": "top", "text-allow-overlap": false },
      paint: { "text-color": "#fef3c7", "text-halo-color": "rgba(2,8,14,.92)", "text-halo-width": 1 }
    });

    addLayer({
      id: "pop-circle", type: "circle", source: "population",
      layout: { visibility: "none" },
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["get", "pop"], 100000, 1.4, 1000000, 3.2, 5000000, 6, 15000000, 9, 30000000, 12],
        "circle-color": "#f8fafc", "circle-opacity": 0.14
      }
    });

    addLayer({
      id: "aurora-fill", type: "fill", source: "aurora",
      paint: { "fill-color": "#a855f7", "fill-opacity": 0.07 }
    }, "flood-fill");
    addLayer({
      id: "aurora-line", type: "line", source: "aurora",
      paint: { "line-color": "#c084fc", "line-width": 1, "line-opacity": 0.55, "line-dasharray": [2, 2] }
    }, "flood-fill");

    ["warn-fill", "cyc-point", "cyc-eye", "extra-point", "river-gauge", "air-circle", "heat-circle", "rainacc-cloud", "station-circle", "pop-circle"].forEach(bindPopup);
    setGroup("air", false);
    setGroup("heat", false);
    setGroup("rainacc", false);
    setGroup("wind", false);
    setGroup("stations", false);
    setGroup("population", false);
  }

  function loadWarnings() {
    return getJSON("data/globe/warnings.json").then(function (data) {
      counts.warnings = (data.features || []).length;
      setData("warnings", { type: "FeatureCollection", features: data.features || [] });
    }).catch(function () { counts.warnings = -1; });
  }

  function loadGdacs() {
    return getJSON("data/globe/gdacs.json").then(function (data) {
      var all = (data.features || []).filter(function (item) { return item.geometry; });
      var cyclones = all.filter(function (item) { return item.properties && item.properties.eventtype === "TC"; });
      var extra = all.filter(function (item) { return item.properties && item.properties.eventtype !== "TC" && item.properties.eventtype !== "WF"; });
      counts.cyclones = new Set(cyclones.map(function (item) { return item.properties.eventid; })).size;
      counts.extra = extra.length;
      var tracks = [];
      var centers = [];
      var byEvent = {};
      cyclones.forEach(function (item) {
        if (!item.geometry || item.geometry.type !== "Polygon") return;
        var id = item.properties.eventid;
        var ring = item.geometry.coordinates[0] || [];
        var sx = 0, sy = 0;
        ring.forEach(function (pt) { sx += pt[0]; sy += pt[1]; });
        if (!ring.length) return;
        centers.push(pointFeature(sy / ring.length, sx / ring.length, {
          eventid: id, name: item.properties.name || "Tropical cyclone",
          headline: item.properties.name || "Tropical cyclone", eventtype: "TC",
          alertlevel: item.properties.alertlevel, country: item.properties.country,
          fromdate: item.properties.fromdate, todate: item.properties.todate,
          severitytext: item.properties.severitytext, url: item.properties.url, source: "GDACS"
        }));
        (byEvent[id] = byEvent[id] || []).push({
          when: item.properties.fromdate || item.properties.todate || "",
          coord: [sx / ring.length, sy / ring.length]
        });
      });
      Object.keys(byEvent).forEach(function (id) {
        var points = byEvent[id].sort(function (a, b) { return a.when.localeCompare(b.when); });
        var coords = [];
        points.forEach(function (point) {
          var last = coords[coords.length - 1];
          if (!last || Math.abs(last[0] - point.coord[0]) + Math.abs(last[1] - point.coord[1]) > 0.05) coords.push(point.coord);
        });
        if (coords.length < 2) return;
        tracks.push({ type: "Feature", geometry: { type: "LineString", coordinates: coords }, properties: { eventid: id, name: points[0].name || "" } });
      });
      setData("cyclones", { type: "FeatureCollection", features: cyclones.concat(tracks, centers) });
      setData("extra", { type: "FeatureCollection", features: extra });
    }).catch(function () { counts.cyclones = -1; counts.extra = -1; });
  }

  function loadRivers() {
    return getJSON("data/rivers.json").then(function (data) {
      var features = (data.rivers || []).concat(data.groundwater || []).filter(function (item) {
        return item.lat != null && (item.lon != null || item.long != null);
      }).map(function (item) {
        return pointFeature(item.lat, item.lon != null ? item.lon : item.long, {
          headline: (item.river || item.name || "River gauge") + " · " + (item.station_label || item.name || ""),
          band: item.band, source: "Environment Agency Hydrology API",
          description: "Latest " + (item.latest && item.latest.value != null ? item.latest.value + " " + (item.unit || "") : "reading not published") + " · " + (item.percentile != null ? "percentile " + item.percentile : "percentile not published"),
          url: "https://environment.data.gov.uk/hydrology"
        });
      });
      counts.rivers = features.length;
      setData("river-gauges", { type: "FeatureCollection", features: features });
    }).catch(function () { counts.rivers = -1; });
  }

  function loadCities() {
    return getJSON("data/globe/cities.json").then(function (data) {
      var features = [];
      windCities = [];
      (data.cities || []).forEach(function (city) {
        if (city.lat == null || city.lon == null) return;
        features.push(pointFeature(city.lat, city.lon, {
          headline: city.name + ", " + city.country, name: city.name, country: city.country,
          temp_c: city.temp_c, apparent_c: city.apparent_c, humidity_pct: city.humidity_pct,
          us_aqi: city.us_aqi, pm2_5: city.pm2_5, rain_1h: city.rain_1h, rain_24h: city.rain_24h,
          wind_kmh: city.wind_kmh, wind_dir: city.wind_dir, gust_kmh: city.gust_kmh,
          lat: city.lat, lon: city.lon, weather_code: city.weather_code,
          source: "Open-Meteo", description: city.condition || ""
        }));
        if (city.wind_kmh != null && city.wind_dir != null) windCities.push(city);
      });
      counts.cities = features.length;
      setData("city-basics", { type: "FeatureCollection", features: features });
      startWind();
    }).catch(function () { counts.cities = -1; });
  }

  function loadStations() {
    return getJSON("data/globe/stations.json").then(function (data) {
      var features = (data.stations || []).filter(function (station) {
        return station.lat != null && station.lon != null;
      }).map(function (station) {
        var detail = station.kind === "buoy"
          ? "Sea " + (station.water_c != null ? station.water_c + "°C" : "unknown") + " · wind " + (station.wind_ms != null ? station.wind_ms + " m/s" : "unknown") + " · waves " + (station.wave_m != null ? station.wave_m + " m" : "unknown")
          : "Dewpoint " + (station.dewpoint_c != null ? station.dewpoint_c + "°C" : "unknown") + " · wind " + (station.wind_kt != null ? station.wind_kt + " kt" : "unknown") + " · " + (station.flight_category || "category unknown");
        return pointFeature(station.lat, station.lon, {
          headline: station.name || station.id, id: station.id, kind: station.kind, source: station.source,
          temp_c: station.temp_c, description: detail, when: station.time_utc
        });
      });
      counts.stations = features.length;
      stationsLoaded = true;
      setData("stations", { type: "FeatureCollection", features: features });
    }).catch(function () { counts.stations = -1; });
  }

  function loadPopulation() {
    return getJSON("data/globe/population.json").then(function (data) {
      population = (data.places || []).filter(function (place) { return place.lat != null && place.lon != null; });
      counts.population = population.length;
      populationLoaded = true;
      setData("population", {
        type: "FeatureCollection",
        features: population.map(function (place) {
          return pointFeature(place.lat, place.lon, { headline: place.name + ", " + place.country, pop: place.pop, source: "GeoNames city population snapshot" });
        })
      });
    }).catch(function () { counts.population = -1; });
  }

  function auroraBands() {
    return getJSON("data/aurora.json").then(function (data) {
      var kp = Number((data.latest_kp || {}).kp);
      var boundary = kp >= 9 ? 44 : kp >= 8 ? 46 : kp >= 7 ? 49 : kp >= 6 ? 51 : kp >= 5 ? 54 : kp >= 4 ? 57 : 59;
      var north = [], south = [];
      for (var lon = -180; lon <= 180; lon += 5) {
        north.push([lon, boundary]);
        south.push([lon, -boundary]);
      }
      north.push([180, 89.5], [-180, 89.5]);
      south.push([180, -89.5], [-180, -89.5]);
      setData("aurora", {
        type: "FeatureCollection",
        features: [
          feature({ type: "Polygon", coordinates: [north] }, { headline: "Aurora oval · north", description: "Rule-of-thumb boundary from Kp " + kp + ". Not a sighting forecast." }),
          feature({ type: "Polygon", coordinates: [south] }, { headline: "Aurora oval · south", description: "Rule-of-thumb boundary from Kp " + kp + ". Not a sighting forecast." })
        ]
      });
    }).catch(function () {});
  }

  function startWind() {
    if (!windCities.length) return;
    windParticles = windCities.map(function (city) {
      return { originLat: city.lat, originLon: city.lon, lat: city.lat, lon: city.lon, dir: city.wind_dir + 180, speed: city.wind_kmh || 10, life: 20 + Math.floor(Math.random() * 40) };
    });
    if (windTimer) return;
    windTimer = setInterval(function () {
      if (!layerVisible("wind")) return;
      windParticles.forEach(function (particle) {
        var rad = particle.dir * Math.PI / 180;
        var step = 0.008 + Math.min(particle.speed, 80) / 5000;
        particle.lat += Math.cos(rad) * step;
        particle.lon += Math.sin(rad) * step / Math.max(0.25, Math.cos(particle.lat * Math.PI / 180));
        particle.life -= 1;
        if (particle.life <= 0 || particle.lat > 89 || particle.lat < -89) {
          particle.lat = particle.originLat;
          particle.lon = particle.originLon;
          particle.life = 20 + Math.floor(Math.random() * 40);
        }
      });
      setData("wind", { type: "FeatureCollection", features: windParticles.map(function (particle) { return pointFeature(particle.lat, particle.lon, {}); }) });
    }, 700);
  }

  function loadAll() {
    Promise.all([loadWarnings(), loadGdacs(), loadRivers(), loadCities(), auroraBands()]).then(updateStatus);
  }

  function updateStatus() {
    var bits = [];
    bits.push(counts.warnings < 0 ? t("warnings") + " " + t("failed") : counts.warnings + " " + t("warnings"));
    bits.push(counts.rivers < 0 ? t("rivers") + " " + t("failed") : counts.rivers + " " + t("rivers"));
    bits.push(counts.cyclones < 0 ? t("cyclones") + " " + t("failed") : counts.cyclones + " " + t("cyclones"));
    bits.push(counts.extra < 0 ? t("extra") + " " + t("failed") : counts.extra + " " + t("extra"));
    bits.push(counts.cities < 0 ? t("cities") + " " + t("failed") : counts.cities + " " + t("cities"));
    if (stationsLoaded) bits.push(counts.stations < 0 ? t("stations") + " " + t("failed") : counts.stations + " " + t("stations"));
    if (populationLoaded) bits.push(counts.population < 0 ? t("population") + " " + t("failed") : counts.population + " " + t("population"));
    if (radarSourceReady) {
      var symbolToggle = document.querySelector('[data-globe-extra="radar-symbols"]');
      if (!symbolToggle || symbolToggle.checked) bits.push(counts.radarSymbols + " radar symbols");
    }
    setStatus(bits.join(" · "));
  }

  function setRadar(index) {
    if (!radarFrames.length) return;
    radarIndex = Math.max(0, Math.min(radarFrames.length - 1, index));
    var frame = radarFrames[radarIndex];
    var url = "https://tilecache.rainviewer.com" + frame.path + "/256/{z}/{x}/{y}/2/1_1.png";
    var source = map.getSource("radar");
    if (source && source.setTiles) source.setTiles([url]);
    var label = document.getElementById("radar-time");
    if (label) label.textContent = new Date(frame.time * 1000).toISOString().slice(11, 16) + " UTC" + (frame.nowcast ? " · " + t("radar_forecast") : "");
    if (map.getSource("radar-symbols")) sampleRadarSymbols();
  }

  function scheduleRadarSample() {
    if (!radarSourceReady) return;
    clearTimeout(radarSampleTimer);
    radarSampleTimer = setTimeout(sampleRadarSymbols, 250);
  }

  function radarFrameUrl(frame, z, x, y) {
    var host = frame.host || "https://tilecache.rainviewer.com";
    return host + frame.path + "/256/" + z + "/" + x + "/" + y + "/2/1_1.png";
  }

  function loadRadarTile(url) {
    if (radarTileCache[url]) return radarTileCache[url];
    radarTileCache[url] = new Promise(function (resolve) {
      var image = new Image();
      image.crossOrigin = "anonymous";
      image.onload = function () {
        var canvas = document.createElement("canvas");
        canvas.width = 256;
        canvas.height = 256;
        var ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(image, 0, 0);
        try {
          resolve(ctx.getImageData(0, 0, 256, 256));
        } catch (error) {
          resolve(null);
        }
      };
      image.onerror = function () { resolve(null); };
      image.src = url;
    });
    return radarTileCache[url];
  }

  function radarLevel(r, g, b, a) {
    if (a < 30) return null;
    if (r > 190 && g < 150) return "heavy";
    if (r > 170 && g > 140) return "moderate";
    if (g > 150 && b < 210) return "moderate";
    return "light";
  }

  function sampleRadarSymbols() {
    var source = map.getSource("radar-symbols");
    if (!source) return;
    var box = document.querySelector('[data-globe-extra="radar-symbols"]');
    if (!box || !box.checked || !radarFrames.length || map.getZoom() < 5.2) {
      source.setData(EMPTY);
      counts.radarSymbols = 0;
      updateStatus();
      return;
    }
    if (radarSymbolsBusy) return;
    var bounds = map.getBounds();
    if (!bounds) return;
    radarSymbolsBusy = true;
    var frame = radarFrames[radarIndex] || radarFrames[radarFrames.length - 1];
    var west = bounds.getWest();
    var east = bounds.getEast();
    var south = bounds.getSouth();
    var north = bounds.getNorth();
    if (east < west) east += 360;
    var z = Math.max(5, Math.min(7, Math.round(map.getZoom())));
    var latStep = 15 / 111.32;
    var lonStep = 15 / (111.32 * Math.max(0.25, Math.cos(((south + north) / 2) * Math.PI / 180)));
    lonStep = Math.min(lonStep, 1);
    var tiles = {};
    for (var lat = south; lat <= north; lat += latStep) {
      for (var lon = west; lon <= east; lon += lonStep) {
        var wrapped = lon > 180 ? lon - 360 : lon;
        var n = Math.pow(2, z);
        var x = (wrapped + 180) / 360 * n;
        var latRad = lat * Math.PI / 180;
        var y = (1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2 * n;
        if (y < 0 || y >= n) continue;
        var tileX = Math.floor(x);
        var tileY = Math.floor(y);
        var key = z + "/" + tileX + "/" + tileY;
        if (!tiles[key]) tiles[key] = { z: z, x: tileX, y: tileY, points: [] };
        tiles[key].points.push({
          lat: lat,
          lon: wrapped,
          px: Math.min(255, Math.floor((x - tileX) * 256)),
          py: Math.min(255, Math.floor((y - tileY) * 256))
        });
      }
    }
    var points = [];
    Promise.all(Object.keys(tiles).map(function (key) {
      var tile = tiles[key];
      return loadRadarTile(radarFrameUrl(frame, tile.z, tile.x, tile.y)).then(function (image) {
        if (!image) return;
        tile.points.forEach(function (point) {
          var index = (point.py * 256 + point.px) * 4;
          var level = radarLevel(image.data[index], image.data[index + 1], image.data[index + 2], image.data[index + 3]);
          if (level) points.push({ lat: point.lat, lon: point.lon, level: level, rank: level === "heavy" ? 0 : level === "moderate" ? 1 : 2 });
        });
      });
    })).then(function () {
      var nearby = [];
      try {
        nearby = map.querySourceFeatures("cities").concat(map.querySourceFeatures("towns")).map(function (f) {
          var p = f.properties || {};
          var c = f.geometry && f.geometry.coordinates;
          if (!c) return null;
          var temp = p.temp != null ? Number(p.temp) : (p.temp_c != null ? Number(p.temp_c) : null);
          return { lon: c[0], lat: c[1], temp: temp, condition: String(p.condition || "").toLowerCase(), key: String(p.condition_key || "") };
        }).filter(function (n) {
          return n && isFinite(n.lat) && isFinite(n.lon);
        });
      } catch (error) {
        nearby = [];
      }
      function blendLevel(point) {
        var best = null;
        var bestKm = 30;
        nearby.forEach(function (n) {
          var dx = (n.lon - point.lon) * Math.cos(point.lat * Math.PI / 180);
          var dy = n.lat - point.lat;
          var km = Math.sqrt(dx * dx + dy * dy) * 111.32;
          if (km < bestKm) {
            bestKm = km;
            best = n;
          }
        });
        if (!best) return point.level;
        if (best.condition.indexOf("freezing") !== -1 || best.key.indexOf("freezing") !== -1) return "ice";
        if (best.condition.indexOf("ice") !== -1 || best.key.indexOf("ice") !== -1) return "ice";
        if (best.condition.indexOf("snow") !== -1 || best.key.indexOf("snow") !== -1) return "snow";
        if (best.temp != null && isFinite(best.temp) && best.temp <= 1) return "snow";
        return point.level;
      }
      points.forEach(function (point) {
        point.level = blendLevel(point);
      });
      points.sort(function (a, b) { return a.rank - b.rank; });
      var kept = [];
      var screen = [];
      for (var i = 0; i < points.length && kept.length < 220; i += 1) {
        var projected = map.project([points[i].lon, points[i].lat]);
        var clash = false;
        for (var j = 0; j < screen.length; j += 1) {
          var dx = projected.x - screen[j].x;
          var dy = projected.y - screen[j].y;
          if (dx * dx + dy * dy < 26 * 26) {
            clash = true;
            break;
          }
        }
        if (clash) continue;
        screen.push(projected);
        kept.push(points[i]);
      }
      source.setData({
        type: "FeatureCollection",
        features: kept.map(function (point) {
          return {
            type: "Feature",
            geometry: { type: "Point", coordinates: [point.lon, point.lat] },
            properties: { level: point.level, rank: point.rank }
          };
        })
      });
      counts.radarSymbols = kept.length;
      radarSymbolsBusy = false;
      updateStatus();
    }).catch(function () {
      counts.radarSymbols = 0;
      radarSymbolsBusy = false;
      updateStatus();
    });
  }

  function refreshRadar() {
    if (!radarSourceReady) return;
    getJSON("https://api.rainviewer.com/public/weather-maps.json").then(function (data) {
      var radar = data.radar || {};
      var frames = (radar.past || []).concat(radar.nowcast || []);
      if (!frames.length) return;
      frames.forEach(function (frame) { frame.host = data.host; });
      frames.nowcastCount = (radar.nowcast || []).length;
      var latest = frames[frames.length - 1];
      var previous = radarFrames[radarFrames.length - 1];
      radarFrames = frames;
      if (!previous || previous.path !== latest.path) {
        radarTileCache = {};
        var source = map.getSource("radar");
        if (source && source.setTiles) {
          source.setTiles([(latest.host || "https://tilecache.rainviewer.com") + latest.path + "/256/{z}/{x}/{y}/2/1_1.png"]);
        }
        var slider = document.getElementById("radar-slider");
        if (slider) {
          slider.max = String(frames.length - 1);
          slider.value = String(frames.length - 1);
        }
      }
      setRadar(frames.length - 1);
    }).catch(function () {});
  }

  function initRadar() {
    if (radarLoading || radarSourceReady) return;
    radarLoading = true;
    getJSON("https://api.rainviewer.com/public/weather-maps.json").then(function (data) {
      var radar = data.radar || {};
      radarFrames = (radar.past || []).concat(radar.nowcast || []);
      if (!radarFrames.length) return;
      radarFrames.forEach(function (frame) { frame.host = data.host; });
      radarFrames.nowcastCount = (radar.nowcast || []).length;
      var first = radarFrames[radarFrames.length - 1];
      var sourceUrl = (first.host || "https://tilecache.rainviewer.com") + first.path + "/256/{z}/{x}/{y}/2/1_1.png";
      map.addSource("radar", { type: "raster", tiles: [sourceUrl], tileSize: 256, attribution: "Radar: RainViewer" });
      map.addLayer({
        id: "radar", type: "raster", source: "radar",
        layout: { visibility: "none" },
        paint: { "raster-opacity": 0.55, "raster-fade-duration": 200 }
      }, "flood-fill");
      addRadarIcons();
      map.addSource("radar-symbols", { type: "geojson", data: EMPTY });
      var radarSymbolsLayer = {
        id: "radar-symbols",
        type: "symbol",
        source: "radar-symbols",
        minzoom: 5.2,
        layout: {
          "icon-image": ["match", ["get", "level"], "heavy", "radar-heavy", "moderate", "radar-moderate", "snow", "radar-snow", "ice", "radar-ice", "radar-light"],
          "icon-size": ["interpolate", ["linear"], ["zoom"], 5.2, 0.42, 8, 0.7, 12, 0.95],
          "icon-allow-overlap": false,
          "icon-ignore-placement": false,
          "symbol-sort-key": ["get", "rank"],
          "visibility": "none"
        },
        paint: { "icon-opacity": 0.9 }
      };
      var before = map.getLayer("quakes") ? "quakes" : (map.getLayer("city-temp") ? "city-temp" : undefined);
      if (before) map.addLayer(radarSymbolsLayer, before);
      else map.addLayer(radarSymbolsLayer);
      radarSourceReady = true;
      radarLoading = false;
      var radarBox = document.querySelector('[data-globe-extra="radar"]');
      if (radarBox && radarBox.checked) map.setLayoutProperty("radar", "visibility", "visible");
      var symbolBox = document.querySelector('[data-globe-extra="radar-symbols"]');
      if (!symbolBox || symbolBox.checked) map.setLayoutProperty("radar-symbols", "visibility", "visible");
      var slider = document.getElementById("radar-slider");
      if (slider) {
        slider.max = String(radarFrames.length - 1);
        slider.value = String(radarFrames.length - 1);
        slider.disabled = false;
        slider.addEventListener("input", function () { setRadar(Number(slider.value)); });
      }
      setRadar(radarFrames.length - 1);
      counts.radar = radarFrames.length;
      var label = document.getElementById("radar-label");
      if (label) label.textContent = t("radar_past");
    }).catch(function () {
      radarLoading = false;
      var label = document.getElementById("radar-label");
      if (label) label.textContent = t("radar_failed");
    });
  }

  function bindControls() {
    document.querySelectorAll("[data-globe-extra]").forEach(function (input) {
      input.addEventListener("change", function () {
        var name = input.getAttribute("data-globe-extra");
        setGroup(name, input.checked);
        if ((name === "radar" || name === "radar-symbols") && !radarSourceReady) initRadar();
        if (name === "radar-symbols") sampleRadarSymbols();
        if (name === "wind") startWind();
        if (name === "stations" && !stationsLoaded) loadStations().then(updateStatus);
        if (name === "population" && !populationLoaded) loadPopulation().then(updateStatus);
      });
    });
  }

  document.addEventListener("xie:language", function (event) {
    applyLanguage((event.detail || {}).code || "en");
  });

  API.onReady(function () {
    map = API.map;
    applyLanguage(initialLanguage());
    addLayers();
    bindControls();
    initRadar();
    var feedsStarted = false;
    function startFeeds() {
      if (feedsStarted) return;
      feedsStarted = true;
      loadAll();
    }
    map.once("idle", startFeeds);
    setTimeout(startFeeds, 3500);
    setInterval(function () { if (feedsStarted) loadAll(); }, 300000);
    map.on("moveend", scheduleRadarSample);
    map.on("zoomend", scheduleRadarSample);
    setInterval(function () { if (radarSourceReady) refreshRadar(); }, 60000);
  });
})();
