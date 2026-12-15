/* XieCast weather globe: MapLibre globe projection with public hazard feeds. */
(function () {
  "use strict";

  var STYLE = "https://tiles.openfreemap.org/styles/fiord";
  var EMPTY = { type: "FeatureCollection", features: [] };
  var map;
  var container = document.getElementById("xie-globe");
  var statusEl = document.getElementById("globe-status");
  var errorEl = document.getElementById("globe-error");
  var groups = {
    daynight: ["daynight-fill", "sun-glow", "sun-core"],
    flood: ["flood-fill", "flood-line", "flood-point", "river-point"],
    quakes: ["quakes"],
    events: ["events", "event-labels"],
    cities: ["city-temp", "city-labels"],
    rain: ["city-rain"],
    iss: ["iss", "iss-label"]
  };
  var counts = { flood: 0, river: 0, quakes: 0, events: 0, cities: 0, rain: 0 };
  var floodFeatures = [];
  var popup = null;
  var ready = false;
  var readyQueue = [];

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

  function setStatus(message) {
    if (statusEl) statusEl.textContent = message;
  }

  function fail(message) {
    if (errorEl) {
      errorEl.hidden = false;
      errorEl.textContent = message;
    }
    setStatus(message);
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

  function feature(geometry, properties) {
    return { type: "Feature", geometry: geometry, properties: properties };
  }

  function pointFeature(lat, lon, properties) {
    return feature({ type: "Point", coordinates: [Number(lon), Number(lat)] }, properties);
  }

  function layerGroup(name, visible) {
    (groups[name] || []).forEach(function (id) {
      if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
    });
  }

  function popupFor(event) {
    if (!event.features || !event.features.length) return;
    var props = event.features[0].properties || {};
    var title = props.headline || props.title || props.name || props.event || "Map feature";
    var detail = [];
    if (props.source) detail.push(props.source);
    if (props.category) detail.push(props.category);
    if (props.country) detail.push(props.country);
    if (props.area) detail.push(props.area);
    if (props.mag != null) detail.push("M" + Number(props.mag).toFixed(1));
    if (props.temp != null) detail.push(Math.round(Number(props.temp)) + "°C");
    if (props.condition) detail.push(props.condition);
    if (props.rain60 != null && Number(props.rain60) > 0) detail.push(Number(props.rain60).toFixed(1) + " mm next hour");
    if (props.when) detail.push(when(props.when));
    var html = "<strong>" + esc(title) + "</strong>";
    if (detail.length) html += "<br><span style='color:#9db4c4'>" + esc(detail.join(" · ")) + "</span>";
    if (props.description) html += "<br><span style='color:#c7d6e2'>" + esc(String(props.description).slice(0, 240)) + "</span>";
    if (props.url) html += "<br><a href='" + esc(props.url) + "' target='_blank' rel='noopener'>Official source</a>";
    if (popup) popup.remove();
    popup = new maplibregl.Popup({ closeButton: true, offset: 9, maxWidth: "300px" })
      .setLngLat(event.lngLat)
      .setHTML(html)
      .addTo(map);
  }

  function addSources() {
    map.addSource("daynight", { type: "geojson", data: EMPTY });
    map.addSource("sun", { type: "geojson", data: EMPTY });
    map.addSource("flood", { type: "geojson", data: EMPTY });
    map.addSource("quakes", { type: "geojson", data: EMPTY });
    map.addSource("events", { type: "geojson", data: EMPTY });
    map.addSource("cities", { type: "geojson", data: EMPTY });
    map.addSource("iss", { type: "geojson", data: EMPTY });
  }

  function addLayers() {
    map.addLayer({
      id: "daynight-fill", type: "fill", source: "daynight",
      paint: { "fill-color": "#020617", "fill-opacity": 0.55 }
    });
    map.addLayer({
      id: "sun-glow", type: "circle", source: "sun",
      paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 10, 6, 24], "circle-color": "#ffcf5a", "circle-opacity": 0.18, "circle-blur": 1 }
    });
    map.addLayer({
      id: "sun-core", type: "circle", source: "sun",
      paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 3, 6, 6], "circle-color": "#ffe9a8", "circle-stroke-color": "#ffcf5a", "circle-stroke-width": 1 }
    });

    map.addLayer({
      id: "flood-fill", type: "fill", source: "flood",
      filter: ["==", "$type", "Polygon"],
      paint: { "fill-color": "#ff3b4d", "fill-opacity": 0.20 }
    });
    map.addLayer({
      id: "flood-line", type: "line", source: "flood",
      filter: ["==", "$type", "Polygon"],
      paint: { "line-color": "#ff5a6a", "line-width": 1.2, "line-opacity": 0.8 }
    });
    map.addLayer({
      id: "flood-point", type: "circle", source: "flood",
      filter: ["==", "kind", "flood"],
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 2.5, 6, 6],
        "circle-color": "#ff3b4d", "circle-stroke-color": "#ffd1d6", "circle-stroke-width": 0.8,
        "circle-opacity": 0.9
      }
    });
    map.addLayer({
      id: "river-point", type: "circle", source: "flood",
      filter: ["==", "kind", "river"],
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 1.8, 6, 4],
        "circle-color": "#5eead4", "circle-stroke-color": "#ccfbf1", "circle-stroke-width": 0.6,
        "circle-opacity": 0.8
      }
    });

    map.addLayer({
      id: "quakes", type: "circle", source: "quakes",
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["get", "mag"], 2.5, 3, 5, 7, 7, 13],
        "circle-color": ["interpolate", ["linear"], ["get", "mag"], 2.5, "#fbbf24", 5, "#fb923c", 7, "#ef4444"],
        "circle-stroke-color": "#fff7ed", "circle-stroke-width": 0.7, "circle-opacity": 0.78
      }
    });

    map.addLayer({
      id: "events", type: "circle", source: "events",
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 3, 6, 6],
        "circle-color": ["get", "colour"],
        "circle-stroke-color": "#ffffff", "circle-stroke-width": 0.6, "circle-opacity": 0.8
      }
    });
    map.addLayer({
      id: "event-labels", type: "symbol", source: "events", minzoom: 3.2,
      layout: {
        "text-field": ["get", "short"], "text-size": 10, "text-offset": [0, 1.2],
        "text-anchor": "top", "text-allow-overlap": false, "text-optional": true
      },
      paint: { "text-color": "#ffd9a3", "text-halo-color": "rgba(2,8,14,.9)", "text-halo-width": 1.1 }
    });

    map.addLayer({
      id: "city-temp", type: "circle", source: "cities",
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 2.2, 4, 4.5, 8, 6],
        "circle-color": ["interpolate", ["linear"], ["get", "temp"], -20, "#7dd3fc", 0, "#67e8f9", 10, "#facc15", 20, "#fb923c", 30, "#ef4444", 40, "#b91c1c"],
        "circle-stroke-color": "rgba(255,255,255,.55)", "circle-stroke-width": 0.5, "circle-opacity": 0.86
      }
    });
    map.addLayer({
      id: "city-labels", type: "symbol", source: "cities", minzoom: 3.1,
      layout: {
        "text-field": ["get", "name"], "text-size": 9.5, "text-offset": [0, 1.1],
        "text-anchor": "top", "text-allow-overlap": false, "text-optional": true
      },
      paint: { "text-color": "#d8ecf8", "text-halo-color": "rgba(2,8,14,.92)", "text-halo-width": 1 }
    });
    map.addLayer({
      id: "city-rain", type: "circle", source: "cities",
      layout: { visibility: "none" },
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["get", "rain60"], 0, 2, 1, 5, 5, 10, 20, 15],
        "circle-color": "#38bdf8", "circle-opacity": 0.35, "circle-blur": 0.8
      }
    });

    map.addLayer({
      id: "iss", type: "circle", source: "iss",
      paint: { "circle-radius": 4, "circle-color": "#f5d0fe", "circle-stroke-color": "#ffffff", "circle-stroke-width": 1 }
    });
    map.addLayer({
      id: "iss-label", type: "symbol", source: "iss", minzoom: 1.5,
      layout: { "text-field": "ISS", "text-size": 10, "text-offset": [0, 1.3], "text-anchor": "top" },
      paint: { "text-color": "#f5d0fe", "text-halo-color": "rgba(2,8,14,.92)", "text-halo-width": 1.1 }
    });

    ["flood-point", "flood-fill", "flood-line", "quakes", "events", "city-temp", "iss"].forEach(function (id) {
      map.on("click", id, popupFor);
      map.on("mouseenter", id, function () { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", id, function () { map.getCanvas().style.cursor = ""; });
    });
  }

  function nightGeometry(date) {
    var rad = Math.PI / 180;
    var start = new Date(Date.UTC(date.getUTCFullYear(), 0, 0));
    var day = Math.floor((date - start) / 86400000);
    var decl = 23.44 * Math.sin(2 * Math.PI * (day - 81) / 365) * rad;
    if (Math.abs(decl) < 0.02) decl = decl < 0 ? -0.02 : 0.02;
    var subLon = 180 - (date.getUTCHours() + date.getUTCMinutes() / 60) * 15;
    var points = [];
    for (var lon = -180; lon <= 180; lon += 2) {
      var hourAngle = (lon - subLon) * rad;
      var lat = Math.atan(-Math.cos(hourAngle) / Math.tan(decl)) / rad;
      points.push([lon, Math.max(-89.5, Math.min(89.5, lat))]);
    }
    if (decl >= 0) points.push([180, -89.5], [-180, -89.5]);
    else points.push([180, 89.5], [-180, 89.5]);
    return { type: "FeatureCollection", features: [feature({ type: "Polygon", coordinates: [points] }, {})] };
  }

  function updateNight() {
    var now = new Date();
    setData("daynight", nightGeometry(now));
    var rad = Math.PI / 180;
    var start = new Date(Date.UTC(now.getUTCFullYear(), 0, 0));
    var day = Math.floor((now - start) / 86400000);
    var decl = 23.44 * Math.sin(2 * Math.PI * (day - 81) / 365);
    var subLon = 180 - (now.getUTCHours() + now.getUTCMinutes() / 60) * 15;
    setData("sun", { type: "FeatureCollection", features: [pointFeature(decl, subLon, { name: "Sun overhead" })] });
  }

  function loadFlood() {
    return getJSON("data/flood-watch.json").then(function (data) {
      var features = [];
      (data.alerts || []).forEach(function (alert) {
        var geometry = alert.geometry;
        if (!geometry && alert.lat != null && alert.lon != null) geometry = { type: "Point", coordinates: [Number(alert.lon), Number(alert.lat)] };
        if (!geometry) return;
        features.push(feature(geometry, {
          kind: "flood", headline: alert.headline || alert.event, event: alert.event, source: alert.source,
          country: alert.country, area: alert.area, description: alert.description, url: alert.url,
          when: alert.expires, severity: alert.severity
        }));
      });
      (data.river_watch || []).forEach(function (river) {
        features.push(pointFeature(river.lat, river.lon, {
          kind: "river", headline: "River-flow watch", source: "Copernicus GloFAS via Open-Meteo",
          description: "Model peak " + river.peak_m3s + " m³/s; 75th percentile " + river.p75_m3s + " m³/s; ratio ×" + river.ratio + ". Not a flood warning."
        }));
      });
      counts.flood = (data.alerts || []).length;
      counts.river = (data.river_watch || []).length;
      floodFeatures = features;
      setData("flood", { type: "FeatureCollection", features: features });
      return data;
    }).catch(function () {
      counts.flood = -1;
      return null;
    });
  }

  function loadQuakes() {
    return getJSON("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_hour.geojson").then(function (data) {
      var features = (data.features || []).filter(function (item) {
        return item.properties && item.properties.mag != null && Number(item.properties.mag) >= 2.5;
      }).map(function (item) {
        return feature(item.geometry, {
          headline: "M" + Number(item.properties.mag).toFixed(1) + " earthquake",
          mag: item.properties.mag, area: item.properties.place, when: item.properties.time,
          url: item.properties.url, description: item.properties.type
        });
      });
      counts.quakes = features.length;
      setData("quakes", { type: "FeatureCollection", features: features });
    }).catch(function () { counts.quakes = -1; });
  }

  function loadEvents() {
    return getJSON("data/hazard-live.json").then(function (data) {
      var colours = { "Severe Storms": "#fb923c", "Wildfires": "#ef4444", "Volcanoes": "#c084fc", "Floods": "#38bdf8" };
      var features = (data.nasa_events || []).filter(function (event) {
        return event.latitude != null && event.longitude != null;
      }).map(function (event) {
        var category = event.category || "Natural event";
        return pointFeature(event.latitude, event.longitude, {
          headline: event.title, category: category, short: event.title, when: event.date_utc,
          url: event.url, colour: colours[category] || "#fbbf24"
        });
      });
      counts.events = features.length;
      setData("events", { type: "FeatureCollection", features: features });
    }).catch(function () { counts.events = -1; });
  }

  function loadCities() {
    return getJSON("data/weather/city-refresh.json").then(function (data) {
      var features = [];
      counts.rain = 0;
      (data.cities || []).forEach(function (city) {
        if (!city.now || city.lat == null || city.lon == null) return;
        var rain = Number(city.now.next_60m_mm || 0);
        features.push(pointFeature(city.lat, city.lon, {
          headline: city.name + ", " + city.country,
          name: city.name, country: city.country, temp: city.now.temperature_c,
          condition: city.now.condition, rain60: rain, when: city.now.time
        }));
        if (rain > 0) counts.rain += 1;
      });
      counts.cities = features.length;
      setData("cities", { type: "FeatureCollection", features: features });
    }).catch(function () { counts.cities = -1; });
  }

  function loadISS() {
    return getJSON("data/iss.json").then(function (data) {
      if (data.latitude == null || data.longitude == null) return;
      setData("iss", { type: "FeatureCollection", features: [pointFeature(data.latitude, data.longitude, { headline: "International Space Station", when: data.observed_utc, description: "Position only, not a hazard sensor." })] });
    }).catch(function () {});
  }

  function tr(key) {
    var code = window.XIE_GLOBE_LANG || String(document.documentElement.lang || "en").slice(0, 2);
    var packs = window.XIE_GLOBE_I18N || {};
    var pack = packs[code] || packs.en || {};
    return pack[key] || (packs.en || {})[key] || key;
  }

  function refreshStatus() {
    var parts = [];
    parts.push(counts.flood < 0 ? tr("flood") + " " + tr("failed") : counts.flood + " " + tr("flood"));
    parts.push(counts.river + " " + tr("rivers"));
    parts.push(counts.quakes < 0 ? tr("quakes") + " " + tr("failed") : counts.quakes + " " + tr("quakes"));
    parts.push(counts.events < 0 ? tr("events") + " " + tr("failed") : counts.events + " " + tr("events"));
    parts.push(counts.cities < 0 ? tr("cities") + " " + tr("failed") : counts.cities + " " + tr("cities"));
    setStatus(parts.join(" · ") + " · " + new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC");
  }

  function loadAll() {
    setStatus("Loading public feeds…");
    Promise.all([loadFlood(), loadQuakes(), loadEvents(), loadCities(), loadISS()]).then(refreshStatus);
  }

  function bindControls() {
    document.querySelectorAll("[data-globe-layer]").forEach(function (input) {
      input.addEventListener("change", function () {
        layerGroup(input.getAttribute("data-globe-layer"), input.checked);
      });
    });
    var reset = document.querySelector("[data-globe-reset]");
    if (reset) reset.addEventListener("click", function () {
      map.easeTo({ center: [10, 20], zoom: 1.6, pitch: 0, bearing: 0, duration: 900 });
    });
    var floods = document.querySelector("[data-globe-find-floods]");
    if (floods) floods.addEventListener("click", function () {
      var features = floodFeatures;
      var points = [];
      features.forEach(function (item) {
        if (item.properties.kind !== "flood") return;
        var geometry = item.geometry;
        if (!geometry) return;
        if (geometry.type === "Point") points.push(geometry.coordinates);
        else if (geometry.type === "Polygon") points.push(geometry.coordinates[0][0]);
      });
      var box = document.querySelector('[data-globe-layer="flood"]');
      if (box) { box.checked = true; layerGroup("flood", true); }
      if (!points.length) { setStatus("The flood feed has no mapped alerts right now."); return; }
      var minLon = 180, maxLon = -180, minLat = 90, maxLat = -90;
      points.forEach(function (point) {
        minLon = Math.min(minLon, point[0]); maxLon = Math.max(maxLon, point[0]);
        minLat = Math.min(minLat, point[1]); maxLat = Math.max(maxLat, point[1]);
      });
      var span = Math.max(maxLon - minLon, maxLat - minLat);
      var zoom = span > 160 ? 1.4 : span > 80 ? 1.9 : span > 35 ? 2.6 : 3.5;
      map.easeTo({ center: [(minLon + maxLon) / 2, (minLat + maxLat) / 2], zoom: zoom, pitch: 0, duration: 900 });
      setStatus("Showing " + points.length + " mapped flood/rain alerts and " + counts.river + " river points.");
    });
  }

  if (!container) return;
  if (!window.maplibregl) {
    fail("The 3D globe library did not load. Check the network and reload.");
    return;
  }

  window.XIE_GLOBE = {
    map: null,
    onReady: function (fn) { if (ready) fn(); else readyQueue.push(fn); },
    setStatus: setStatus,
    refreshStatus: refreshStatus
  };
  map = new maplibregl.Map({
    container: "xie-globe",
    style: STYLE,
    center: [10, 20],
    zoom: 1.6,
    pitch: 0,
    bearing: 0,
    maxPitch: 40,
    antialias: true,
    attributionControl: true
  });
  window.XIE_GLOBE.map = map;
  map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
  map.addControl(new maplibregl.FullscreenControl(), "top-right");
  map.addControl(new maplibregl.ScaleControl({ maxWidth: 110, unit: "metric" }), "bottom-right");

  map.on("load", function () {
    try {
      map.setProjection({ type: "globe" });
    } catch (error) {
      fail("This browser loaded the map but not the globe projection.");
      return;
    }
    try {
      map.setSky({
        "sky-color": "#04060c", "horizon-color": "#0a2d4e", "fog-color": "#04060c",
        "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.5
      });
    } catch (error) { /* older MapLibre builds do not expose setSky */ }
    addSources();
    addLayers();
    bindControls();
    updateNight();
    setInterval(updateNight, 60000);
    loadAll();
    setInterval(loadAll, 120000);
    ready = true;
    readyQueue.splice(0).forEach(function (fn) { fn(); });
  });

  map.on("error", function (event) {
    if (event && event.error && errorEl) {
      errorEl.hidden = false;
      errorEl.textContent = "Map error: " + event.error.message;
    }
  });

  window.addEventListener("resize", function () { if (map) map.resize(); });
})();
