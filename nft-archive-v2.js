(function () {
  "use strict";
  var DATA = null;
  var REL = null;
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

  function fmtDateTime(iso) {
    if (!iso) return { date: "date not published", time: "" };
    var d = new Date(iso);
    if (isNaN(d.getTime())) return { date: "date not published", time: "" };
    return {
      date: d.toLocaleDateString("en-GB", {
        day: "numeric", month: "short", year: "numeric", timeZone: "UTC"
      }),
      time: d.toLocaleTimeString("en-GB", {
        hour: "2-digit", minute: "2-digit", timeZone: "UTC"
      }) + " UTC"
    };
  }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }

  function renderReleases() {
    var box = $("nfa-new-rows");
    var status = $("nfa-new-status");
    if (!box) return;
    box.innerHTML = "";
    if (!REL) {
      if (status) status.textContent = "The daily release file did not load. Nothing is guessed in its place.";
      return;
    }
    var rows = REL.releases || [];
    if (status) {
      status.textContent = "Updated " + fmtDateTime(REL.generated_utc).date + " " +
        fmtDateTime(REL.generated_utc).time + " · last " + (REL.window_hours || 24) +
        " hours · " + rows.length + " contract" + (rows.length === 1 ? "" : "s") +
        " across " + (REL.chains_covered || []).length + " chains. " +
        "Newest first; every time is the chain's own block time.";
    }
    if (!rows.length) {
      box.appendChild(el("p", "cellbox", "No NFT mint was returned for the window. " +
        "That is an empty result, not a claim that nothing was released."));
      return;
    }
    rows.slice(0, 30).forEach(function (r) {
      var row = el("div", "nfa-rel");
      var when = fmtDateTime(r.new_contract ? (r.contract_born_utc || r.first_mint_utc) : r.first_mint_utc);
      var w = el("div", "nfa-rel-when", when.date);
      w.appendChild(el("span", null, when.time + (r.new_contract ? " · born" : "")));
      row.appendChild(w);
      var main = el("div");
      var title = el("div");
      title.appendChild(el("span", "nfa-rel-chain", r.chain_name || r.chain));
      title.appendChild(el("span", "nfa-rel-name", r.name || "Unnamed contract"));
      var badge = el("span", "nfa-badge" + (r.new_contract ? " new" : ""),
        r.new_contract ? "new contract" : "new mint");
      title.appendChild(badge);
      main.appendChild(title);
      main.appendChild(el("p", "nfa-rel-desc", r.description || "No description published."));
      row.appendChild(main);
      var count = el("div", "nfa-rel-count",
        (r.mints_24h || 0) + " mint" + (r.mints_24h === 1 ? "" : "s") + " · " +
        (r.standard || "NFT"));
      var link = el("a", "nfa-mono", shortAddr(r.contract));
      link.href = r.source_url || "#";
      link.target = "_blank";
      link.rel = "noopener";
      count.appendChild(document.createElement("br"));
      count.appendChild(link);
      row.appendChild(count);
      box.appendChild(row);
    });
    if (rows.length > 30) {
      box.appendChild(el("p", "nfa-status", "Showing the latest 30 of " + rows.length +
        " contracts. The data file keeps the full list."));
    }
    if (REL.note) box.appendChild(el("p", "nfa-desc", REL.note));
    if ((REL.history || []).length) {
      var hist = document.createElement("details");
      hist.className = "nfa-history";
      hist.appendChild(el("summary", null, "Previous days — kept in this file"));
      REL.history.forEach(function (h) {
        hist.appendChild(el("p", "nfa-desc", h.date_utc + " · " +
          (h.releases || []).length + " contracts"));
      });
      box.appendChild(hist);
    }
  }

  function renderUpcoming() {
    var box = $("nfa-watch-rows");
    var status = $("nfa-watch-status");
    if (!box || !REL) return;
    box.innerHTML = "";
    var rows = REL.upcoming || [];
    if (status) {
      status.textContent = rows.length + " watchlist entr" + (rows.length === 1 ? "y" : "ies") +
        ". Dates print only where the project published one; cadence is shown otherwise.";
    }
    if (!rows.length) {
      box.appendChild(el("p", "cellbox", "No upcoming entry is verified in this build."));
      return;
    }
    rows.forEach(function (r) {
      var row = el("div", "nfa-watch");
      row.appendChild(el("div", "nfa-rel-when", r.date_utc || "date not published"));
      var main = el("div");
      main.appendChild(el("span", "nfa-rel-chain", r.chain || ""));
      main.appendChild(el("span", "nfa-rel-name", r.name || "Unnamed event"));
      main.appendChild(el("p", "nfa-rel-desc", r.description || ""));
      row.appendChild(main);
      var side = el("div", "nfa-rel-count", (r.cadence || "watchlist") + " · " +
        (r.time_utc || "time not published"));
      if (r.source_url) {
        var link = el("a", "nfa-mono", "source");
        link.href = r.source_url;
        link.target = "_blank";
        link.rel = "noopener";
        side.appendChild(document.createElement("br"));
        side.appendChild(link);
      }
      row.appendChild(side);
      box.appendChild(row);
    });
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
      if (c.description) name.appendChild(el("p", "nfa-desc", c.description));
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
    fetch("data/nft-releases.json", { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (d) {
        REL = d;
        renderReleases();
        renderUpcoming();
      })
      .catch(function () {
        renderReleases();
        var s = $("nfa-watch-status");
        if (s) s.textContent = "The daily release file did not load. Nothing is guessed in its place.";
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
