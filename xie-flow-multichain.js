/* The on-chain flow table: one explorer for every chain.
 *
 * Reads data/crypto/onchain-flow.json, written by scripts/fetch_onchain_flow.py
 * from the swap events each pool publishes. No vendor, no key.
 *
 * Every row can hand its token to the token explorer on this same page, so a
 * reader can go from "this pool is busy" to "what is this token" without leaving
 * XieCast. The chain explorer is a secondary link, not the only way out.
 */
(function (global) {
  "use strict";

  var FILE = "data/crypto/onchain-flow.json";

  var CHAINS = {
    eth: { name: "Ethereum", explorer: "https://etherscan.io", tool: "ethereum" },
    base: { name: "Base", explorer: "https://basescan.org", tool: "base" },
    optimism: { name: "Optimism", explorer: "https://optimistic.etherscan.io", tool: "optimism" },
    arbitrum: { name: "Arbitrum", explorer: "https://arbiscan.io", tool: "arbitrum" },
    polygon_pos: { name: "Polygon", explorer: "https://polygonscan.com", tool: "polygon" },
    bsc: { name: "BNB Chain", explorer: "https://bscscan.com", tool: "bnbchain" },
    avax: { name: "Avalanche", explorer: "https://snowtrace.io", tool: "avalanche" }
  };

  function chainOf(key) {
    return CHAINS[key] || { name: key || "unknown", explorer: "", tool: "all" };
  }

  function usd(v) {
    if (v === null || v === undefined || !isFinite(v)) return "—";
    var a = Math.abs(v);
    if (a >= 1e9) return "$" + (v / 1e9).toFixed(2) + "B";
    if (a >= 1e6) return "$" + (v / 1e6).toFixed(2) + "M";
    if (a >= 1e3) return "$" + (v / 1e3).toFixed(0) + "k";
    return "$" + v.toFixed(0);
  }

  function shortAddr(a) {
    if (!a || a.length < 12) return a || "";
    return a.slice(0, 6) + "…" + a.slice(-4);
  }

  function ageText(stamp) {
    if (!stamp) return "";
    var then = Date.parse(stamp);
    if (!then) return "";
    var minutes = Math.round((Date.now() - then) / 60000);
    if (minutes < 2) return "read just now";
    if (minutes < 60) return "read " + minutes + " minutes ago";
    return "read " + Math.round(minutes / 60) + " hours ago";
  }

  function readInExplorer(entry) {
    var form = document.getElementById("tx-form");
    var address = document.getElementById("tx-address");
    var chain = document.getElementById("tx-chain");
    if (!form || !address || !chain) return;
    var meta = chainOf(entry.chain);
    chain.value = meta.tool;
    address.value = entry.base_address || entry.token_address || entry.pool;
    form.dispatchEvent(new Event("submit", { cancelable: true, bubbles: true }));
    var panel = document.getElementById("token-explorer");
    if (panel && panel.scrollIntoView) panel.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function cell(tr, text, className) {
    var td = document.createElement("td");
    td.textContent = text;
    if (className) td.className = className;
    tr.appendChild(td);
    return td;
  }

  function row(p) {
    var tr = document.createElement("tr");
    var meta = chainOf(p.chain);

    var coin = cell(tr, p.base || p.label || "?");
    coin.className = "flow-coin";
    if (p.token1 && p.label && String(p.base).toUpperCase() !== String(p.label).toUpperCase()) {
      var pair = document.createElement("span");
      pair.className = "flow-pair";
      pair.textContent = " / " + p.token1;
      coin.appendChild(pair);
    }

    var chainCell = cell(tr, meta.name, "flow-chain");
    chainCell.title = "Chain " + (p.chain || "");

    var traded = cell(tr, p.volume_usd ? usd(p.volume_usd) : "no swaps");
    if (p.volume_usd) traded.title = Math.round(p.volume_usd).toLocaleString() + " US dollars";

    var sides = document.createElement("td");
    if (p.volume_usd && p.buy_sell_imbalance !== null && p.buy_sell_imbalance !== undefined) {
      var pct = Math.round(((p.buy_sell_imbalance + 1) / 2) * 100);
      var bar = document.createElement("span");
      bar.className = "flow-bar";
      bar.title = pct + "% of the dollars were buys";
      var buy = document.createElement("i");
      buy.className = "flow-bar-buy";
      buy.style.width = pct + "%";
      bar.appendChild(buy);
      sides.appendChild(bar);
      var label = document.createElement("span");
      label.className = "flow-side-label";
      label.textContent = pct + "% bought";
      sides.appendChild(label);
    } else {
      sides.textContent = "—";
    }
    tr.appendChild(sides);

    var w = p.whale_swaps || {};
    var whales = cell(tr, "");
    if (w.count) {
      whales.textContent = w.count + " · " + (w.net_usd >= 0 ? "+" : "−") + usd(Math.abs(w.net_usd)).slice(1);
      whales.className = w.net_usd >= 0 ? "flow-up" : "flow-down";
    } else {
      whales.textContent = p.volume_usd ? "none" : "—";
    }

    var conc = p.wallet_concentration || {};
    cell(
      tr,
      conc.top3_share !== null && conc.top3_share !== undefined
        ? Math.round(conc.top3_share * 100) + "%"
        : "—"
    );

    var actions = document.createElement("td");
    actions.className = "flow-actions";
    var read = document.createElement("button");
    read.type = "button";
    read.className = "flow-read";
    read.textContent = "Read";
    read.title = "Read this token in the explorer on this page";
    read.addEventListener("click", function () { readInExplorer(p); });
    actions.appendChild(read);
    if (meta.explorer) {
      var out = document.createElement("a");
      out.href = meta.explorer + "/address/" + p.pool;
      out.target = "_blank";
      out.rel = "noopener";
      out.className = "flow-out";
      out.textContent = "↗";
      out.title = shortAddr(p.pool) + " on " + meta.name;
      actions.appendChild(out);
    }
    tr.appendChild(actions);

    tr.dataset.chain = p.chain || "";
    return tr;
  }

  function chips(host, pools, active, onPick) {
    var bar = document.createElement("div");
    bar.className = "flow-chips";
    var counts = {};
    pools.forEach(function (p) { counts[p.chain || "eth"] = (counts[p.chain || "eth"] || 0) + 1; });
    var order = ["eth", "bsc", "base", "arbitrum", "polygon_pos", "avax", "optimism"];

    var all = document.createElement("button");
    all.type = "button";
    all.className = "flow-chip" + (active === "all" ? " active" : "");
    all.textContent = "All " + pools.length;
    all.addEventListener("click", function () { onPick("all"); });
    bar.appendChild(all);

    order.filter(function (k) { return counts[k]; }).forEach(function (key) {
      var b = document.createElement("button");
      b.type = "button";
      b.className = "flow-chip" + (active === key ? " active" : "");
      b.textContent = chainOf(key).name + " " + counts[key];
      b.addEventListener("click", function () { onPick(key); });
      bar.appendChild(b);
    });
    host.appendChild(bar);
  }

  function render(host, doc, active) {
    var pools = (doc.pools || []).filter(function (p) { return !p.error; });
    pools.sort(function (a, b) { return (b.volume_usd || 0) - (a.volume_usd || 0); });
    var trading = pools.filter(function (p) { return p.volume_usd > 0; }).length;
    var chains = {};
    pools.forEach(function (p) { chains[p.chain || "eth"] = 1; });
    var chainCount = Object.keys(chains).length;

    host.innerHTML = "";

    var h = document.createElement("h3");
    h.textContent = "On-chain flow, last " + (doc.window_hours || 6) + " hours";
    host.appendChild(h);

    var lead = document.createElement("p");
    lead.className = "cellbox";
    lead.textContent =
      pools.length + " pools on " + chainCount + " chains, " + trading + " of them trading in this window · " +
      ageText(doc.generated_at) +
      ". Every figure is read from the swap events the pool itself published, so there is no " +
      "vendor and no data licence to buy. Sorted by dollars traded. Press Read to open the token " +
      "in the explorer on this page.";
    host.appendChild(lead);

    chips(host, pools, active, function (pick) { render(host, doc, pick); });

    var shown = active === "all" ? pools : pools.filter(function (p) { return (p.chain || "eth") === active; });

    var table = document.createElement("table");
    table.className = "flow-table";
    var thead = document.createElement("thead");
    var hr = document.createElement("tr");
    var HEAD = [
      ["Coin", "pool"],
      ["Chain", "chain"],
      ["Traded", "traded"],
      ["Buys vs sells", "buys"],
      ["Large trades", "whales"],
      ["Top 3 wallets", "wallets"],
      ["", "read"]
    ];
    HEAD.forEach(function (pair) {
      var th = document.createElement("th");
      th.textContent = pair[0];
      if (pair[1] && global.XieExplain) global.XieExplain.attach(th, pair[1]);
      hr.appendChild(th);
    });
    thead.appendChild(hr);
    table.appendChild(thead);

    var body = document.createElement("tbody");
    shown.forEach(function (p) { body.appendChild(row(p)); });
    table.appendChild(body);
    host.appendChild(table);

    var note = document.createElement("p");
    note.className = "flow-limit";
    note.textContent =
      "A dollar figure comes from a USD peg, from Coinbase spot, or from the pool's own ratio " +
      "when Coinbase does not list the token. Large trades are $10,000 and over. A pattern here " +
      "describes trading; it is never proof that anyone did anything wrong.";
    host.appendChild(note);
  }

  function mount(host) {
    if (!host) return;
    fetch(FILE, { cache: "no-store" })
      .then(function (r) {
        if (!r.ok) throw new Error(FILE + " " + r.status);
        return r.json();
      })
      .then(function (doc) { render(host, doc, "all"); })
      .catch(function () {
        host.innerHTML = "";
        var p = document.createElement("p");
        p.className = "flow-limit";
        p.textContent =
          "The on-chain flow file cannot be read right now, so this table is blank rather than " +
          "showing an older reading as today's. The price board above does not depend on it.";
        host.appendChild(p);
      });
  }

  global.XieFlowBoard = { mount: mount };

  function boot() {
    mount(document.getElementById("flow-board"));
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})(window);
