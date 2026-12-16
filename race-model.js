/* Runner probability board. Reads the saved pre-race file; never invents a runner. */
(function () {
  "use strict";
  var DATA = "data/sports/race-probabilities.json";

  function el(id) { return document.getElementById(id); }
  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function pct(value) {
    return (value == null || isNaN(value)) ? "—" : (100 * Number(value)).toFixed(1) + "%";
  }
  function num(value, digits) {
    return (value == null || isNaN(value)) ? "—" : Number(value).toFixed(digits);
  }
  function coverageLabel(key) {
    return { ireland_greyhounds: "Ireland greyhounds", uk_greyhounds: "UK greyhounds", uk_horses: "UK horses", ireland_horses: "Ireland horses" }[key] || key;
  }

  function renderCoverage(data) {
    var coverage = data.coverage || {};
    var html = '<table class="gh-table"><thead><tr><th>Code</th><th>Available</th><th>Why</th></tr></thead><tbody>';
    Object.keys(coverage).forEach(function (key) {
      if (key === "horse_archive_rows") return;
      var row = coverage[key] || {};
      html += "<tr><td>" + esc(coverageLabel(key)) + "</td><td>" + (row.available ? "Yes · " + (row.races || 0) + " races · " + (row.runners || 0) + " runners" : "No") +
        "</td><td>" + esc(row.reason || row.source || "") + "</td></tr>";
    });
    html += "</tbody></table>";
    el("rm-coverage").innerHTML = html;
  }

  function renderModel(data) {
    var model = data.model || {};
    var metrics = model.metrics || {};
    var loss = metrics.log_loss;
    var uniform = metrics.uniform_log_loss;
    el("rm-model").innerHTML =
      "<strong>" + esc(model.type || "model") + "</strong> · target " + esc(model.target || "") +
      "<br>Training: " + (model.training && model.training.races ? model.training.races : "—") +
      " races · test " + (metrics.test_races || "—") + " races · temperature " + esc(model.temperature || 1) +
      "<br>Test log loss: <strong>" + num(loss, 4) + "</strong> against <strong>" + num(uniform, 4) +
      "</strong> for a blind pick. Top-pick win rate: <strong>" + (metrics.top_pick_win_pct == null ? "—" : metrics.top_pick_win_pct + "%") + "</strong>.";
    if (loss != null && uniform != null && loss < uniform) {
      el("rm-honesty").textContent = "On this time-split test the model is ahead of a blind pick on log loss. That is not the same as beating the market. The current cards have no live price, so no market comparison is made here.";
    } else {
      el("rm-honesty").textContent = "On this time-split test the model is not ahead of a blind pick on log loss. Treat it as a baseline, not an edge. Do not use it as a tip.";
    }
  }

  function renderRaces(data) {
    var races = data.races || [];
    if (!races.length) {
      el("rm-races").innerHTML = '<p class="cellbox">No current card with runners is available.</p>';
      return;
    }
    var groups = {};
    races.forEach(function (race) {
      var key = race.date + " · " + race.track;
      (groups[key] = groups[key] || []).push(race);
    });
    var html = "";
    Object.keys(groups).sort().forEach(function (key) {
      html += '<h3 class="hz-meta">' + esc(key) + "</h3>";
      groups[key].sort(function (a, b) { return (a.race_no || 0) - (b.race_no || 0); }).forEach(function (race) {
        html += '<article class="gh-race"><header><h4>Race ' + esc(race.race_no) + " · " + esc(race.grade || "") +
          " · " + esc(race.distance_y || "") + "y</h4><span class=\"gh-meta\">" + (race.market_available ? "market price available" : "no live market price") + "</span></header>";
        html += '<table class="gh-table"><thead><tr><th>Rank</th><th>Trap</th><th>Runner</th><th>Win chance</th><th>Fair odds</th><th>Form</th><th>Pedigree tree</th></tr></thead><tbody>';
        race.runners.forEach(function (runner) {
          var form = runner.form || {};
          var ped = runner.pedigree || {};
          var formText = form.runs ? form.runs + " runs · " + form.wins + " wins · avg pos " + num(form.avg_pos, 2) : "no form";
          var pedText = ped.found ? (ped.verified_parents + " verified parent(s) · " + ped.ancestors + " ancestors") : "not matched";
          html += "<tr><td>" + esc(runner.rank) + "</td><td>" + esc(runner.trap) + "</td><td>" + esc(runner.dog) +
            "</td><td><strong>" + pct(runner.win_prob) + "</strong></td><td>" + num(runner.fair_odds, 2) +
            "</td><td>" + esc(formText) + "</td><td>" + esc(pedText) + "</td></tr>";
        });
        html += "</tbody></table></article>";
      });
    });
    el("rm-races").innerHTML = html;
  }

  fetch(DATA, { cache: "no-store" })
    .then(function (response) { if (!response.ok) throw new Error("HTTP " + response.status); return response.json(); })
    .then(function (data) {
      renderModel(data);
      renderCoverage(data);
      renderRaces(data);
      el("rm-status").textContent = "Built " + (data.generated_utc || "") + " · " + (data.races || []).length + " races. " + (data.note || "");
    })
    .catch(function (error) {
      el("rm-status").textContent = "The runner board did not load (" + error.message + ").";
    });
})();
