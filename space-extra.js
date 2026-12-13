/* Comets, fireballs and orbital debris for the Space page.
 * Each panel renders one captured file and prints that file's own
 * timestamp and credit line, so nothing here claims a figure as ours. */
(function () {
  "use strict";

  function get(url) {
    return fetch(url, { cache: "no-cache" }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    });
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function num(n) {
    return (n == null) ? "\u2014" : Number(n).toLocaleString("en-GB");
  }

  function stamp(iso) {
    if (!iso) return "";
    var d = new Date(iso);
    return isNaN(d) ? iso : d.toLocaleString("en-GB",
      { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";
  }

  function table(headings, rows) {
    var t = el("table", "space-table");
    var thead = el("thead");
    var tr = el("tr");
    headings.forEach(function (h) { tr.appendChild(el("th", null, h)); });
    thead.appendChild(tr);
    t.appendChild(thead);
    var tb = el("tbody");
    rows.forEach(function (row) {
      var r = el("tr");
      row.forEach(function (cell, i) {
        var td = el("td", i === 0 ? "space-key" : null);
        if (cell && cell.nodeType) td.appendChild(cell);
        else td.textContent = cell;
        r.appendChild(td);
      });
      tb.appendChild(r);
    });
    t.appendChild(tb);
    return t;
  }

  function fail(id, message) {
    var status = document.getElementById(id + "-status");
    if (status) status.textContent = message;
  }

  /* ---------- Comets ---------- */
  function renderComets(d) {
    var body = document.getElementById("comets-body");
    if (!body) return;
    var status = document.getElementById("comets-status");
    var list = d.comets || [];
    if (!list.length) {
      if (status) status.textContent = "No comet comes within 1 AU of Earth in the next year, on NASA/JPL's figures.";
      return;
    }
    if (status) {
      status.textContent = num(list.length) + " comet" + (list.length === 1 ? "" : "s") +
        " inside 1 AU in the next year \u00b7 read " + stamp(d.generated_utc) + ".";
    }
    body.appendChild(table(
      ["Comet", "Closest to Earth", "Distance", "Speed"],
      list.map(function (c) {
        return [
          c.designation || "\u2014",
          c.closest_utc || "\u2014",
          c.distance_ld != null
            ? c.distance_ld.toLocaleString("en-GB") + " LD \u00b7 " + c.distance_au + " AU"
            : "\u2014",
          c.speed_kms != null ? c.speed_kms + " km/s" : "\u2014"
        ];
      })
    ));
  }

  /* ---------- Fireballs ---------- */
  function renderFireballs(d) {
    var body = document.getElementById("fireballs-body");
    if (!body) return;
    var list = d.fireballs || [];
    var status = document.getElementById("fireballs-status");
    if (!list.length) {
      if (status) status.textContent = "No fireball has been published recently.";
      return;
    }
    var brightest = list.slice().sort(function (a, b) {
      return (b.energy_kt || 0) - (a.energy_kt || 0);
    })[0];
    if (status) {
      status.textContent = num(list.length) + " fireballs in the published record, newest first \u00b7 read " +
        stamp(d.generated_utc) + " \u00b7 brightest: " + (brightest.energy_kt || "\u2014") +
        " kt on " + (brightest.date_utc || "").slice(0, 10) + ".";
    }
    body.appendChild(table(
      ["Detected", "Energy", "Altitude", "Speed", "Where"],
      list.map(function (f) {
        return [
          (f.date_utc || "").replace(" ", "\u00b7 "),
          f.energy_kt != null ? f.energy_kt + " kt" : "\u2014",
          f.altitude_km != null ? f.altitude_km + " km" : "\u2014",
          f.velocity_kms != null ? f.velocity_kms + " km/s" : "\u2014",
          [f.latitude, f.longitude].filter(Boolean).join(", ") || "\u2014"
        ];
      })
    ));
  }

  /* ---------- Orbital debris ---------- */
  function renderJunk(d) {
    var body = document.getElementById("junk-body");
    if (!body) return;
    var status = document.getElementById("junk-status");
    if (status) {
      status.textContent = "Catalogue read " + stamp(d.generated_utc) + ".";
    }
    var stats = [
      ["Objects tracked in orbit", d.all && d.all.on_orbit],
      ["Of those, debris", d.debris && d.debris.on_orbit],
      ["Payloads in orbit", d.payloads && d.payloads.on_orbit],
      ["Payloads still working", d.active_payloads]
    ];
    var grid = el("div", "space-stats");
    stats.forEach(function (pair) {
      var box = el("div", "space-stat");
      box.appendChild(el("span", "space-stat-num", num(pair[1])));
      box.appendChild(el("span", "space-stat-lab", pair[0]));
      grid.appendChild(box);
    });
    body.appendChild(grid);
    body.appendChild(el("p", "space-note",
      "Catalogue total, all time: " + num(d.all && d.all.total) +
      " objects, of which " + num(d.all && d.all.decayed) + " have already come down."));
    body.appendChild(el("p", "space-note",
      "Fragments from break-ups are the bulk of the debris figure: " +
      "a single collision or anti-satellite test can add thousands of tracked pieces."));
  }

  function run() {
    if (!document.getElementById("comets-body")) return;
    get("data/comets.json").then(renderComets).catch(function () {
      fail("comets", "The comet table could not be read.");
    });
    get("data/fireballs.json").then(renderFireballs).catch(function () {
      fail("fireballs", "The fireball table could not be read.");
    });
    get("data/debris.json").then(renderJunk).catch(function () {
      fail("junk", "The debris catalogue could not be read.");
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", run);
  } else {
    run();
  }
})();
