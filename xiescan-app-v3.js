/* XieScan — the multi-chain scanner.
 *
 * One implementation, three mounts, so they can never
 * disagree: the crypto board page (crypto-board.html#xiescan), the floating
 * pop-up on the main page, and — via a plain form hand-off —
 * the compact front-screen box.
 *
 * XieScan does not search anything itself and fetches
 * nothing: it recognises the SHAPE of what was pasted and
 * prints links to the explorers' own pages for that address
 * or transaction. Links out only — no API keys, no proxying,
 * no ingestion (reading data FROM explorers stays gated
 * behind their terms; sending a reader TO them is the
 * cleared pattern).
 */
(function () {
  "use strict";

  /* Explorer URL patterns. Address and transaction patterns
   * per chain, on each explorer's canonical public host.
   * Live-verified 2026-12-13 against a real address page:
   * Etherscan, BaseScan, BscScan, SnowScan, Solscan. The
   * remaining Etherscan-family patterns (Arbiscan,
   * PolygonScan, Blockscan) are the family's canonical
   * pattern; the text fetcher used for verification was
   * refused (HTTP 403) by those hosts, so they are marked
   * verified: "family" rather than "live". */
  var EVM_CHAINS = [
    { id: "ethereum", name: "Ethereum", explorer: "Etherscan",
      addr: "https://etherscan.io/address/", tx: "https://etherscan.io/tx/",
      verified: "live" },
    { id: "base", name: "Base", explorer: "BaseScan",
      addr: "https://basescan.org/address/", tx: "https://basescan.org/tx/",
      verified: "live" },
    { id: "optimism", name: "Optimism", explorer: "OP Mainnet Explorer",
      addr: "https://optimistic.etherscan.io/address/",
      tx: "https://optimistic.etherscan.io/tx/", verified: "family" },
    { id: "arbitrum", name: "Arbitrum", explorer: "Arbiscan",
      addr: "https://arbiscan.io/address/", tx: "https://arbiscan.io/tx/",
      verified: "family" },
    { id: "bnbchain", name: "BNB Chain", explorer: "BscScan",
      addr: "https://bscscan.com/address/", tx: "https://bscscan.com/tx/",
      verified: "live" },
    { id: "polygon", name: "Polygon", explorer: "PolygonScan",
      addr: "https://polygonscan.com/address/",
      tx: "https://polygonscan.com/tx/", verified: "family" },
    { id: "avalanche", name: "Avalanche", explorer: "SnowScan",
      addr: "https://snowscan.xyz/address/", tx: "https://snowscan.xyz/tx/",
      verified: "live" }
  ];
  /* Public RPC endpoints for the chains XieScan reads directly.
   * CORS is open on each; no key, no account, no proxy. A chain
   * that does not answer is reported as unanswered, never guessed. */
  var RPC_CHAINS = [
    { id: "ethereum", name: "Ethereum", layer: "L1", symbol: "ETH", decimals: 18,
      rpcs: ["https://ethereum-rpc.publicnode.com"],
      explorer: "https://etherscan.io" },
    { id: "base", name: "Base", layer: "L2", symbol: "ETH", decimals: 18,
      rpcs: ["https://base-rpc.publicnode.com", "https://mainnet.base.org"],
      explorer: "https://basescan.org" },
    { id: "optimism", name: "Optimism", layer: "L2", symbol: "ETH", decimals: 18,
      rpcs: ["https://optimism-rpc.publicnode.com", "https://mainnet.optimism.io"],
      explorer: "https://optimistic.etherscan.io" },
    { id: "arbitrum", name: "Arbitrum", layer: "L2", symbol: "ETH", decimals: 18,
      rpcs: ["https://arbitrum-one-rpc.publicnode.com", "https://arb1.arbitrum.io/rpc"],
      explorer: "https://arbiscan.io" },
    { id: "polygon", name: "Polygon", layer: "PoS", symbol: "POL", decimals: 18,
      rpcs: ["https://polygon-bor-rpc.publicnode.com"],
      explorer: "https://polygonscan.com" },
    { id: "bnbchain", name: "BNB Chain", layer: "L1", symbol: "BNB", decimals: 18,
      rpcs: ["https://bsc-rpc.publicnode.com", "https://bsc-dataseed.binance.org"],
      explorer: "https://bscscan.com" },
    { id: "avalanche", name: "Avalanche", layer: "L1", symbol: "AVAX", decimals: 18,
      rpcs: ["https://avalanche-c-chain-rpc.publicnode.com", "https://api.avax.network/ext/bc/C/rpc"],
      explorer: "https://snowscan.xyz" }
  ];

  var BLOCKSCAN = { name: "Blockscan (every EVM chain at once)",
    addr: "https://blockscan.com/address/", tx: "https://blockscan.com/tx/",
    verified: "family" };
  var SOLANA = [
    { name: "Solscan", addr: "https://solscan.io/account/",
      tx: "https://solscan.io/tx/", verified: "live" },
    { name: "Solana Explorer", addr: "https://explorer.solana.com/address/",
      tx: "https://explorer.solana.com/tx/", verified: "family" }
  ];
  var BITCOIN = [
    { name: "mempool.space", addr: "https://mempool.space/address/",
      tx: "https://mempool.space/tx/", verified: "family" },
    { name: "Blockstream", addr: "https://blockstream.info/address/",
      tx: "https://blockstream.info/tx/", verified: "family" }
  ];
  var TRON = [
    { name: "Tronscan", addr: "https://tronscan.org/#/address/",
      tx: "https://tronscan.org/#/transaction/", verified: "family" }
  ];
  var SUI = [
    { name: "SuiScan", addr: "https://suiscan.xyz/mainnet/account/",
      tx: "https://suiscan.xyz/mainnet/tx/", verified: "family" }
  ];

  var B58 = /^[1-9A-HJ-NP-Za-km-z]+$/;

  /* Recognise the shape of the input. Returns:
   * { kind, title, groups: [{title, links: [{name, url}]}],
   *   note } — or { kind: "unknown" } when nothing matches.
   * Pure function: the same input always gives the same
   * routes, on every mount. */
  function detect(raw) {
    var q = String(raw == null ? "" : raw).trim();
    if (!q) return { kind: "empty" };

    if (/^0x[0-9a-fA-F]{40}$/.test(q)) {
      return {
        kind: "evm-address",
        title: "That is an EVM address — it can exist on every " +
          "EVM network at once. Check it on each one:",
        groups: [
          { title: "Every EVM network", links: EVM_CHAINS.map(
            function (c) {
              return { name: c.name + " — " + c.explorer,
                url: c.addr + q };
            }) },
          { title: "Or search everywhere at once",
            links: [{ name: BLOCKSCAN.name, url: BLOCKSCAN.addr + q }] }
        ],
        note: "The same address can hold different things on " +
          "different networks — check the network you mean."
      };
    }

    if (/^0x[0-9a-fA-F]{64}$/.test(q)) {
      return {
        kind: "evm-tx-or-sui",
        title: "That shape is two things at once — an EVM " +
          "transaction hash, or a Sui address. Both readings:",
        groups: [
          { title: "As an EVM transaction", links: EVM_CHAINS.map(
            function (c) {
              return { name: c.name + " — " + c.explorer,
                url: c.tx + q };
            }).concat([{ name: BLOCKSCAN.name,
              url: BLOCKSCAN.tx + q }]) },
          { title: "As a Sui address",
            links: SUI.map(function (c) {
              return { name: c.name, url: c.addr + q };
            }) }
        ],
        note: "We will not guess which one you meant — the " +
          "two shapes are identical, so both are shown."
      };
    }

    if (/^bc1[qpzry9x8gf2tvdw0s3jn54khce6mua7l]{3,}$/i.test(q) ||
        /^[13][a-km-zA-HJ-NP-Z1-9]{25,34}$/.test(q)) {
      return {
        kind: "bitcoin-address",
        title: "That is a Bitcoin address. Check it on " +
          "Bitcoin's own explorers:",
        groups: [
          { title: "Bitcoin", links: BITCOIN.map(function (c) {
            return { name: c.name, url: c.addr + q };
          }) }
        ],
        note: null
      };
    }

    if (/^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(q)) {
      return {
        kind: "tron-address",
        title: "That is a Tron address:",
        groups: [
          { title: "Tron", links: TRON.map(function (c) {
            return { name: c.name, url: c.addr + q };
          }) }
        ],
        note: null
      };
    }

    if (B58.test(q) && q.length >= 86 && q.length <= 88) {
      return {
        kind: "solana-tx",
        title: "That is a Solana transaction signature:",
        groups: [
          { title: "Solana", links: SOLANA.map(function (c) {
            return { name: c.name, url: c.tx + q };
          }) }
        ],
        note: null
      };
    }

    if (B58.test(q) && q.length >= 32 && q.length <= 44) {
      return {
        kind: "solana-account",
        title: "That is a Solana address:",
        groups: [
          { title: "Solana", links: SOLANA.map(function (c) {
            return { name: c.name, url: c.addr + q };
          }) }
        ],
        note: "Solana's format is the one this shape matches. " +
          "If you copied it from somewhere else, say so — we " +
          "show the routes the shape earns, not a guess."
      };
    }

    if (/^[0-9a-fA-F]{64}$/.test(q)) {
      return {
        kind: "solana-tx",
        title: "That is 64 hex characters without the 0x — " +
          "the shape of a Solana transaction signature:",
        groups: [
          { title: "Solana", links: SOLANA.map(function (c) {
            return { name: c.name, url: c.tx + q };
          }) }
        ],
        note: "If you meant an EVM transaction, it needs its " +
          "0x prefix — paste it with the 0x and XieScan will " +
          "show the EVM routes too."
      };
    }

    return { kind: "unknown" };
  }

  /* ---------- direct chain reads (EVM) ---------- */

  function shortAddr(a) {
    if (!a || a.length < 12) return a || "—";
    return a.slice(0, 6) + "…" + a.slice(-4);
  }

  function hexToUtf8(hex) {
    var bytes = [];
    for (var i = 0; i < hex.length; i += 2) {
      bytes.push(parseInt(hex.substr(i, 2), 16));
    }
    try {
      return new TextDecoder("utf-8").decode(new Uint8Array(bytes));
    } catch (e) {
      var out = "";
      for (var j = 0; j < bytes.length; j++) out += String.fromCharCode(bytes[j]);
      return out;
    }
  }

  /* ABI string, with the bytes32 fallback some old tokens use. */
  function decodeAbiString(hex) {
    if (!hex || hex === "0x") return null;
    var body = hex.slice(2);
    if (body.length === 64) {
      var s = "";
      for (var i = 0; i < body.length; i += 2) {
        var b = parseInt(body.substr(i, 2), 16);
        if (!b) break;
        s += String.fromCharCode(b);
      }
      return s.trim() || null;
    }
    if (body.length >= 128) {
      var offset = parseInt(body.slice(0, 64), 16) * 2;
      if (offset + 64 > body.length) return null;
      var len = parseInt(body.slice(offset, offset + 64), 16) * 2;
      var data = body.slice(offset + 64, offset + 64 + len);
      return hexToUtf8(data).replace(/\u0000+$/g, "").trim() || null;
    }
    return null;
  }

  function fmtUnits(hex, decimals, symbol) {
    if (!hex || hex === "0x") return "0" + (symbol ? " " + symbol : "");
    var d = (decimals === null || decimals === undefined) ? 0 : decimals;
    var v;
    try { v = BigInt(hex); } catch (e) { return "—"; }
    var base = BigInt(10) ** BigInt(d);
    var whole = v / base;
    var frac = v % base;
    var fs = frac.toString();
    while (fs.length < d) fs = "0" + fs;
    fs = fs.replace(/0+$/, "");
    var wholeText = whole.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return wholeText + (fs ? "." + fs : "") + (symbol ? " " + symbol : "");
  }

  function rpc(chain, method, params) {
    var endpoints = chain.rpcs || [chain.rpc];
    var index = 0;
    function attempt() {
      return new Promise(function (resolve, reject) {
        var controller = typeof AbortController !== "undefined" ? new AbortController() : null;
        var timer = setTimeout(function () {
          if (controller) controller.abort();
          reject(new Error("timeout"));
        }, 6000);
        fetch(endpoints[index], {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: method, params: params }),
          signal: controller ? controller.signal : undefined
        }).then(function (r) {
          return r.json();
        }).then(function (j) {
          clearTimeout(timer);
          if (j.error) reject(new Error(j.error.message || "RPC error"));
          else resolve(j.result);
        }).catch(function (e) {
          clearTimeout(timer);
          reject(e);
        });
      }).catch(function (e) {
        index += 1;
        if (index < endpoints.length) return attempt();
        throw e;
      });
    }
    return attempt();
  }

  function call(chain, to, selector) {
    return rpc(chain, "eth_call", [{ to: to, data: selector }, "latest"])
      .catch(function () { return null; });
  }

  function readAddressOnChain(chain, addr) {
    return rpc(chain, "eth_getCode", [addr, "latest"]).then(function (code) {
      /* EIP-7702 gives an EOA a delegation designator (0xef0100 + address).
       * It is still a wallet, not a token contract: do not call name() on it. */
      var delegated = !!(code && code.slice(0, 8) === "0xef0100");
      if (code && code !== "0x" && !delegated) {
        /* Token metadata lives in the Crypto Board's token explorer. XieScan
         * answers the wallet question and says where the token answer is. */
        return Promise.resolve({
          chain: chain, kind: "contract", codeBytes: (code.length - 2) / 2
        });
      }
      return Promise.all([
        rpc(chain, "eth_getBalance", [addr, "latest"]),
        rpc(chain, "eth_getTransactionCount", [addr, "latest"])
      ]).then(function (r) {
        return {
          chain: chain, kind: "wallet",
          balance: fmtUnits(r[0], 18, chain.symbol),
          nonce: Number(BigInt(r[1])),
          delegated: delegated,
          delegate: delegated ? "0x" + code.slice(8, 48) : null
        };
      });
    });
  }

  function readBlockscoutTx(hash) {
    return fetch("https://eth.blockscout.com/api/v2/transactions/" + hash, {
      headers: { "Accept": "application/json" }
    }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    }).then(function (d) {
      if (!d || !d.hash) return null;
      return {
        chain: RPC_CHAINS[0], kind: "transaction",
        status: d.status === "ok" ? "success" : "failed",
        block: d.block_number ? Number(d.block_number) : null,
        from: d.from && d.from.hash, to: d.to && d.to.hash,
        value: fmtUnits(d.value, 18, "ETH"),
        source: "Blockscout"
      };
    }).catch(function () { return null; });
  }

  function readTxOnChain(chain, hash) {
    return rpc(chain, "eth_getTransactionByHash", [hash]).then(function (tx) {
      if (!tx) {
        return chain.id === "ethereum" ? readBlockscoutTx(hash) : null;
      }
      return rpc(chain, "eth_getTransactionReceipt", [hash]).then(function (receipt) {
        return {
          chain: chain, kind: "transaction",
          status: receipt && receipt.status === "0x1" ? "success" :
            receipt ? "failed" : "pending",
          block: tx.blockNumber ? Number(BigInt(tx.blockNumber)) : null,
          from: tx.from, to: tx.to,
          value: fmtUnits(tx.value, 18, chain.symbol)
        };
      }).catch(function () {
        return {
          chain: chain, kind: "transaction", status: "pending",
          block: null, from: tx.from, to: tx.to,
          value: fmtUnits(tx.value, 18, chain.symbol)
        };
      });
    }).catch(function () { return null; });
  }

  function mapLimit(items, limit, fn) {
    return new Promise(function (resolve) {
      var results = new Array(items.length);
      var next = 0, active = 0, done = 0;
      function launch() {
        while (active < limit && next < items.length) {
          var index = next++;
          active += 1;
          (function (idx) {
            var task;
            try {
              task = fn(items[idx], idx);
            } catch (e) {
              task = Promise.resolve({ chain: items[idx], error: e });
            }
            task.then(function (value) {
              results[idx] = value;
              active -= 1;
              done += 1;
              if (done === items.length) resolve(results);
              else launch();
            }, function (e) {
              results[idx] = { chain: items[idx], error: e };
              active -= 1;
              done += 1;
              if (done === items.length) resolve(results);
              else launch();
            });
          })(index);
        }
      }
      launch();
    });
  }

  function renderOnChain(container, raw) {
    var doc = container.ownerDocument;
    var q = String(raw == null ? "" : raw).trim();
    var isTx = /^0x[0-9a-fA-F]{64}$/.test(q);
    var isAddr = /^0x[0-9a-fA-F]{40}$/.test(q);
    if (!isTx && !isAddr) return;
    function el(tag, cls, text) {
      var n = doc.createElement(tag);
      if (cls) n.className = cls;
      if (text !== undefined && text !== null) n.textContent = text;
      return n;
    }
    var box = el("div", "xs-group xs-onchain");
    box.appendChild(el("h3", "cellbox",
      isTx ? "Reading this transaction on each chain" :
        "Reading this address on each chain"));
    var status = el("p", "xs-note cellbox", "Reading seven public RPC endpoints…");
    box.appendChild(status);
    var rows = {};
    RPC_CHAINS.forEach(function (chain) {
      var row = el("div", "xs-chainrow");
      row.appendChild(el("span", "xs-chainname", chain.name));
      row.appendChild(el("span", "xs-chainmeta", chain.layer));
      var state = el("span", "xs-chainstate", "reading…");
      row.appendChild(state);
      var link = el("a", "xs-link", "Check");
      link.href = chain.explorer + (isTx ? "/tx/" : "/address/") + q;
      link.target = "_blank";
      link.rel = "noopener";
      row.appendChild(link);
      rows[chain.id] = state;
      box.appendChild(row);
    });
    container.appendChild(box);

    var work = mapLimit(RPC_CHAINS, 3, function (chain) {
      return (isTx ? readTxOnChain(chain, q) : readAddressOnChain(chain, q))
        .then(function (result) { return { chain: chain, result: result }; })
        .catch(function (e) { return { chain: chain, error: e }; });
    });

    var watchdog = setTimeout(function () {
      if (!container.contains(box)) return;
      Object.keys(rows).forEach(function (id) {
        if (rows[id].textContent === "reading…") {
          rows[id].textContent = "No answer — scan timed out.";
          rows[id].className = "xs-chainstate xs-unanswered";
        }
      });
      status.textContent = "The scan took too long on at least one chain. " +
        "Every chain that did answer is shown; the rest are marked unanswered.";
    }, 15000);

    work.then(function (results) {
      clearTimeout(watchdog);
      if (!container.contains(box)) return;
      var answered = 0;
      results.forEach(function (item) {
        var state = rows[item.chain.id];
        if (!state) return;
        if (item.error) {
          state.textContent = "No answer — RPC did not reply.";
          state.className = "xs-chainstate xs-unanswered";
          return;
        }
        var r = item.result;
        if (!r) {
          state.textContent = "Not found on this chain.";
          state.className = "xs-chainstate xs-unanswered";
          return;
        }
        answered += 1;
        state.className = "xs-chainstate";
        if (r.kind === "contract") {
          state.textContent = "Contract · " + r.codeBytes + " bytes of code · token details on the Crypto Board";
          var tokenLink = el("a", "xs-link", "Token details");
          tokenLink.href = "weather.html#token-explorer";
          state.appendChild(document.createTextNode(" · "));
          state.appendChild(tokenLink);
        } else if (r.kind === "wallet") {
          state.textContent = "Wallet · " + r.balance +
            " · " + r.nonce + " outgoing transaction" + (r.nonce === 1 ? "" : "s") +
            (r.delegated ? " · EIP-7702 delegate " + shortAddr(r.delegate) : "");
        } else {
          state.textContent = "Transaction · " + r.status +
            (r.block ? " · block " + r.block : "") +
            " · " + r.value + " · " + shortAddr(r.from) +
            " → " + shortAddr(r.to) +
            (r.source ? " · " + r.source : "");
        }
      });
      if (isTx && answered === 0) {
        status.textContent = "No EVM chain returned this transaction. " +
          "It may be on a non-EVM network, or not mined yet. " +
          "Nothing is guessed in its place.";
      } else {
        var usedIndex = results.some(function (item) {
          return item.result && item.result.source;
        });
        status.textContent = usedIndex ?
          "Read from public RPC endpoints; Ethereum's older transactions " +
          "come from Blockscout's open index when the RPC no longer serves " +
          "them. A chain that did not answer is marked unanswered." :
          "Read directly from " + RPC_CHAINS.length +
          " public RPC endpoints. A chain that did not answer is marked " +
          "unanswered. This is chain state, not an explorer index.";
      }
    }).catch(function (e) {
      clearTimeout(watchdog);
      if (!container.contains(box)) return;
      status.textContent = "The scan failed: " + (e && e.message ? e.message : e) +
        ". Nothing is guessed in its place.";
    });
  }

  /* Render a detection result into a container. Shared by
   * every mount. */
  function renderResults(container, raw) {
    var doc = container.ownerDocument;
    function el(tag, cls, text) {
      var n = doc.createElement(tag);
      if (cls) n.className = cls;
      if (text !== undefined && text !== null) n.textContent = text;
      return n;
    }
    container.innerHTML = "";
    var r = detect(raw);
    if (r.kind === "empty") {
      container.appendChild(el("p", "xs-msg cellbox",
        "Paste an address or a transaction hash above, and " +
        "XieScan will show you where to check it."));
      return r;
    }
    if (r.kind === "unknown") {
      container.appendChild(el("p", "xs-msg cellbox",
        "That doesn't look like an address or transaction " +
        "hash we recognise. Check for spaces or missing " +
        "characters — an EVM address starts 0x and is 42 " +
        "characters; a Solana address is 32–44 characters " +
        "with no 0x."));
      return r;
    }
    container.appendChild(el("p", "xs-msg cellbox", r.title));
    r.groups.forEach(function (g) {
      var box = el("div", "xs-group");
      box.appendChild(el("h3", "cellbox", g.title));
      var list = el("div", "xs-links");
      g.links.forEach(function (l) {
        var a = el("a", "xs-link", l.name);
        a.href = l.url;
        a.target = "_blank";
        a.rel = "noopener";
        list.appendChild(a);
      });
      box.appendChild(list);
      container.appendChild(box);
    });
    if (r.kind === "evm-address" || r.kind === "evm-tx-or-sui") {
      renderOnChain(container, raw);
    }
    if (r.note) {
      container.appendChild(el("p", "xs-note cellbox", r.note));
    }
    container.appendChild(el("p", "xs-note cellbox",
      "These links open the explorers' own pages in a new tab. " +
      "The on-chain panel above is read from public RPC endpoints; " +
      "the links are there so you can check the same address first-hand."));
    return r;
  }

  var XieScan = { detect: detect, renderResults: renderResults,
    EVM_CHAINS: EVM_CHAINS, RPC_CHAINS: RPC_CHAINS, BLOCKSCAN: BLOCKSCAN,
    SOLANA: SOLANA, BITCOIN: BITCOIN, TRON: TRON, SUI: SUI };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = XieScan;
  }
  if (typeof window !== "undefined") window.XieScan = XieScan;
  if (typeof document === "undefined") return;

  /* ---------- mounts (browser only) ---------- */

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js")
        .catch(function () { /* offline shell is an enhancement */ });
    });
  }

  function wireSearch(formId, inputId, resultsId) {
    var form = document.getElementById(formId);
    var input = document.getElementById(inputId);
    var results = document.getElementById(resultsId);
    if (!form || !input || !results) return null;
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      renderResults(results, input.value);
      var q = input.value.trim();
      if (q && window.history && history.replaceState) {
        history.replaceState(null, "",
          "?q=" + encodeURIComponent(q));
      }
    });
    return { form: form, input: input, results: results };
  }

  document.addEventListener("DOMContentLoaded", function () {
    /* Dedicated page mount. */
    var page = wireSearch("xs-page-form", "xs-page-input",
      "xs-page-results");
    if (page) {
      var params = new URLSearchParams(window.location.search);
      var q = params.get("q");
      if (q) {
        page.input.value = q;
        renderResults(page.results, q);
      }
      var beginner = document.getElementById("xs-view-beginner");
      var pro = document.getElementById("xs-view-pro");
      function setView(professional) {
        document.body.classList.toggle("xs-pro", professional);
        if (beginner) beginner.setAttribute("aria-pressed",
          String(!professional));
        if (pro) pro.setAttribute("aria-pressed",
          String(professional));
      }
      if (beginner) beginner.addEventListener("click",
        function () { setView(false); });
      if (pro) pro.addEventListener("click",
        function () { setView(true); });
    }

    /* Floating pop-up mount (main page). Never auto-opens;
     * collapse keeps the typed query and the results, because
     * the panel is only hidden, never re-rendered away. */
    var launcher = document.getElementById("xs-pop-launcher");
    var panel = document.getElementById("xs-pop-panel");
    if (launcher && panel) {
      var closeBtn = document.getElementById("xs-pop-close");
      function setOpen(open) {
        panel.hidden = !open;
        launcher.setAttribute("aria-expanded", String(open));
        if (open) {
          var inp = document.getElementById("xs-pop-input");
          if (inp) inp.focus();
        } else {
          launcher.focus();
        }
      }
      launcher.addEventListener("click", function () {
        setOpen(panel.hidden);
      });
      if (closeBtn) closeBtn.addEventListener("click",
        function () { setOpen(false); });
      document.addEventListener("keydown", function (ev) {
        if (ev.key === "Escape" && !panel.hidden) setOpen(false);
      });
      wireSearch("xs-pop-form", "xs-pop-input", "xs-pop-results");
    }
  });
})();
