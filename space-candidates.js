/* Public asteroid-candidate watch. Data comes from the MPC NEO Confirmation
 * Page through scripts/capture_space_candidates.py; this file only renders it. */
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
    var status = document.getElementById("candidates-status");
    var body = document.getElementById("candidates-body");
    if (!body) return;
    var rows = d.candidates || [];
    if (!rows.length) {
      if (status) status.textContent = "The MPC candidate list is empty or could not be read.";
      return;
    }
    if (status) {
      status.textContent = rows.length + " public candidates \u00b7 " +
        (d.new_since_last || []).length + " new since the last check \u00b7 read " +
        stamp(d.generated_utc) + ". Not a discovery claim.";
    }
    var table = el("table", "space-table");
    var thead = el("thead");
    var head = el("tr");
    ["Candidate", "NEO prob.", "Nights", "Observed", "Position", "V mag"].forEach(function (h) {
      head.appendChild(el("th", null, h));
    });
    thead.appendChild(head);
    table.appendChild(thead);
    var tbody = el("tbody");
    rows.slice(0, 40).forEach(function (c) {
      var tr = el("tr");
      var name = el("td", "space-key");
      var a = el("a", null, c.designation || c.id || "\u2014");
      a.href = c.source_url || d.source_url;
      a.target = "_blank";
      a.rel = "noopener";
      name.appendChild(a);
      tr.appendChild(name);
      tr.appendChild(el("td", null, c.neo_probability != null ? c.neo_probability + "%" : "\u2014"));
      tr.appendChild(el("td", null, c.nights != null ? String(c.nights) : "\u2014"));
      tr.appendChild(el("td", null, c.observed || "\u2014"));
      tr.appendChild(el("td", null, (c.ra || "\u2014") + " \u00b7 " + (c.declination || "\u2014")));
      tr.appendChild(el("td", null, c.magnitude_v != null ? String(c.magnitude_v) : "\u2014"));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    body.appendChild(table);
  }

  fetch("data/space-candidates.json", { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(render)
    .catch(function (err) {
      var status = document.getElementById("candidates-status");
      if (status) status.textContent = "The public candidate list could not be read (" + err.message + ").";
    });
})();
