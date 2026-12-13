// Hazards board — relays the official feeds, and says plainly who owns each claim.
(function () {
  "use strict";

  var EQ_URL = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson";
  var EONET_URL = "https://eonet.gsfc.nasa.gov/api/v3/events?status=open&days=7";
  var FLOOD_URL = "https://environment.data.gov.uk/flood-monitoring/id/floods";
  var FLOOD_LEVELS = {
    1: { label: "Severe flood warning", band: "severe", note: "Danger to life. Act now." },
    2: { label: "Flood warning", band: "severe", note: "Flooding is expected. Act now." },
    3: { label: "Flood alert", band: "strong", note: "Flooding is possible. Be prepared." },
    4: { label: "No longer in force", band: "moderate", note: "The warning has been withdrawn." }
  };

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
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

  function fmtClock(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return iso;
    return d.toISOString().slice(11, 16) + " UTC";
  }

  function setStatus(id, text) {
    var box = document.getElementById(id);
    if (box) box.textContent = text;
  }

  function renderQuakes(data) {
    var list = document.getElementById("hz-quakes");
    if (!list) return;
    var features = (data.features || []).filter(function (f) {
      return f.properties && typeof f.properties.mag === "number";
    });
    features.sort(function (a, b) { return b.properties.mag - a.properties.mag; });
    var notable = features.filter(function (f) { return f.properties.mag >= 4.5; });
    var shown = notable.length ? notable : features.slice(0, 12);

    list.innerHTML = "";
    if (!shown.length) {
      list.appendChild(el("p", "cellbox", "No earthquake above magnitude 4.5 in the last 24 hours."));
    }
    shown.slice(0, 25).forEach(function (f) {
      var p = f.properties;
      var row = el("div", "hz-row");
      var mag = el("span", "hz-mag", "M " + p.mag.toFixed(1));
      mag.setAttribute("data-band", p.mag >= 6 ? "severe" : p.mag >= 5 ? "strong" : "moderate");
      row.appendChild(mag);
      var body = el("div", "hz-body");
      body.appendChild(el("p", "cellbox", p.place || "Location not given"));
      var depth = (f.geometry && f.geometry.coordinates) ? f.geometry.coordinates[2] : null;
      var meta = fmtClock(new Date(p.time).toISOString()) + " · " + ageWords(new Date(p.time).toISOString());
      if (depth != null) meta += " · " + Math.round(depth) + " km deep";
      body.appendChild(el("p", "hz-meta cellbox", meta));
      row.appendChild(body);
      if (p.url) {
        var link = el("a", "hz-link", "USGS");
        link.href = p.url;
        link.rel = "noopener";
        row.appendChild(link);
      }
      list.appendChild(row);
    });

    var count = features.length;
    setStatus("hz-quake-status",
      count + " events recorded worldwide in the last 24 hours · " +
      notable.length + " at magnitude 4.5 or above · feed read " +
      fmtClock(new Date().toISOString()) + " · source USGS");
  }

  function renderEvents(data) {
    var list = document.getElementById("hz-events");
    if (!list) return;
    var events = (data.events || []).slice();
    list.innerHTML = "";
    if (!events.length) {
      list.appendChild(el("p", "cellbox", "NASA reports no open natural events in the last seven days."));
    }
    events.slice(0, 40).forEach(function (ev) {
      var cats = (ev.categories || []).map(function (c) { return c.title; }).join(", ");
      var last = ev.geometry && ev.geometry.length ? ev.geometry[ev.geometry.length - 1] : null;
      var row = el("div", "hz-row");
      row.appendChild(el("span", "hz-tag", cats || "event"));
      var body = el("div", "hz-body");
      body.appendChild(el("p", "cellbox", ev.title));
      body.appendChild(el("p", "hz-meta cellbox",
        (last && last.date ? ageWords(last.date) : "date not given")));
      row.appendChild(body);
      if (ev.sources && ev.sources[0] && ev.sources[0].url) {
        var link = el("a", "hz-link", "source");
        link.href = ev.sources[0].url;
        link.rel = "noopener";
        row.appendChild(link);
      }
      list.appendChild(row);
    });
    setStatus("hz-event-status",
      events.length + " open events · feed read " + fmtClock(new Date().toISOString()) +
      " · source NASA EONET");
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
    items.slice(0, 40).forEach(function (f) {
      var lvl = FLOOD_LEVELS[f.severityLevel] || { label: f.severityLevel, band: "moderate", note: "" };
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
      if (f.timeRaised) meta += " · raised " + fmtClock(f.timeRaised) + " (" + ageWords(f.timeRaised) + ")";
      body.appendChild(el("p", "hz-meta cellbox", meta));
      if (f.message) {
        body.appendChild(el("p", "hz-meta cellbox", f.message.slice(0, 260)));
      }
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
    load(FLOOD_URL, renderFloods, function (e) {
      setStatus("hz-flood-status", "The Environment Agency feed did not answer just now (" +
        e.message + "). The list is empty because the read failed, not because the water went away.");
    });
    setTimeout(pollFloods, 60000);
  }

  function load(url, ok, fail) {
    fetch(url, { cache: "no-store" })
      .then(function (r) {
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .then(ok)
      .catch(function (err) { fail(err); });
  }

  load(EQ_URL, renderQuakes, function (e) {
    setStatus("hz-quake-status", "The USGS feed did not answer just now (" + e.message +
      "). Nothing is being hidden — the list is empty because the read failed.");
  });

  pollFloods();

  load(EONET_URL, renderEvents, function (e) {
    setStatus("hz-event-status", "The NASA feed did not answer just now (" + e.message + ").");
  });
})();
