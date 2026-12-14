(function () {
  "use strict";
  var DATA = null;
  var REL = null;
  var TOP = null;
  var topFilter = "all";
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


  function fmtUsd(n) {
    if (n === null || n === undefined || isNaN(n)) return "—";
    if (n >= 1e9) return "$" + (n / 1e9).toFixed(2) + "B";
    if (n >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
    if (n >= 1e3) return "$" + (n / 1e3).toFixed(1) + "K";
    return "$" + Number(n).toFixed(2);
  }

  function fmtFloor(n) {
    if (n === null || n === undefined || isNaN(n)) return "—";
    if (n >= 1000) return "$" + Math.round(n).toLocaleString("en-GB");
    if (n >= 1) return "$" + Number(n).toFixed(2);
    return "$" + Number(n).toFixed(4);
  }

  function fmtPct(n) {
    if (n === null || n === undefined || isNaN(n)) return "—";
    return (n > 0 ? "+" : "") + Number(n).toFixed(1) + "%";
  }

  function pctClass(n) {
    if (n === null || n === undefined || isNaN(n)) return "";
    return n >= 0 ? "pos" : "neg";
  }

  function chainName(c) {
    var names = {
      ethereum: "Ethereum", base: "Base", optimism: "Optimism",
      arbitrum: "Arbitrum", polygon: "Polygon", "binance-smart-chain": "BNB Chain",
      avalanche: "Avalanche", solana: "Solana", "the-open-network": "TON"
    };
    return names[c] || c || "—";
  }

  function shortContract(c) {
    return c && c.length > 12 ? c.slice(0, 6) + "…" + c.slice(-4) : (c || "");
  }

  function makeChart(row) {
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "nfa-top-chart");
    svg.setAttribute("viewBox", "0 0 100 32");
    svg.setAttribute("preserveAspectRatio", "none");
    svg.setAttribute("role", "img");
    var points = (row.chart || []).filter(function (v) { return v !== null && !isNaN(v); });
    var label = row.name + " floor price";
    var shape;
    if (points.length >= 2) {
      var min = Math.min.apply(null, points);
      var max = Math.max.apply(null, points);
      var span = max - min || 1;
      var xy = points.map(function (v, i) {
        return [
          (i / (points.length - 1)) * 100,
          30 - ((v - min) / span) * 28
        ];
      });
      var color = points[points.length - 1] >= points[0] ? "#67e8a5" : "#ff8d8d";
      var start = 0;
      if (row.chart_seeded && xy.length > 2) {
        var ref = document.createElementNS("http://www.w3.org/2000/svg", "line");
        ref.setAttribute("x1", xy[0][0].toFixed(2));
        ref.setAttribute("y1", xy[0][1].toFixed(2));
        ref.setAttribute("x2", xy[1][0].toFixed(2));
        ref.setAttribute("y2", xy[1][1].toFixed(2));
        ref.setAttribute("stroke", color);
        ref.setAttribute("stroke-width", "1.2");
        ref.setAttribute("stroke-dasharray", "2 2");
        ref.setAttribute("opacity", "0.7");
        ref.setAttribute("vector-effect", "non-scaling-stroke");
        svg.appendChild(ref);
        start = 1;
      }
      if (xy.length - start >= 2) {
        shape = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
        shape.setAttribute("points", xy.slice(start).map(function (p) {
          return p[0].toFixed(2) + "," + p[1].toFixed(2);
        }).join(" "));
        shape.setAttribute("fill", "none");
        shape.setAttribute("stroke", color);
        shape.setAttribute("stroke-width", "1.8");
        shape.setAttribute("vector-effect", "non-scaling-stroke");
      }
      if (row.chart_seeded) {
        var dot = document.createElementNS("http://www.w3.org/2000/svg", "circle");
        dot.setAttribute("cx", xy[xy.length - 1][0].toFixed(2));
        dot.setAttribute("cy", xy[xy.length - 1][1].toFixed(2));
        dot.setAttribute("r", "1.6");
        dot.setAttribute("fill", color);
        svg.appendChild(dot);
      }
      label += row.chart_seeded ?
        " dashed 24-hour reference, solid observed five-minute floor" :
        row.chart_source === "nftpricefloor_floor" ?
        " marketplace floor, two-hour history" :
        row.chart_source === "observed_floor" ?
        " observed floor, half-hour points" :
        row.chart_source === "derived_24h" ?
        " now and 24 hours ago, two published points" : " over the last 24 hours";
    } else {
      var vals = [row.change_7d_pct, row.change_14d_pct, row.change_30d_pct];
      var usable = vals.filter(function (v) {
        return v !== null && v !== undefined && !isNaN(v);
      });
      if (!usable.length && row.change_24h_pct !== null && row.change_24h_pct !== undefined &&
          !isNaN(row.change_24h_pct)) {
        vals = [row.change_24h_pct];
        usable = vals;
        label += " 24 hour move";
      } else {
        label += " 7, 14 and 30 day trend bars";
      }
      if (!usable.length) {
        var flat = document.createElementNS("http://www.w3.org/2000/svg", "line");
        flat.setAttribute("x1", "4"); flat.setAttribute("x2", "96");
        flat.setAttribute("y1", "16"); flat.setAttribute("y2", "16");
        flat.setAttribute("stroke", "var(--line)"); flat.setAttribute("stroke-width", "1");
        svg.appendChild(flat);
        var txt = document.createElementNS("http://www.w3.org/2000/svg", "text");
        txt.setAttribute("x", "50"); txt.setAttribute("y", "20");
        txt.setAttribute("text-anchor", "middle");
        txt.setAttribute("font-size", "7"); txt.setAttribute("fill", "var(--muted)");
        txt.textContent = "no chart";
        svg.appendChild(txt);
        label += "; no chart published";
      } else {
        var maxAbs = Math.max.apply(null, usable.map(function (v) {
          return Math.abs(v);
        }).concat([1]));
        usable.forEach(function (v, i) {
          var h = Math.max(2, (Math.abs(v) / maxAbs) * 13);
          var x = usable.length === 1 ? 40 : 8 + i * (84 / (usable.length - 1));
          var bar = document.createElementNS("http://www.w3.org/2000/svg", "rect");
          bar.setAttribute("x", String(x - 10));
          bar.setAttribute("width", "20");
          bar.setAttribute("y", String(v >= 0 ? 16 - h : 16));
          bar.setAttribute("height", String(h));
          bar.setAttribute("fill", v >= 0 ? "#67e8a5" : "#ff8d8d");
          bar.setAttribute("opacity", "0.8");
          svg.appendChild(bar);
        });
      }
    }
    if (shape) svg.appendChild(shape);
    var title = document.createElementNS("http://www.w3.org/2000/svg", "title");
    title.textContent = label;
    svg.appendChild(title);
    return svg;
  }

  function renderTop() {
    var box = $("nfa-top-rows");
    var status = $("nfa-top-status");
    var note = $("nfa-top-note");
    if (!box) return;
    box.innerHTML = "";
    if (!TOP) {
      if (status) status.textContent = "The top-50 file did not load. Nothing is guessed in its place.";
      return;
    }
    var rows = TOP.top || [];
    var popularCount = rows.filter(function (r) { return r.popular; }).length;
    var newCount = rows.filter(function (r) { return r.new_in_list; }).length;
    var when = fmtDateTime(TOP.generated_utc);
    if (status) {
      status.textContent = "Updated " + when.date + " " + when.time + " · " +
        rows.length + " collections · " + popularCount + " popular · " + newCount +
        " new · refreshes every 5 minutes · " + (TOP.source || "CoinGecko");
    }
    document.querySelectorAll("[data-top-filter]").forEach(function (button) {
      var key = button.getAttribute("data-top-filter");
      var count = key === "popular" ? popularCount : key === "new" ? newCount : rows.length;
      button.textContent = button.textContent.replace(/\s*\(\d+\)$/, "") + " (" + count + ")";
      button.setAttribute("aria-pressed", key === topFilter ? "true" : "false");
    });
    var shown = rows.filter(function (r) {
      if (topFilter === "popular") return !!r.popular;
      if (topFilter === "new") return !!r.new_in_list;
      return true;
    });
    if (note) note.textContent = (TOP.chart_note || "") + " " + (TOP.note || "");
    if (!rows.length) {
      box.appendChild(el("p", "nfa-top-empty", "No collection was returned. " +
        "That is an empty result, not a claim that the market is empty."));
      return;
    }
    if (!shown.length) {
      box.appendChild(el("p", "nfa-top-empty",
        topFilter === "new" ? "No collection entered the list since the previous full build." :
        "No collection matches this filter."));
      return;
    }
    shown.forEach(function (r) {
      var row = el("div", "nfa-top-row");
      row.appendChild(el("div", "nfa-top-rank", String(r.rank)));

      var name = el("div", "nfa-top-name");
      var a = el("a", null, r.name || r.id);
      a.href = "https://www.coingecko.com/en/nft/" + encodeURIComponent(r.id);
      a.target = "_blank";
      a.rel = "noopener";
      a.title = r.description || r.name || r.id;
      name.appendChild(a);
      var sub = el("div", "nfa-top-sub", chainName(r.chain) +
        (r.contract ? " · " + shortContract(r.contract) : ""));
      if (r.popular) sub.appendChild(el("span", "nfa-badge popular", "Popular"));
      if (r.new_in_list) sub.appendChild(el("span", "nfa-badge new", "New"));
      name.appendChild(sub);
      row.appendChild(name);

      row.appendChild(el("div", "nfa-top-num nfa-top-floor", fmtFloor(r.floor_usd)));
      var change = el("div", "nfa-top-num nfa-top-24h " + pctClass(r.change_24h_pct),
        fmtPct(r.change_24h_pct));
      row.appendChild(change);
      row.appendChild(el("div", "nfa-top-num nfa-top-vol", fmtUsd(r.volume_24h_usd)));
      row.appendChild(el("div", "nfa-top-num nfa-top-mcap", fmtUsd(r.market_cap_usd)));
      row.appendChild(makeChart(r));
      box.appendChild(row);
    });
  }

  function loadTop() {
    fetch("data/nft-top.json?ts=" + Date.now(), { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (d) { TOP = d; renderTop(); })
      .catch(function () { renderTop(); });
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
    loadTop();
    setInterval(loadTop, 300000);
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

  document.querySelectorAll("[data-top-filter]").forEach(function (button) {
    button.addEventListener("click", function () {
      topFilter = button.getAttribute("data-top-filter") || "all";
      renderTop();
    });
  });

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
