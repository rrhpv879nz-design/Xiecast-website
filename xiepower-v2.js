(function () {
  var countriesEl = document.getElementById("xp-countries");
  var statsEl = document.getElementById("xp-stats");
  var stampEl = document.getElementById("xp-stamp");
  var noteEl = document.getElementById("xp-note");
  var sourcesEl = document.getElementById("xp-sources");
  var lastData = null;

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function num(value) {
    var n = Number(value || 0);
    return n.toLocaleString("en-GB");
  }

  var MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  function when(value, utc) {
    if (!value) return "Not published";
    var text = String(value);
    var m = text.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/);
    if (m) return Number(m[3]) + " " + MONTHS[Number(m[2]) - 1] + " " + m[1] + " " + m[4] + ":" + m[5] + (utc ? " UTC" : "");
    m = text.match(/^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})/);
    if (m) return Number(m[1]) + " " + MONTHS[Number(m[2]) - 1] + " " + m[3] + " " + m[4] + ":" + m[5];
    return text;
  }

  function stat(label, value) {
    return '<div class="xp-stat"><b>' + esc(value) + "</b><span>" + esc(label) + "</span></div>";
  }

  function rowHtml(o) {
    var type = o.type === "unplanned" ? "Unplanned" : "Planned";
    var location = o.location || "Location not published";
    if (o.postcodes) location += " · " + o.postcodes;
    var mapped = o.lat == null || o.lon == null ? '<small>no map point</small>' : "";
    var message = o.message ? ' title="' + esc(o.message) + '"' : "";
    return "<tr" + message + "><td>" + esc(o.network) + "</td><td><span class=\"xp-pill " + esc(o.type) + "\">" + type + "</span></td><td>" + esc(location) + mapped + "</td><td>" + (o.customers != null ? num(o.customers) : "—") + "</td><td>" + esc(when(o.started_local)) + "</td><td>" + esc(when(o.estimated_restore_local)) + "</td><td><a href=\"" + esc(o.source_url || "#") + "\" target=\"_blank\" rel=\"noopener\">Open utility source</a></td></tr>";
  }

  function sourceHtml(s) {
    var count = s.count == null ? "" : " · " + num(s.count) + " active";
    return '<div><strong>' + esc(s.name) + "</strong><br>" + esc(s.coverage || "") + '<br><a href="' + esc(s.url || "#") + '" target="_blank" rel="noopener">Open the utility source</a>' + count + "</div>";
  }

  function countryHtml(c) {
    var head = '<div class="xp-country-head"><h3>' + esc(c.name) + '<span class="xp-country-code">' + esc(c.code) + "</span></h3><div class=\"xp-stamp\">" +
      (c.has_feed ? "Feed checked " + esc(when(c.data_fetched_utc, true)) : "No open feed checked " + esc(when(c.checked_utc, true))) + "</div></div>";
    if (!c.has_feed) {
      return '<section class="xp-country" id="country-' + esc(c.code) + '">' + head +
        '<div class="xp-nofeed"><strong>No open feed.</strong> ' + esc(c.reason || c.coverage || "No public machine-readable feed was verified.") + "</div></section>";
    }
    var counts = c.counts || {};
    var rows = c.outages || [];
    var table;
    if (!rows.length) {
      table = '<div class="xp-empty">No active outages in this feed right now.</div>';
    } else {
      table = '<div class="xp-table-wrap"><table class="xp-table"><thead><tr><th>Network</th><th>Type</th><th>Location</th><th>Customers</th><th>Started (source local)</th><th>Est. restore (source local)</th><th>Source</th></tr></thead><tbody>' +
        rows.map(rowHtml).join("") + "</tbody></table></div>";
    }
    var sourceCards = (c.sources || []).length ? '<div class="xp-source">' + c.sources.map(sourceHtml).join("") + "</div>" : "";
    return '<section class="xp-country" id="country-' + esc(c.code) + '">' + head +
      '<div class="xp-stats">' +
      stat("Active outages", num(counts.total)) +
      stat("Unplanned", num(counts.unplanned)) +
      stat("Planned", num(counts.planned)) +
      stat("Customers reported", num(counts.customers_affected)) +
      "</div>" +
      '<div class="xp-note">' + esc(c.coverage || "") + "</div>" +
      table + sourceCards + "</section>";
  }

  function render(data) {
    lastData = data;
    var c = data.counts || {};
    var updated = data.generated_utc ? when(data.generated_utc, true) : "time not published";
    stampEl.textContent = "Updated " + updated + " · " + (data.status || "status unknown");
    statsEl.innerHTML =
      stat("Active outages", num(c.total_outages)) +
      stat("Unplanned", num(c.unplanned)) +
      stat("Planned", num(c.planned)) +
      stat("Customers reported", num(c.customers_affected));
    noteEl.className = "xp-note" + (data.status === "partial" || data.status === "error" ? " xp-warn" : "");
    noteEl.textContent = (data.coverage || "") + " " + (data.source_note || "");
    if (data.errors && data.errors.length) {
      noteEl.textContent += " Feed warnings: " + data.errors.join("; ");
    }

    var countries = data.countries || [];
    countriesEl.innerHTML = countries.length ? countries.map(countryHtml).join("") : '<div class="xp-empty">No country blocks are published.</div>';

    var sources = data.sources || [];
    sourcesEl.innerHTML = sources.map(function (s) {
      return '<div><strong>' + esc(s.name) + "</strong><br>" + esc(s.coverage) + '<br><a href="' + esc(s.url) + '" target="_blank" rel="noopener">Open the utility source</a> · ' + num(s.count) + " active</div>";
    }).join("");
  }

  function load() {
    fetch("data/power/outages-world.json", { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(render).catch(function (err) {
      if (!lastData) {
        stampEl.textContent = "Feed not reachable";
        countriesEl.innerHTML = '<div class="xp-empty">The world outage snapshot could not be read. ' + esc(err.message) + "</div>";
      }
      noteEl.className = "xp-note xp-warn";
      noteEl.textContent = "The page could not read data/power/outages-world.json. It will try again in 60 seconds.";
    });
  }

  load();
  setInterval(load, 60000);
})();
