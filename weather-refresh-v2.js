/* City refresh panel. Data comes from data/weather/city-refresh.json. */
(function () {
  "use strict";

  var PER_PAGE = 10;
  var region = "High risk";
  var page = 1;
  var data = null;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function stamp(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    return isNaN(d) ? iso : d.toLocaleString("en-GB",
      { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";
  }

  function value(v, suffix) {
    return v == null ? "\u2014" : String(v) + (suffix || "");
  }

  function regionOf(city) {
    if (city.focus === "high") return "High risk";
    var c = city.country || "";
    if (c === "United Kingdom" || c === "Ireland") return "UK & Ireland";
    if (["Thailand", "Vietnam", "Malaysia", "Indonesia", "Philippines", "Singapore"].indexOf(c) >= 0) return "Thailand & nearby";
    if (["China", "Hong Kong", "Macau", "Taiwan"].indexOf(c) >= 0) return "China & Hong Kong";
    if (["Brazil", "Argentina", "Chile", "Peru", "Ecuador", "Colombia", "Bolivia", "Uruguay", "Paraguay", "Venezuela"].indexOf(c) >= 0) return "South America";
    return "Global";
  }

  function sub(text) { return el("div", "city-sub", text); }

  function table(rows) {
    var t = el("table", "space-table");
    var thead = el("thead");
    var head = el("tr");
    ["City", "Now (camera / live)", "Next rain", "High / low", "Gust", "Status"].forEach(function (h) {
      head.appendChild(el("th", null, h));
    });
    thead.appendChild(head);
    t.appendChild(thead);
    var tbody = el("tbody");
    rows.forEach(function (city) {
      var tr = el("tr");
      var cityCell = el("td", "space-key", city.name + ", " + city.country);
      if (city.nasa) {
        cityCell.appendChild(sub("NASA: " + city.nasa.category + " \u00b7 " + city.nasa.distance_km + " km \u00b7 " + city.nasa.title));
      }
      tr.appendChild(cityCell);

      var nowCell = el("td");
      var live = city.now || {};
      if (city.camera && city.camera.label) nowCell.appendChild(el("div", "camera-check", city.camera.label));
      if (live.time) {
        nowCell.appendChild(sub("Live: " + (live.condition || "unknown") + " \u00b7 " +
          value(live.temperature_c, "\u00b0C") + " \u00b7 " + value(live.rain_mm, " mm") +
          " \u00b7 at " + live.time));
      } else {
        nowCell.appendChild(sub("No live reading returned."));
      }
      tr.appendChild(nowCell);

      var rainCell = el("td");
      if (city.days && city.days.length) {
        var day = city.days[0];
        rainCell.appendChild(el("div", null, value(day.rain_mm, " mm") + " \u00b7 " + value(day.rain_probability_pct, "%")));
        rainCell.appendChild(sub("Next 15 min " + value(live.next_15m_mm, " mm") + " \u00b7 60 min " + value(live.next_60m_mm, " mm")));
      } else {
        rainCell.textContent = "\u2014";
      }
      tr.appendChild(rainCell);

      var day = (city.days && city.days[0]) || {};
      tr.appendChild(el("td", null, value(day.tmax_c, "\u00b0C") + " / " + value(day.tmin_c, "\u00b0C")));
      tr.appendChild(el("td", null, value(live.gust_kmh != null ? live.gust_kmh : day.gust_kmh, " km/h")));
      tr.appendChild(el("td", null, city.camera ? "Camera + live" : "Live refresh"));
      tbody.appendChild(tr);
    });
    t.appendChild(tbody);
    return t;
  }

  function draw() {
    var body = document.getElementById("city-refresh-body");
    var pager = document.getElementById("city-refresh-pager");
    if (!body || !pager || !data) return;
    var all = data.cities || [];
    var rows = all.filter(function (c) { return regionOf(c) === region; });
    var pages = Math.max(1, Math.ceil(rows.length / PER_PAGE));
    if (page > pages) page = pages;
    var slice = rows.slice((page - 1) * PER_PAGE, page * PER_PAGE);
    body.innerHTML = "";
    body.appendChild(table(slice));
    pager.innerHTML = "";
    var prev = el("button", null, "Previous");
    prev.type = "button";
    prev.disabled = page === 1;
    prev.onclick = function () { if (page > 1) { page--; draw(); } };
    var next = el("button", null, "Next");
    next.type = "button";
    next.disabled = page === pages;
    next.onclick = function () { if (page < pages) { page++; draw(); } };
    pager.appendChild(prev);
    pager.appendChild(el("span", null, region + " \u00b7 page " + page + " of " + pages + " \u00b7 " + rows.length + " cities, 10 per page"));
    pager.appendChild(next);
  }

  function controls() {
    var box = document.getElementById("city-refresh-controls");
    if (!box || !data) return;
    var regions = ["High risk", "UK & Ireland", "Thailand & nearby", "China & Hong Kong", "South America", "Global"];
    box.innerHTML = "";
    regions.forEach(function (name) {
      var b = el("button", "city-tab" + (name === region ? " active" : ""), name);
      b.type = "button";
      b.onclick = function () { region = name; page = 1; controls(); draw(); };
      box.appendChild(b);
    });
  }

  function render(d) {
    data = d;
    var status = document.getElementById("city-refresh-status");
    var c = d.coverage || {};
    if (status) {
      status.textContent = (c.with_forecast || 0) + " of " + (c.selected || 0) +
        " cities have a forecast \u00b7 " + (c.without_forecast || 0) + " marked no info \u00b7 " +
        (c.with_camera || 0) + " with a camera check \u00b7 " + (c.with_nasa || 0) +
        " with a NASA event within 750 km \u00b7 read " + stamp(d.generated_utc) + ".";
    }
    controls();
    draw();
  }

  fetch("data/weather/city-refresh.json", { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(render)
    .catch(function (err) {
      var status = document.getElementById("city-refresh-status");
      if (status) status.textContent = "The city refresh could not be read (" + err.message + ").";
    });
})();
