/* Greyhound results board.
 *
 * Reads data/sports/greyhounds.json, built by the XIE engine from the open
 * Australian Racing Open Data (ODC-BY 1.0) — Queensland sectionals and
 * Victorian weights. Every figure on this page is measured at the track:
 * the 50 m split, the rail distance, the top speed. Nothing is predicted.
 */

(function () {
  "use strict";

  var DATA = "data/sports/greyhounds.json";
  var state = { data: null, track: "all", date: null };

  function el(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function num(v, digits) {
    return (v === null || v === undefined || isNaN(v)) ? "—" : Number(v).toFixed(digits);
  }

  function renderCoverage(d) {
    var c = d.coverage || {};
    el("gh-coverage").textContent =
      (d.races || []).length + " races · " + (d.dogs || []).length + " greyhounds · " +
      (c.tracks || 0) + " Queensland tracks · " + (c.from || "?") + " to " + (c.to || "?");
    el("gh-credit").innerHTML = "Source: " + esc(d.source || "") +
      " · licence " + esc(d.licence || "") +
      ' · <a href="' + esc(d.credit_link || "#") + '" target="_blank" rel="noopener">' +
      esc(d.credit || "credit") + "</a>";
  }

  function raceDay(races) {
    var days = races.map(function (r) { return r.date; }).sort();
    return days.length ? days[days.length - 1] : null;
  }

  function renderTracks(d) {
    var tracks = {};
    d.races.forEach(function (r) { tracks[r.track] = (tracks[r.track] || 0) + 1; });
    var names = Object.keys(tracks).sort();
    var html = '<button class="gh-chip' + (state.track === "all" ? " is-on" : "") +
      '" data-track="all">All tracks</button>';
    names.forEach(function (t) {
      html += '<button class="gh-chip' + (state.track === t ? " is-on" : "") +
        '" data-track="' + esc(t) + '">' + esc(t.replace(/^q[0-9]?-/, "")) +
        " · " + tracks[t] + "</button>";
    });
    el("gh-tracks").innerHTML = html;
    Array.prototype.forEach.call(el("gh-tracks").querySelectorAll(".gh-chip"), function (b) {
      b.addEventListener("click", function () {
        state.track = b.getAttribute("data-track");
        renderAll();
      });
    });
  }

  function renderRaces(d) {
    var races = d.races.filter(function (r) {
      return state.track === "all" || r.track === state.track;
    });
    var day = state.date || raceDay(races);
    var today = races.filter(function (r) { return r.date === day; });
    el("gh-day").textContent = day ? "Race day " + day + " · " + today.length + " races" : "";

    today.sort(function (a, b) { return String(a.race).localeCompare(String(b.race)); });
    var html = "";
    today.forEach(function (r) {
      var runners = (r.runners || []).slice().sort(function (a, b) {
        return (a.finish || 99) - (b.finish || 99);
      });
      var fastest = 0;
      runners.forEach(function (x) { if (x.speed > fastest) fastest = x.speed; });
      html += '<article class="gh-race"><header><h3>' + esc(r.track.replace(/^q[0-9]?-/, "")) +
        " · " + esc(r.race) + "</h3><span class=\"gh-meta\">" + runners.length + " runners</span></header>";
      html += '<table class="gh-table"><thead><tr><th>Fin</th><th>Box</th><th>Greyhound</th>' +
        "<th>50 m split</th><th>Pos at 50 m</th><th>Rail</th><th>Top speed</th></tr></thead><tbody>";
      runners.forEach(function (x) {
        var isFast = x.speed && x.speed === fastest;
        html += "<tr" + (x.finish === 1 ? ' class="is-winner"' : "") + ">" +
          "<td>" + (x.finish || "—") + "</td>" +
          "<td>" + (x.box != null ? x.box : "—") + "</td>" +
          "<td>" + esc(x.dog) + "</td>" +
          "<td>" + num(x.split, 2) + " s</td>" +
          "<td>" + (x.pos50 != null ? x.pos50 : "—") + "</td>" +
          "<td>" + num(x.rail, 1) + " m</td>" +
          "<td" + (isFast ? ' class="gh-fast"' : "") + ">" + num(x.speed, 1) + " km/h</td></tr>";
      });
      html += "</tbody></table></article>";
    });
    el("gh-races").innerHTML = html || '<p class="hz-meta cellbox">No races on this track in the window.</p>';
  }

  function renderDogs(d) {
    var dogs = (d.dogs || []).slice().sort(function (a, b) {
      return (b.win_pct || 0) - (a.win_pct || 0) || (a.avg_split || 9) - (b.avg_split || 9);
    }).slice(0, 20);
    var html = '<table class="gh-table"><thead><tr><th>Greyhound</th><th>Runs</th><th>Wins</th>' +
      "<th>Win %</th><th>Avg split</th><th>Best split</th><th>Weight</th></tr></thead><tbody>";
    dogs.forEach(function (x) {
      html += "<tr><td>" + esc(x.dog) + "</td><td>" + (x.runs || 0) + "</td><td>" +
        (x.wins || 0) + "</td><td>" + num(x.win_pct, 1) + "</td><td>" +
        num(x.avg_split, 3) + " s</td><td>" + num(x.best_split, 2) + " s</td><td>" +
        (x.weight_kg ? num(x.weight_kg, 1) + " kg" : "—") + "</td></tr>";
    });
    el("gh-dogs").innerHTML = html + "</tbody></table>";
  }

  function renderAll() {
    if (!state.data) return;
    renderTracks(state.data);
    renderRaces(state.data);
    renderDogs(state.data);
  }

  fetch(DATA, { cache: "no-store" })
    .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(function (d) {
      state.data = d;
      renderCoverage(d);
      renderAll();
      el("gh-status").textContent = "Read at " + new Date(d.generated_utc).toUTCString().slice(17, 22) + " UTC";
    })
    .catch(function (e) {
      el("gh-status").textContent = "The snapshot did not load (" + e.message + ").";
    });
})();
