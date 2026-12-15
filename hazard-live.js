/* Live hazard panel: official feeds, checked every 60 seconds in the browser. */
(function () {
  "use strict";
  var REFRESH_MS = 60000;
  var USGS = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_hour.geojson";
  var EONET = "https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=30";
  var ISS = "https://api.wheretheiss.at/v1/satellites/25544";
  var FLOOD_WATCH = "data/flood-watch.json";
  var statusEl = document.getElementById("hazard-live-status");
  var floodStatusEl = document.getElementById("flood-watch-status");
  var body = document.getElementById("hazard-live-body");
  if (!statusEl || !body) return;

  function text(value) {
    return document.createTextNode(value == null ? "" : String(value));
  }

  function el(tag, className, content) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (content != null) node.appendChild(text(content));
    return node;
  }

  function link(href, label) {
    var a = document.createElement("a");
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener";
    a.appendChild(text(label));
    return a;
  }

  function setStatus(value) {
    statusEl.textContent = value;
  }

  function when(value) {
    if (!value) return "time unknown";
    var date = new Date(value);
    if (isNaN(date.getTime())) return String(value);
    return date.toISOString().replace("T", " ").slice(0, 16) + " UTC";
  }

  function row(title, detail, href) {
    var item = el("div", "live-item");
    item.appendChild(el("strong", null, title));
    item.appendChild(el("span", "live-detail", detail));
    if (href) item.appendChild(link(href, "Official source"));
    return item;
  }

  function renderQuakes(payload) {
    var rows = ((payload && payload.features) || []).filter(function (feature) {
      var props = feature.properties || {};
      return props.mag != null && Number(props.mag) >= 2.5;
    }).sort(function (a, b) {
      return Number(b.properties.mag) - Number(a.properties.mag);
    });
    var box = el("div", "live-block");
    box.appendChild(el("h3", null, "Earthquakes · M2.5+, last hour"));
    if (!rows.length) {
      box.appendChild(el("p", "muted", "No M2.5+ earthquake in the last hour. That is not a quiet claim; it only means this screen found none above 2.5."));
      return box;
    }
    rows.slice(0, 3).forEach(function (feature) {
      var props = feature.properties || {};
      var mag = Number(props.mag).toFixed(1);
      box.appendChild(row("M" + mag + " · " + (props.place || "unknown place"), when(props.time), props.url));
    });
    return box;
  }

  function renderEvents(payload) {
    var rows = (payload && payload.events) || [];
    var box = el("div", "live-block");
    box.appendChild(el("h3", null, "NASA natural events · open"));
    if (!rows.length) {
      box.appendChild(el("p", "muted", "No open events returned."));
      return box;
    }
    rows.slice(0, 3).forEach(function (event) {
      var category = (event.categories && event.categories[0] && event.categories[0].title) || "Natural event";
      var geometry = (event.geometry || []);
      var latest = geometry.length ? geometry[geometry.length - 1] : {};
      var source = (event.sources && event.sources[0] && event.sources[0].url) || "https://eonet.gsfc.nasa.gov/";
      box.appendChild(row(event.title || "Untitled event", category + " · " + when(latest.date), source));
    });
    return box;
  }

  function renderISS(payload) {
    var box = el("div", "live-block");
    box.appendChild(el("h3", null, "Space station · context"));
    if (!payload || payload.latitude == null || payload.longitude == null) {
      box.appendChild(el("p", "muted", "The space-station position did not answer."));
      return box;
    }
    var lat = Number(payload.latitude).toFixed(1);
    var lon = Number(payload.longitude).toFixed(1);
    var altitude = payload.altitude == null ? "unknown" : Math.round(payload.altitude) + " km";
    box.appendChild(row(
      "ISS at " + lat + ", " + lon,
      "Altitude " + altitude + " · " + (payload.visibility || "visibility unknown") +
        " · position only, not a hazard sensor",
      "https://spotthestation.nasa.gov/"
    ));
    box.appendChild(el("p", "muted", "The station carries instruments, but this is a position feed. It does not confirm a fire, flood or storm."));
    return box;
  }

  function renderFlood(payload) {
    var box = el("div", "live-block");
    box.appendChild(el("h3", null, "Floods and rain · national feeds"));
    var alerts = (payload && payload.alerts) || [];
    var rivers = (payload && payload.river_watch) || [];
    var sources = (payload && payload.sources) || [];
    if (!alerts.length) {
      box.appendChild(el("p", "muted", "No active flood or rain alert came back from the feeds that answered. That is not a claim that no flood exists."));
    }
    alerts.slice(0, 3).forEach(function (item) {
      var detail = [item.country, item.event, item.area].filter(Boolean).join(" · ");
      box.appendChild(row(item.headline || item.event || "Flood alert", detail + (item.expires ? " · expires " + when(item.expires) : ""), item.url));
    });
    if (rivers.length) {
      var top = rivers.slice(0, 4).map(function (item) {
        return item.lat + "," + item.lon + " ×" + item.ratio;
      }).join(" · ");
      box.appendChild(el("p", "muted", "River-flow model, not a warning: " + top + ". Ratio is the seven-day peak against the model's 75th percentile."));
    }
    var working = sources.filter(function (source) { return source.status === "working"; }).length;
    var manual = sources.filter(function (source) { return source.status !== "working"; }).length;
    box.appendChild(el("p", "muted", working + " sources answered; " + manual + " are manual, blocked or failed. " + ((payload && payload.generated_utc) ? "Checked " + payload.generated_utc + "." : "")));
    return box;
  }

  function getJSON(url) {
    return fetch(url, { cache: "no-store" }).then(function (response) {
      if (!response.ok) throw new Error("HTTP " + response.status);
      return response.json();
    });
  }

  function tick() {
    var started = new Date();
    setStatus("Checking the official feeds…");
    Promise.allSettled([getJSON(USGS), getJSON(EONET), getJSON(ISS), getJSON(FLOOD_WATCH)]).then(function (results) {
      var quakes = results[0].status === "fulfilled" ? results[0].value : null;
      var events = results[1].status === "fulfilled" ? results[1].value : null;
      var iss = results[2].status === "fulfilled" ? results[2].value : null;
      var flood = results[3].status === "fulfilled" ? results[3].value : null;
      body.innerHTML = "";
      if (quakes) body.appendChild(renderQuakes(quakes));
      if (events) body.appendChild(renderEvents(events));
      if (iss) body.appendChild(renderISS(iss));
      if (flood) body.appendChild(renderFlood(flood));
      if (floodStatusEl) {
        floodStatusEl.textContent = flood
          ? "Flood feeds checked " + (flood.generated_utc || "at an unknown time") + " · " + ((flood.alerts || []).length) + " alert(s) · " + ((flood.river_watch || []).length) + " river-watch point(s)"
          : "The flood feed did not answer. Nothing is shown as quiet.";
      }
      if (!quakes && !events && !flood) {
        body.appendChild(el("p", "feed-error", "Neither official feed answered. Nothing is shown as quiet; try again in 60 seconds."));
      }
      var checked = started.toISOString().replace("T", " ").slice(0, 19) + " UTC";
      setStatus("Checked " + checked + " · next check in 60 seconds · official feeds plus ISS context");
    });
  }

  tick();
  setInterval(tick, REFRESH_MS);
  window.addEventListener("online", tick);
})();
