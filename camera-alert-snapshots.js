/* Alert-review camera snapshots from data/camera-alert-snapshots.json. */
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

  function render(d) {
    var status = document.getElementById("camera-snapshot-status");
    var body = document.getElementById("camera-snapshot-body");
    if (!body) return;
    var cameras = d.cameras || [];
    if (!cameras.length) {
      if (status) status.textContent = "No camera snapshots were returned.";
      return;
    }
    var answered = cameras.filter(function (c) { return c.state === "ok"; }).length;
    if (status) {
      status.textContent = cameras.length + " snapshots from " + (d.per_network || 0) +
        " per network \u00b7 " + answered + " answered \u00b7 read " + stamp(d.generated_utc) + ".";
    }
    var table = el("table", "space-table");
    var thead = el("thead");
    var head = el("tr");
    ["Camera", "Network", "Place", "State", "Reading", "Cue", "Image"].forEach(function (h) {
      head.appendChild(el("th", null, h));
    });
    thead.appendChild(head);
    table.appendChild(thead);
    var tbody = el("tbody");
    cameras.forEach(function (c) {
      var tr = el("tr");
      tr.appendChild(el("td", "space-key", c.name || c.id));
      tr.appendChild(el("td", null, c.network || "\u2014"));
      tr.appendChild(el("td", null, c.place || "\u2014"));
      tr.appendChild(el("td", null, c.state === "ok" ? (c.band || "measured") : "unavailable"));
      tr.appendChild(el("td", null, c.text || "\u2014"));
      tr.appendChild(el("td", null, c.cue || "\u2014"));
      var link = el("td");
      var a = el("a", null, "Open");
      a.href = c.image_url;
      a.target = "_blank";
      a.rel = "noopener";
      link.appendChild(a);
      tr.appendChild(link);
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    body.appendChild(table);
  }

  fetch("data/camera-alert-snapshots.json", { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(render)
    .catch(function (err) {
      var status = document.getElementById("camera-snapshot-status");
      if (status) status.textContent = "The camera snapshots could not be read (" + err.message + ").";
    });
})();
