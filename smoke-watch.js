/* Smoke screening from data/smoke-watch.json. */
(function () {
  "use strict";

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function stamp(iso) {
    if (!iso) return "\u2014";
    var d = new Date(iso);
    return isNaN(d) ? iso : d.toLocaleString("en-GB",
      { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";
  }

  function satelliteCell(value) {
    var td = el("td");
    if (!value) {
      td.appendChild(el("span", "muted", "No NASA wildfire within 750 km, or the camera has no coordinates."));
      return td;
    }
    var a = el("a", null, value.title || "NASA wildfire event");
    a.href = value.url || "https://eonet.gsfc.nasa.gov/";
    a.target = "_blank";
    a.rel = "noopener";
    td.appendChild(a);
    td.appendChild(el("div", "muted", value.distance_km + " km away · " + stamp(value.date_utc) + " · context only"));
    return td;
  }

  function render(d) {
    var status = document.getElementById("smoke-watch-status");
    var body = document.getElementById("smoke-watch-body");
    if (!body) return;
    var cameras = d.cameras || [];
    if (!cameras.length) {
      if (status) status.textContent = "No smoke screening rows were returned.";
      return;
    }
    var possible = cameras.filter(function (c) { return c.state === "possible smoke"; }).length;
    if (status) {
      status.textContent = cameras.length + " cameras · " + possible + " possible smoke · " +
        (d.answered || 0) + " answered · checked " + stamp(d.generated_utc) + " · no alert sent.";
    }
    var table = el("table", "data-table");
    var thead = el("thead");
    var head = el("tr");
    ["Camera", "Place", "Screening", "NASA wildfire context", "Checked"].forEach(function (h) {
      head.appendChild(el("th", null, h));
    });
    thead.appendChild(head);
    table.appendChild(thead);
    var tbody = el("tbody");
    cameras.forEach(function (c) {
      var tr = el("tr");
      var name = el("td");
      name.appendChild(el("strong", null, c.name || c.id));
      name.appendChild(el("div", "muted", c.network || ""));
      tr.appendChild(name);
      tr.appendChild(el("td", null, c.place || "\u2014"));
      var screen = el("td");
      screen.appendChild(el("strong", null, c.state || "unknown"));
      screen.appendChild(el("div", null, c.text || ""));
      if (c.cue) screen.appendChild(el("div", "muted", c.cue));
      tr.appendChild(screen);
      tr.appendChild(satelliteCell(c.satellite));
      tr.appendChild(el("td", "mono", stamp(c.checked_utc)));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    body.innerHTML = "";
    body.appendChild(table);
  }

  function load() {
    fetch("data/smoke-watch.json", { cache: "no-cache" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (d) {
        render(d);
        var status = document.getElementById("smoke-watch-status");
        if (status) status.textContent += " Auto-refresh every 60 seconds; the camera sample updates every 5 minutes. Not a video feed.";
      })
      .catch(function (err) {
        var status = document.getElementById("smoke-watch-status");
        if (status) status.textContent = "The smoke screening could not be read (" + err.message + ").";
      });
  }

  load();
  setInterval(load, 60000);
})();
