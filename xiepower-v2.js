(function () {
  var rowsEl = document.getElementById("xp-rows");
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

  function render(data) {
    lastData = data;
    var c = data.counts || {};
    var updated = data.generated_utc ? when(data.generated_utc, true) : "time not published";
    stampEl.textContent = "Updated " + updated + " · " + (data.status || "status unknown");
    statsEl.innerHTML =
      stat("Active outages", num(c.total)) +
      stat("Unplanned", num(c.unplanned)) +
      stat("Planned", num(c.planned)) +
      stat("Customers reported", num(c.customers_affected));
    noteEl.className = "xp-note" + (data.status === "partial" || data.status === "error" ? " xp-warn" : "");
    noteEl.textContent = (data.coverage || "") + " " + (data.source_note || "");
    if (data.errors && data.errors.length) {
      noteEl.textContent += " Feed warnings: " + data.errors.join("; ");
    }

    var rows = data.outages || [];
    if (!rows.length) {
      rowsEl.innerHTML = '<tr><td colspan="7" class="xp-empty">No active outages in the two feeds right now.</td></tr>';
    } else {
      rowsEl.innerHTML = rows.map(function (o) {
        var type = o.type === "unplanned" ? "Unplanned" : "Planned";
        var location = o.location || "Location not published";
        if (o.postcodes) location += " · " + o.postcodes;
        var mapped = o.lat == null || o.lon == null ? '<small>no map point</small>' : "";
        var message = o.message ? ' title="' + esc(o.message) + '"' : "";
        return "<tr" + message + "><td>" + esc(o.network) + "</td><td><span class=\"xp-pill " + esc(o.type) + "\">" + type + "</span></td><td>" + esc(location) + mapped + "</td><td>" + (o.customers ? num(o.customers) : "—") + "</td><td>" + esc(when(o.started_local)) + "</td><td>" + esc(when(o.estimated_restore_local)) + "</td><td><a href=\"" + esc(o.source_url || "#") + "\" target=\"_blank\" rel=\"noopener\">Open utility map</a></td></tr>";
      }).join("");
    }

    var sources = data.sources || [];
    sourcesEl.innerHTML = sources.map(function (s) {
      return '<div><strong>' + esc(s.name) + "</strong><br>" + esc(s.coverage) + '<br><a href="' + esc(s.url) + '" target="_blank" rel="noopener">Open the utility source</a> · ' + num(s.count) + " active</div>";
    }).join("");
  }

  function load() {
    fetch("data/power/outages.json", { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(render).catch(function (err) {
      if (!lastData) {
        stampEl.textContent = "Feed not reachable";
        rowsEl.innerHTML = '<tr><td colspan="7" class="xp-empty">The outage snapshot could not be read. ' + esc(err.message) + "</td></tr>";
      }
      noteEl.className = "xp-note xp-warn";
      noteEl.textContent = "The page could not read data/power/outages.json. It will try again in 60 seconds.";
    });
  }

  load();
  setInterval(load, 60000);
})();
