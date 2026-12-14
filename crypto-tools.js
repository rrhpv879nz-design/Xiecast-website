(function () {
  "use strict";

  var CHAINS = [
    { id: "ethereum", name: "Ethereum", symbol: "ETH", explorer: "https://etherscan.io/token/",
      rpcs: ["https://ethereum-rpc.publicnode.com"] },
    { id: "base", name: "Base", symbol: "ETH", explorer: "https://basescan.org/token/",
      rpcs: ["https://base-rpc.publicnode.com", "https://mainnet.base.org"] },
    { id: "optimism", name: "Optimism", symbol: "ETH", explorer: "https://optimistic.etherscan.io/token/",
      rpcs: ["https://optimism-rpc.publicnode.com", "https://mainnet.optimism.io"] },
    { id: "arbitrum", name: "Arbitrum", symbol: "ETH", explorer: "https://arbiscan.io/token/",
      rpcs: ["https://arbitrum-one-rpc.publicnode.com", "https://arb1.arbitrum.io/rpc"] },
    { id: "polygon", name: "Polygon", symbol: "POL", explorer: "https://polygonscan.com/token/",
      rpcs: ["https://polygon-bor-rpc.publicnode.com"] },
    { id: "bnbchain", name: "BNB Chain", symbol: "BNB", explorer: "https://bscscan.com/token/",
      rpcs: ["https://bsc-rpc.publicnode.com", "https://bsc-dataseed.binance.org"] },
    { id: "avalanche", name: "Avalanche", symbol: "AVAX", explorer: "https://snowscan.xyz/token/",
      rpcs: ["https://avalanche-c-chain-rpc.publicnode.com", "https://api.avax.network/ext/bc/C/rpc"] }
  ];

  var SEL = {
    name: "0x06fdde03",
    symbol: "0x95d89b41",
    decimals: "0x313ce567",
    totalSupply: "0x18160ddd"
  };

  function $(id) { return document.getElementById(id); }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = text;
    return n;
  }

  function post(chain, body) {
    var index = 0;
    function attempt() {
      if (index >= chain.rpcs.length) return Promise.reject(new Error("all RPC endpoints failed"));
      var url = chain.rpcs[index++];
      var ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
      var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 12000);
      return fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: ctrl ? ctrl.signal : undefined
      }).then(function (r) {
        clearTimeout(timer);
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      }).then(function (data) {
        if (data.error) throw new Error(data.error.message || "RPC error");
        return data.result;
      }).catch(function (err) {
        clearTimeout(timer);
        if (index < chain.rpcs.length) return attempt();
        throw err;
      });
    }
    return attempt();
  }

  function rpc(chain, method, params) {
    return post(chain, { jsonrpc: "2.0", id: 1, method: method, params: params });
  }

  function call(chain, to, data) {
    return rpc(chain, "eth_call", [{ to: to, data: data }, "latest"]);
  }

  function hexToUtf8(hex) {
    if (!hex || hex === "0x") return null;
    var body = hex.slice(0, 2) === "0x" ? hex.slice(2) : hex;
    try {
      var bytes = [];
      for (var i = 0; i + 1 < body.length; i += 2) {
        var b = parseInt(body.slice(i, i + 2), 16);
        if (b === 0) break;
        if (b >= 32 && b < 127) bytes.push(b);
      }
      return bytes.length ? String.fromCharCode.apply(null, bytes).trim() || null : null;
    } catch (e) { return null; }
  }

  function decodeString(hex) {
    if (!hex || hex === "0x") return null;
    var body = hex.slice(2);
    if (body.length === 64) return hexToUtf8(body);
    if (body.length >= 128) {
      var offset = parseInt(body.slice(0, 64), 16) * 2;
      var len = parseInt(body.slice(offset, offset + 64), 16) * 2;
      if (!isNaN(offset) && !isNaN(len) && len > 0) {
        return hexToUtf8(body.slice(offset + 64, offset + 64 + len));
      }
    }
    return hexToUtf8(body);
  }

  function decodeUint(hex) {
    if (!hex || hex === "0x") return null;
    try { return BigInt(hex); } catch (e) { return null; }
  }

  function fmtUnits(value, decimals) {
    if (value === null || value === undefined) return "—";
    var d = Math.max(0, Math.min(36, decimals === null ? 18 : Number(decimals)));
    var base = BigInt(10) ** BigInt(d);
    var whole = value / base;
    var frac = value % base;
    var text = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    if (d > 0 && frac > 0) {
      var f = frac.toString().padStart(d, "0").slice(0, 6).replace(/0+$/, "");
      if (f) text += "." + f;
    }
    return text;
  }

  function readOnChain(chain, address) {
    return rpc(chain, "eth_getCode", [address, "latest"]).then(function (code) {
      if (!code || code === "0x") {
        return { chain: chain, status: "no-contract" };
      }
      return Promise.all([
        call(chain, address, SEL.name).catch(function () { return "0x"; }),
        call(chain, address, SEL.symbol).catch(function () { return "0x"; }),
        call(chain, address, SEL.decimals).catch(function () { return "0x"; }),
        call(chain, address, SEL.totalSupply).catch(function () { return "0x"; })
      ]).then(function (values) {
        var decimals = decodeUint(values[2]);
        return {
          chain: chain,
          status: "ok",
          name: decodeString(values[0]) || "name not published",
          symbol: decodeString(values[1]) || "—",
          decimals: decimals === null ? null : Number(decimals),
          supply: decodeUint(values[3]),
          code_size: Math.max(0, (code.length - 2) / 2)
        };
      });
    });
  }

  function explorerLink(chain, address, text) {
    var a = el("a", "tx-meta", text || "explorer");
    a.href = chain.explorer + address;
    a.target = "_blank";
    a.rel = "noopener";
    return a;
  }

  function renderTokenRows(rows, address) {
    var box = $("tx-results");
    if (!box) return;
    box.innerHTML = "";
    rows.forEach(function (r) {
      var row = el("div", "tx-row");
      row.appendChild(el("div", "tx-chain", r.chain.name));
      var main = el("div");
      if (r.status === "ok") {
        main.appendChild(el("div", null, r.name + " (" + r.symbol + ")"));
        main.appendChild(el("p", "tx-meta", "Decimals " +
          (r.decimals === null ? "not published" : r.decimals) +
          " · code " + r.code_size + " bytes · read from the contract"));
      } else if (r.status === "no-contract") {
        main.appendChild(el("div", "tx-meta", "No contract code at this address on " + r.chain.name + "."));
      } else {
        main.appendChild(el("div", "tx-bad", "The chain did not answer: " + (r.error || "unknown error")));
      }
      row.appendChild(main);
      var side = el("div", "tx-supply");
      if (r.status === "ok") {
        side.appendChild(el("div", null, fmtUnits(r.supply, r.decimals)));
        side.appendChild(explorerLink(r.chain, address, "contract"));
      } else if (r.status === "no-contract") {
        side.appendChild(explorerLink(r.chain, address, "address"));
      }
      row.appendChild(side);
      box.appendChild(row);
    });
  }

  function wireTokenExplorer() {
    var form = $("tx-form");
    var input = $("tx-address");
    var select = $("tx-chain");
    var status = $("tx-status");
    if (!form || !input || !select || !status) return;

    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var address = input.value.trim();
      if (!/^0x[0-9a-fA-F]{40}$/.test(address)) {
        status.textContent = "Enter a 40-character 0x contract address. Nothing was guessed.";
        return;
      }
      var wanted = select.value === "all" ? CHAINS : CHAINS.filter(function (c) { return c.id === select.value; });
      status.textContent = "Reading " + wanted.length + " chain" + (wanted.length === 1 ? "" : "s") + " directly…";
      var box = $("tx-results");
      if (box) box.innerHTML = "";
      Promise.all(wanted.map(function (chain) {
        return readOnChain(chain, address).catch(function (err) {
          return { chain: chain, status: "error", error: err.message };
        });
      })).then(function (rows) {
        var ok = rows.filter(function (r) { return r.status === "ok"; }).length;
        status.textContent = ok + " of " + rows.length + " chains answered with contract data. " +
          "A chain with no code at this address is named, not hidden.";
        renderTokenRows(rows, address);
      }).catch(function (err) {
        status.textContent = "The read failed: " + err.message + ". Nothing is shown in its place.";
      });
    });
  }

  function fmtWhen(iso) {
    if (!iso) return { date: "date not published", time: "" };
    var d = new Date(iso);
    if (isNaN(d.getTime())) return { date: "date not published", time: "" };
    return {
      date: d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }),
      time: d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC"
    };
  }

  function shortAddr(a) {
    if (!a || a.length < 12) return a || "—";
    return a.slice(0, 6) + "…" + a.slice(-4);
  }

  function money(v) {
    if (v === null || v === undefined) return "—";
    var n = Number(v);
    if (!isFinite(n)) return "—";
    if (n >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
    if (n >= 1e3) return "$" + (n / 1e3).toFixed(1) + "K";
    return "$" + n.toFixed(0);
  }

  function loadTokenFeed() {
    var box = $("cb-tokenfeed-rows");
    var status = $("cb-tokenfeed-status");
    if (!box) return;
    fetch("data/token-releases.json", { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (d) {
        var rows = (d.releases || []).slice(0, 8);
        if (status) {
          status.textContent = "Updated " + fmtWhen(d.generated_utc).date + " " +
            fmtWhen(d.generated_utc).time + " · last " + (d.window_hours || 24) +
            " hours · " + (d.releases || []).length + " pools across " +
            (d.chains_covered || []).length + " networks. Liquidity below $" +
            (d.liquidity_floor_usd || 0) + " is filtered out.";
        }
        if (!rows.length) {
          box.appendChild(el("p", "cellbox", "No new pool was returned for the window. " +
            "That is an empty result, not a claim that nothing launched."));
          return;
        }
        rows.forEach(function (r) {
          var row = el("div", "cb-rel");
          var when = fmtWhen(r.pool_created_utc);
          var w = el("div", "cb-rel-when", when.date);
          w.appendChild(el("span", null, when.time));
          row.appendChild(w);
          var main = el("div");
          var title = el("div");
          title.appendChild(el("span", "cb-rel-chain", r.chain_name || r.chain));
          title.appendChild(el("span", "cb-rel-name", (r.name || "Unnamed token") +
            (r.quote ? " / " + r.quote : "")));
          main.appendChild(title);
          main.appendChild(el("p", "cb-rel-desc", r.description || "No description published."));
          main.appendChild(el("p", "cb-rel-desc", "Needed: " + (r.what_needed || "check the contract and the pool.")));
          row.appendChild(main);
          var side = el("div", "cb-rel-count",
            "Liquidity " + money(r.liquidity_usd) + " · 24h " + money(r.volume_24h_usd));
          if (r.contract) {
            var link = el("a", "tx-meta", shortAddr(r.contract));
            link.href = r.token_url || r.source_url || "#";
            link.target = "_blank";
            link.rel = "noopener";
            side.appendChild(document.createElement("br"));
            side.appendChild(link);
          }
          row.appendChild(side);
          box.appendChild(row);
        });
        if (d.note) box.appendChild(el("p", "tx-meta", d.note));
        renderTokenUpcoming(d.upcoming || []);
      })
      .catch(function (e) {
        if (status) status.textContent = "The daily token release file did not load (" + e.message +
          "). Nothing is guessed in its place.";
      });
  }

  function renderTokenUpcoming(rows) {
    var box = $("cb-token-upcoming");
    var status = $("cb-token-upcoming-status");
    if (!box) return;
    box.innerHTML = "";
    if (status) {
      status.textContent = rows.length + " launchpad watchlist entr" +
        (rows.length === 1 ? "y" : "ies") + ". A date prints only where the platform published one.";
    }
    rows.forEach(function (r) {
      var row = el("div", "cb-rel");
      row.appendChild(el("div", "cb-rel-when", r.date_utc || "date not published"));
      var main = el("div");
      var title = el("div");
      title.appendChild(el("span", "cb-rel-chain", r.chain || ""));
      title.appendChild(el("span", "cb-rel-name", r.name || "Unnamed launch"));
      main.appendChild(title);
      main.appendChild(el("p", "cb-rel-desc", r.description || ""));
      main.appendChild(el("p", "cb-rel-desc", "Needed: " + (r.what_needed || "check the platform's rules.")));
      row.appendChild(main);
      var side = el("div", "cb-rel-count", r.time_utc || "time not published");
      if (r.source_url) {
        var link = el("a", "tx-meta", "source");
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

  function start() {
    wireTokenExplorer();
    loadTokenFeed();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
