// Hazards board — relays the official feeds, puts every event on a map with its
// own coordinates, and says plainly who owns each claim.
(function () {
  "use strict";

  var FLOOD_URL = "https://environment.data.gov.uk/flood-monitoring/id/floods";
  var QUAKE_URL = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson";
  var EONET_URL = "https://eonet.gsfc.nasa.gov/api/v3/events?status=open&days=7";

  var FLOOD_LEVELS = {
    1: { label: "Severe flood warning", band: "severe" },
    2: { label: "Flood warning", band: "severe" },
    3: { label: "Flood alert", band: "strong" },
    4: { label: "No longer in force", band: "moderate" }
  };

  var points = [];
  var map = null;
  var layer = null;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function fmtClock(iso) {
    var d = new Date(iso);
    return isNaN(d) ? iso : d.toISOString().slice(11, 16) + " UTC";
  }

  function ageWords(iso) {
    var then = Date.parse(iso);
    if (!then) return "";
    var mins = Math.max(0, Math.round((Date.now() - then) / 60000));
    if (mins < 60) return mins + " min ago";
    var hours = Math.round(mins / 60);
    if (hours < 48) return hours + (hours === 1 ? " hour ago" : " hours ago");
    return Math.round(hours / 24) + " days ago";
  }

  function coordsText(lat, lon) {
    if (typeof lat !== "number" || typeof lon !== "number") return "";
    var ns = lat >= 0 ? "N" : "S";
    var ew = lon >= 0 ? "E" : "W";
    return Math.abs(lat).toFixed(4) + "° " + ns + ", " +
           Math.abs(lon).toFixed(4) + "° " + ew;
  }

  function osmLink(lat, lon) {
    var a = el("a", "hz-link", "map");
    a.href = "https://www.openstreetmap.org/?mlat=" + lat + "&mlon=" + lon +
             "#map=13/" + lat + "/" + lon;
    a.rel = "noopener";
    return a;
  }

  function setStatus(id, text) {
    var box = document.getElementById(id);
    if (box) box.textContent = text;
  }

  function addPoint(p) {
    points.push(p);
  }

  function drawMap() {
    var host = document.getElementById("hz-map");
    if (!host || typeof L === "undefined") return;
    if (!map) {
      map = L.map(host, { worldCopyJump: true, scrollWheelZoom: false })
        .setView([20, 0], 2);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 12,
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
      }).addTo(map);
      layer = L.layerGroup().addTo(map);
    }
    layer.clearLayers();
    var bounds = [];
    points.forEach(function (p) {
      if (typeof p.lat !== "number" || typeof p.lon !== "number") return;
      var colour = p.kind === "flood" ? "#4aa3ff"
        : p.kind === "quake" ? "#ff6b5a" : "#ffb224";
      var marker = L.circleMarker([p.lat, p.lon], {
        radius: p.kind === "quake" ? Math.max(4, Math.min(14, (p.mag || 4) * 2)) : 6,
        color: colour, weight: 1.5, fillColor: colour, fillOpacity: 0.55
      });
      marker.bindPopup("<strong>" + (p.label || "") + "</strong><br>" +
        (p.detail || "") + "<br>" + coordsText(p.lat, p.lon));
      marker.addTo(layer);
      bounds.push([p.lat, p.lon]);
    });
    var count = document.getElementById("hz-map-count");
    if (count) count.textContent = points.length + " plotted locations";
    if (bounds.length && !map._fit) {
      map.fitBounds(bounds, { padding: [24, 24], maxZoom: 5 });
      map._fit = true;
    }
  }

  // ---- floods -------------------------------------------------------------
  function areaDetail(id) {
    return fetch(id, { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(function (d) {
      var it = Array.isArray(d.items) ? d.items[0] : d.items;
      return it || {};
    });
  }

  function renderFloods(data) {
    var list = document.getElementById("hz-floods");
    if (!list) return;
    var items = (data.items || []).filter(function (f) { return f.severityLevel; });
    items.sort(function (a, b) { return a.severityLevel - b.severityLevel; });
    list.innerHTML = "";

    if (!items.length) {
      list.appendChild(el("p", "cellbox",
        "No flood warnings or alerts in force in England at this moment."));
    }

    var inForce = items.filter(function (f) { return f.severityLevel <= 3; }).slice(0, 12);

    inForce.forEach(function (f) {
      var lvl = FLOOD_LEVELS[f.severityLevel] || { label: f.severityLevel, band: "moderate" };
      var row = el("div", "hz-row");
      var tag = el("span", "hz-mag", "L" + f.severityLevel);
      tag.setAttribute("data-band", lvl.band);
      row.appendChild(tag);

      var body = el("div", "hz-body");
      body.appendChild(el("p", "cellbox", f.description || "Area not named"));
      var area = f.floodArea || {};
      var meta = lvl.label;
      if (area.riverOrSea) meta += " · " + area.riverOrSea;
      if (area.county) meta += " · " + area.county;
      if (f.timeRaised) meta += " · raised " + fmtClock(f.timeRaised) +
        " (" + ageWords(f.timeRaised) + ")";
      body.appendChild(el("p", "hz-meta cellbox", meta));

      var coordLine = el("p", "hz-meta cellbox", "Finding the location…");
      body.appendChild(coordLine);

      if (area["@id"]) {
        areaDetail(area["@id"]).then(function (detail) {
          var lat = Number(detail.lat), lon = Number(detail.long);
          if (!isFinite(lat) || !isFinite(lon)) {
            coordLine.textContent = "No coordinates published for this area.";
            return;
          }
          coordLine.textContent = coordsText(lat, lon);
          coordLine.appendChild(document.createTextNode(" "));
          coordLine.appendChild(osmLink(lat, lon));
          addPoint({
            kind: "flood", lat: lat, lon: lon,
            label: (f.description || "Flood area") + " — level " + f.severityLevel,
            detail: lvl.label
          });
          drawMap();
        }).catch(function () {
          coordLine.textContent = "Coordinates could not be read just now.";
        });
      } else {
        coordLine.textContent = "No coordinates published for this area.";
      }

      if (f.message) body.appendChild(el("p", "hz-meta cellbox", f.message.slice(0, 240)));
      row.appendChild(body);
      if (f["@id"]) {
        var link = el("a", "hz-link", "EA");
        link.href = f["@id"];
        link.rel = "noopener";
        row.appendChild(link);
      }
      list.appendChild(row);
    });

    var counts = { 1: 0, 2: 0, 3: 0 };
    items.forEach(function (f) { if (counts[f.severityLevel] != null) counts[f.severityLevel]++; });
    setStatus("hz-flood-status",
      counts[1] + " severe · " + counts[2] + " warnings · " + counts[3] +
      " alerts in force · checked " + fmtClock(new Date().toISOString()) +
      " · next check in 60 s · source Environment Agency");
  }

  function pollFloods() {
    fetch(FLOOD_URL, { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(renderFloods)
      .catch(function (e) {
        setStatus("hz-flood-status", "The Environment Agency feed did not answer just now (" +
          e.message + "). The list is empty because the read failed, not because the water went away.");
      });
    setTimeout(pollFloods, 60000);
  }

  // ---- earthquakes --------------------------------------------------------
  function renderQuakes(data) {
    var list = document.getElementById("hz-quakes");
    if (!list) return;
    var feats = (data.features || []).filter(function (f) {
      return f.properties && typeof f.properties.mag === "number";
    });
    feats.sort(function (a, b) { return b.properties.mag - a.properties.mag; });
    var big = feats.filter(function (f) { return f.properties.mag >= 4.5; });
    var shown = big.length ? big : feats.slice(0, 12);

    list.innerHTML = "";
    if (!shown.length) list.appendChild(el("p", "cellbox", "No earthquake above magnitude 4.5 in the last 24 hours."));

    shown.slice(0, 25).forEach(function (f) {
      var p = f.properties;
      var c = (f.geometry && f.geometry.coordinates) || [];
      var lon = c[0], lat = c[1], depth = c[2];

      var row = el("div", "hz-row");
      var mag = el("span", "hz-mag", "M " + p.mag.toFixed(1));
      mag.setAttribute("data-band", p.mag >= 6 ? "severe" : p.mag >= 5 ? "strong" : "moderate");
      row.appendChild(mag);

      var body = el("div", "hz-body");
      body.appendChild(el("p", "cellbox", p.place || "Location not given"));
      var meta = fmtClock(new Date(p.time).toISOString()) + " · " +
        ageWords(new Date(p.time).toISOString());
      if (typeof depth === "number") meta += " · " + Math.round(depth) + " km deep";
      body.appendChild(el("p", "hz-meta cellbox", meta));

      if (typeof lat === "number" && typeof lon === "number") {
        var cl = el("p", "hz-meta cellbox", coordsText(lat, lon) + " ");
        cl.appendChild(osmLink(lat, lon));
        body.appendChild(cl);
        addPoint({ kind: "quake", lat: lat, lon: lon, mag: p.mag,
                   label: "M" + p.mag.toFixed(1) + " " + (p.place || ""),
                   detail: (typeof depth === "number" ? Math.round(depth) + " km deep" : "") });
      }
      row.appendChild(body);

      if (p.url) {
        var link = el("a", "hz-link", "USGS");
        link.href = p.url;
        link.rel = "noopener";
        row.appendChild(link);
      }
      list.appendChild(row);
    });

    setStatus("hz-quake-status",
      feats.length + " events worldwide in the last 24 hours · " + big.length +
      " at magnitude 4.5 or above · read " + fmtClock(new Date().toISOString()) +
      " · next check in 60 s · source USGS");
    drawMap();
  }

  // ---- NASA events --------------------------------------------------------
  function eventPoint(ev) {
    var geo = (ev.geometry || []).slice(-1)[0];
    if (!geo || !geo.coordinates) return null;
    var c = geo.coordinates;
    if (typeof c[0] === "number") return { lon: c[0], lat: c[1] };
    if (Array.isArray(c[0]) && typeof c[0][0] === "number") return { lon: c[0][0], lat: c[0][1] };
    return null;
  }

  function renderEvents(data) {
    var list = document.getElementById("hz-events");
    if (!list) return;
    var events = (data.events || []).slice();
    list.innerHTML = "";
    if (!events.length) list.appendChild(el("p", "cellbox", "NASA reports no open natural events in the last seven days."));

    events.slice(0, 40).forEach(function (ev) {
      var cats = (ev.categories || []).map(function (c) { return c.title; }).join(", ");
      var last = (ev.geometry || []).slice(-1)[0];
      var pt = eventPoint(ev);

      var row = el("div", "hz-row");
      row.appendChild(el("span", "hz-tag", cats || "event"));
      var body = el("div", "hz-body");
      body.appendChild(el("p", "cellbox", ev.title));
      body.appendChild(el("p", "hz-meta cellbox",
        last && last.date ? ageWords(last.date) : "date not given"));
      if (pt) {
        var cl = el("p", "hz-meta cellbox", coordsText(pt.lat, pt.lon) + " ");
        cl.appendChild(osmLink(pt.lat, pt.lon));
        body.appendChild(cl);
        addPoint({ kind: "event", lat: pt.lat, lon: pt.lon,
                   label: ev.title, detail: cats });
      }
      row.appendChild(body);
      if (ev.sources && ev.sources[0] && ev.sources[0].url) {
        var link = el("a", "hz-link", "source");
        link.href = ev.sources[0].url;
        link.rel = "noopener";
        row.appendChild(link);
      }
      list.appendChild(row);
    });

    setStatus("hz-event-status", events.length + " open events · read " +
      fmtClock(new Date().toISOString()) + " · next check in 5 min · source NASA EONET");
    drawMap();
  }

  function load(url, ok, fail) {
    fetch(url, { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(ok).catch(fail);
  }

  function pollQuakes() {
    load(QUAKE_URL, renderQuakes, function (e) {
      setStatus("hz-quake-status", "The USGS feed did not answer just now (" + e.message +
        "). The list is empty because the read failed, not because the ground stopped.");
    });
    setTimeout(pollQuakes, 60000);
  }

  function pollEvents() {
    load(EONET_URL, renderEvents, function (e) {
      setStatus("hz-event-status", "The NASA feed did not answer just now (" + e.message + ").");
    });
    setTimeout(pollEvents, 300000);
  }

  pollFloods();
  pollQuakes();
  pollEvents();
})();
