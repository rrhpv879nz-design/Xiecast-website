/* City refresh panel. Data comes from data/weather/city-refresh.json. */
(function () {
  "use strict";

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

  function render(d) {
    var status = document.getElementById("city-refresh-status");
    var body = document.getElementById("city-refresh-body");
    if (!body) return;
    var cities = d.cities || [];
    if (!cities.length) {
      if (status) status.textContent = "The city refresh has no rows.";
      return;
    }
    var c = d.coverage || {};
    if (status) {
      status.textContent = (c.with_forecast || 0) + " of " + (c.selected || cities.length) +
        " cities have a forecast \u00b7 " + (c.without_forecast || 0) +
        " marked no info \u00b7 " + (c.not_in_main_snapshot || 0) +
        " not in the 10,193-place list \u00b7 read " + stamp(d.generated_utc) + ".";
    }
    var table = el("table", "space-table");
    var thead = el("thead");
    var head = el("tr");
    ["City", "Today", "High / low", "Rain", "Gust", "Status"].forEach(function (h) {
      head.appendChild(el("th", null, h));
    });
    thead.appendChild(head);
    table.appendChild(thead);
    var tbody = el("tbody");
    cities.forEach(function (city) {
      var tr = el("tr");
      tr.appendChild(el("td", "space-key", city.name + ", " + city.country));
      if (city.status !== "ok" || !city.days || !city.days.length) {
        tr.appendChild(el("td", null, "\u2014"));
        tr.appendChild(el("td", null, "\u2014"));
        tr.appendChild(el("td", null, "\u2014"));
        tr.appendChild(el("td", null, "\u2014"));
        tr.appendChild(el("td", null, "No forecast returned"));
      } else {
        var day = city.days[0];
        tr.appendChild(el("td", null, day.condition || "\u2014"));
        tr.appendChild(el("td", null, value(day.tmax_c, "\u00b0C") + " / " + value(day.tmin_c, "\u00b0C")));
        tr.appendChild(el("td", null, value(day.rain_mm, " mm") + " \u00b7 " + value(day.rain_probability_pct, "%")));
        tr.appendChild(el("td", null, value(day.gust_kmh, " km/h")));
        tr.appendChild(el("td", null, city.in_main_snapshot ? "Live refresh" : "Live only \u2014 not in the main list"));
      }
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    body.appendChild(table);
  }

  fetch("data/weather/city-refresh.json", { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(render)
    .catch(function (err) {
      var status = document.getElementById("city-refresh-status");
      if (status) status.textContent = "The city refresh could not be read (" + err.message + ").";
    });
})();
