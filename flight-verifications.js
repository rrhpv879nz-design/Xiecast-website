// XieFlight — ADS-B evidence beside the official airport check.
(function () {
  "use strict";

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[ch];
    });
  }

  function label(status) {
    return {
      official_cancelled: "Official: cancelled",
      official_delayed: "Official: delayed",
      official_on_time: "Official: no delay shown",
      unverified: "Not on a connected board"
    }[status] || status;
  }

  fetch("data/flight-verifications.json", {cache: "no-store"})
    .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(function (data) {
      var host = document.getElementById("verification-list");
      if (!host) return;
      var checks = data.checks || [];
      if (!checks.length) {
        host.textContent = "No possible disruptions in the latest refresh.";
        return;
      }
      var counts = data.counts || {};
      host.innerHTML = "<p class=\"small\">" + esc(counts.alerts) + " possible disruption(s). " +
        esc(counts.verified) + " matched an official board; " + esc(counts.unverified) + " not matched. " +
        "Checked " + esc((data.generated_utc || "").slice(11, 16)) + " UTC.</p>" +
        checks.map(function (c) {
          return "<div class=\"vrow\"><strong>" + esc(c.callsign || c.alert_id) + "</strong> " +
            "<span class=\"vbadge " + esc(c.official_status) + "\">" + esc(label(c.official_status)) + "</span>" +
            "<p class=\"small\">" + esc(c.official_label) + "</p>" +
            (c.official_source_url ? "<p class=\"small\"><a href=\"" + esc(c.official_source_url) + "\" rel=\"noopener\" target=\"_blank\">Official board source</a></p>" : "") +
            "</div>";
        }).join("");
    })
    .catch(function (err) {
      var host = document.getElementById("verification-list");
      if (host) host.textContent = "The official check did not load (" + err.message + ").";
    });
})();
