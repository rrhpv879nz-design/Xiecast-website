/* Live hazard panel: official feeds, checked every 60 seconds in the browser. */
(function () {
  "use strict";
  var REFRESH_MS = 60000;
  var USGS = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_hour.geojson";
  var EONET = "https://eonet.gsfc.nasa.gov/api/v3/events?status=open&limit=30";
  var statusEl = document.getElementById("hazard-live-status");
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
    rows.slice(0, 6).forEach(function (feature) {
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
    rows.slice(0, 6).forEach(function (event) {
      var category = (event.categories && event.categories[0] && event.categories[0].title) || "Natural event";
      var geometry = (event.geometry || []);
      var latest = geometry.length ? geometry[geometry.length - 1] : {};
      var source = (event.sources && event.sources[0] && event.sources[0].url) || "https://eonet.gsfc.nasa.gov/";
      box.appendChild(row(event.title || "Untitled event", category + " · " + when(latest.date), source));
    });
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
    Promise.allSettled([getJSON(USGS), getJSON(EONET)]).then(function (results) {
      var quakes = results[0].status === "fulfilled" ? results[0].value : null;
      var events = results[1].status === "fulfilled" ? results[1].value : null;
      body.innerHTML = "";
      if (quakes) body.appendChild(renderQuakes(quakes));
      if (events) body.appendChild(renderEvents(events));
      if (!quakes && !events) {
        body.appendChild(el("p", "feed-error", "Neither official feed answered. Nothing is shown as quiet; try again in 60 seconds."));
      }
      var checked = started.toISOString().replace("T", " ").slice(0, 19) + " UTC";
      setStatus("Checked " + checked + " · next check in 60 seconds · official feeds only");
    });
  }

  tick();
  setInterval(tick, REFRESH_MS);
  window.addEventListener("online", tick);
})();
