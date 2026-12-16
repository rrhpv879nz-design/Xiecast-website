// XieFlight — official airport board delays and cancellations.
(function () {
  "use strict";

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return {"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[ch];
    });
  }

  function label(status) {
    return status === "cancelled" ? "Official: cancelled" : "Official: delayed";
  }

  function when(value) {
    return value ? String(value).slice(11, 16) : "";
  }

  fetch("data/airport-status-summary.json", {cache: "no-store"})
    .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(function (data) {
      var host = document.getElementById("official-disruptions");
      var summary = document.getElementById("official-summary");
      if (!host || !summary) return;
      var rows = (data.flights || []).filter(function (f) {
        return f.status_class === "delayed" || f.status_class === "cancelled";
      }).sort(function (a, b) {
        if (a.status_class !== b.status_class) return a.status_class === "cancelled" ? -1 : 1;
        return String(a.scheduled_local || "").localeCompare(String(b.scheduled_local || ""));
      });
      var cancelled = rows.filter(function (f) { return f.status_class === "cancelled"; }).length;
      var delayed = rows.length - cancelled;
      summary.textContent = rows.length + " official disruption(s): " + cancelled +
        " cancelled, " + delayed + " delayed. Board refresh " +
        esc((data.generated_utc || "").slice(11, 16)) + " UTC.";
      if (!rows.length) {
        host.textContent = "No official delay or cancellation is shown on the connected boards in this refresh.";
        return;
      }
      fetch("data/flight-time-comparison.json", {cache: "no-store"})
        .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
        .then(function (comparison) {
          var s = comparison.summary || {};
          var lead = document.getElementById("official-lead");
          if (!lead) return;
          var matched = s.matched_adsb_alerts || 0;
          var total = s.official_delayed_or_cancelled || rows.length;
          var measured = s.adsb_lead_minutes;
          if (Array.isArray(measured)) measured = measured.length ? measured[0] : null;
          lead.textContent = matched + " of " + total + " official disruption(s) matched an ADS-B alert" +
            (measured == null ? "; no ADS-B lead time measured today." : "; measured ADS-B lead " + measured + " minutes.") +
            " We do not claim to have beaten the airport.";
        })
        .catch(function () {
          var lead = document.getElementById("official-lead");
          if (lead) lead.textContent = "Lead-time comparison did not load.";
        });
      host.innerHTML = rows.map(function (f) {
        var place = f.direction === "A" ? "from " + (f.origin || "—") : "to " + (f.destination || "—");
        var extra = f.terminal ? " · terminal " + esc(f.terminal) : "";
        return "<div class=\"vrow\"><strong>" + esc(f.airport) + " · " + esc(f.flight_id) + "</strong> " +
          "<span class=\"vbadge official_" + esc(f.status_class) + "\">" + esc(label(f.status_class)) + "</span>" +
          "<p class=\"small\">" + esc(f.airline || "") + " " + esc(place) + " · scheduled " +
          esc(when(f.scheduled_local)) + " local" + extra + "</p>" +
          "<p class=\"small\">" + esc(f.status || "") +
          (f.source_url ? " · <a href=\"" + esc(f.source_url) + "\" rel=\"noopener\" target=\"_blank\">Official board source</a>" : "") +
          "</p></div>";
      }).join("");
    })
    .catch(function (err) {
      var host = document.getElementById("official-disruptions");
      var summary = document.getElementById("official-summary");
      if (summary) summary.textContent = "The official board list did not load (" + err.message + ").";
      if (host) host.textContent = "";
    });
})();
