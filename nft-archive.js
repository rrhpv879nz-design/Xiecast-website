(function () {
  "use strict";
  var DATA = null;
  var chain = "all";
  var query = "";

  function $(id) { return document.getElementById(id); }

  function shortAddr(a) {
    if (!a || a.length < 12) return a || "—";
    return a.slice(0, 6) + "…" + a.slice(-4);
  }

  function fmtBorn(iso) {
    if (!iso) return "not published";
    var d = new Date(iso);
    if (isNaN(d.getTime())) return "not published";
    return d.toLocaleDateString("en-GB", {
      day: "numeric", month: "short", year: "numeric", timeZone: "UTC"
    });
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }

  function renderChains() {
    var box = $("nfa-chains");
    if (!box || !DATA) return;
    box.innerHTML = "";
    var all = el("button", "nfa-chip", "All chains");
    all.type = "button";
    all.setAttribute("aria-pressed", chain === "all" ? "true" : "false");
    all.addEventListener("click", function () { chain = "all"; renderChains(); renderRows(); });
    box.appendChild(all);
    (DATA.chains || []).forEach(function (c) {
      var b = el("button", "nfa-chip", c.name);
      b.type = "button";
      b.setAttribute("aria-pressed", chain === c.id ? "true" : "false");
      b.title = c.status === "indexed" ? "Indexed" : "Backfill queued";
      b.appendChild(el("small", null, c.status === "indexed" ? "live" : "queued"));
      b.addEventListener("click", function () { chain = c.id; renderChains(); renderRows(); });
      box.appendChild(b);
    });
  }

  function renderRows() {
    var box = $("nfa-rows");
    var count = $("nfa-count");
    if (!box || !DATA) return;
    box.innerHTML = "";
    var q = query.toLowerCase();
    var rows = (DATA.collections || []).filter(function (c) {
      if (chain !== "all" && c.chain !== chain) return false;
      if (!q) return true;
      return (c.name || "").toLowerCase().indexOf(q) !== -1 ||
        (c.contract || "").toLowerCase().indexOf(q) !== -1;
    });
    if (count) count.textContent = rows.length + " collection" + (rows.length === 1 ? "" : "s");
    if (!rows.length) {
      box.appendChild(el("p", "cellbox", "No collection in this seed matches. The backfill adds chains one at a time."));
      return;
    }
    var head = el("div", "nfa-row head");
    head.appendChild(el("span", null, "Collection"));
    head.appendChild(el("span", null, "Chain"));
    head.appendChild(el("span", null, "Born"));
    head.appendChild(el("span", "nfa-standard", "Standard"));
    head.appendChild(el("span", "nfa-supply", "Supply"));
    box.appendChild(head);
    rows.forEach(function (c) {
      var row = el("div", "nfa-row");
      var name = el("div");
      name.appendChild(el("div", "nfa-name", c.name || "Unnamed"));
      var link = el("a", "nfa-mono", shortAddr(c.contract));
      link.href = c.source_url || "#";
      link.target = "_blank";
      link.rel = "noopener";
      link.title = c.contract || "";
      name.appendChild(link);
      row.appendChild(name);
      row.appendChild(el("div", null, c.chain || "—"));
      row.appendChild(el("div", "nfa-born", fmtBorn(c.born_utc)));
      row.appendChild(el("div", "nfa-standard", c.standard || "—"));
      row.appendChild(el("div", "nfa-supply", c.supply ? Number(c.supply).toLocaleString("en-GB") : "—"));
      box.appendChild(row);
    });
  }

  function start() {
    var status = $("nfa-status");
    fetch("data/nft-archive.json", { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (d) {
        DATA = d;
        if (status) status.textContent = "Seed catalogue built " + fmtBorn(d.generated_utc) +
          " · " + (d.collections || []).length + " collections. " +
          "Every row is read from chain data; queued chains are named honestly.";
        var note = $("nfa-note");
        if (note) note.textContent = d.note || "";
        renderChains();
        renderRows();
      })
      .catch(function (e) {
        if (status) status.textContent = "The archive file did not load (" + e.message +
          "). Nothing is shown in its place.";
      });
  }

  var input = $("nfa-search");
  if (input) {
    input.addEventListener("input", function () {
      query = input.value.trim();
      renderRows();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
