/* Model scorecards. The file is written by the daily run from the backtest
 * reports, so the page shows the last measured numbers rather than a claim. */
(function () {
  "use strict";

  function el(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  fetch("data/sports/model-scorecards.json", { cache: "no-store" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(function (data) {
      el("models-stamp").textContent = "Last measured " +
        data.generated_utc.replace("T", " ").replace("Z", " UTC") +
        ". " + (data.note || "");

      var html = "";
      (data.cards || []).forEach(function (card) {
        html += '<section class="panel xs-panel"><h2>' + esc(card.title) + "</h2>" +
          '<p class="cellbox">' + esc(card.question) + "</p>" +
          '<p class="iss-big">' + esc(card.headline) + "</p>" +
          '<table class="gh-table"><thead><tr><th>Measure</th><th>Value</th></tr></thead><tbody>';
        (card.metrics || []).forEach(function (m) {
          var shown = m.value;
          if (shown != null && /win/i.test(m.name) && Number(shown) <= 100) { shown = Number(shown) + "%"; }
          html += "<tr><td>" + esc(m.name) + "</td><td>" + (shown == null ? "—" : esc(shown)) + "</td></tr>";
        });
        html += "</tbody></table>" +
          '<p class="hz-meta">' + esc(card.split) + " · " + Number(card.rows).toLocaleString() +
          " rows</p>" +
          '<p class="cellbox"><strong>' + esc(card.verdict) + "</strong></p></section>";
      });
      el("models-cards").innerHTML = html;
    })
    .catch(function () {
      el("models-stamp").textContent = "The scorecards did not load.";
    });
})();
