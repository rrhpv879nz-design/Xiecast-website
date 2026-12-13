/* XieSea — reads NFT collections and wallets straight from public chains.
 * No key, no account: every number comes from an eth_call to a public RPC,
 * with Blockscout used for Ethereum wallet holdings. */
(function () {
  "use strict";

  var CHAINS = [
    { key: "ethereum", name: "Ethereum", rpc: "https://ethereum-rpc.publicnode.com", explorer: "https://etherscan.io", blockscout: "https://eth.blockscout.com", alchemy: "eth-mainnet" },
    { key: "base", name: "Base", rpc: "https://base-rpc.publicnode.com", explorer: "https://basescan.org", alchemy: "base-mainnet" },
    { key: "optimism", name: "Optimism", rpc: "https://optimism-rpc.publicnode.com", explorer: "https://optimistic.etherscan.io", alchemy: "opt-mainnet" },
    { key: "arbitrum", name: "Arbitrum", rpc: "https://arbitrum-one-rpc.publicnode.com", explorer: "https://arbiscan.io", alchemy: "arb-mainnet" },
    { key: "polygon", name: "Polygon", rpc: "https://polygon-bor-rpc.publicnode.com", explorer: "https://polygonscan.com", alchemy: "polygon-mainnet" },
    { key: "bsc", name: "BNB Chain", rpc: "https://bsc-rpc.publicnode.com", explorer: "https://bscscan.com", alchemy: "bnb-mainnet" }
  ];

  var SEL = { name: "0x06fdde03", symbol: "0x95d89b41", supply: "0x18160ddd", tokenURI: "0xc87b56dd" };
  var current = CHAINS[0];
  var CFG = {};
  var cfgReady = Promise.resolve();

  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function rpc(chain, method, params) {
    var ctrl = new AbortController();
    var timer = setTimeout(function () { ctrl.abort(); }, 6000);
    return fetch(chain.rpc, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: method, params: params || [] }),
      signal: ctrl.signal
    }).then(function (r) { return r.json(); }).then(function (j) {
      clearTimeout(timer);
      if (j.error) throw new Error(j.error.message || "rpc error");
      return j.result;
    }).catch(function (e) {
      clearTimeout(timer);
      throw e;
    });
  }

  function hexToText(hex) {
    var h = (hex || "").replace(/^0x/, "");
    var out = "";
    for (var i = 0; i < h.length; i += 2) {
      var c = parseInt(h.substr(i, 2), 16);
      if (c === 0) continue;
      out += String.fromCharCode(c);
    }
    return out.replace(/\u0000/g, "").trim();
  }

  function decodeString(res) {
    if (!res || res === "0x") return null;
    var h = res.slice(2);
    if (h.length <= 64) return hexToText(h) || null;
    var len = parseInt(h.slice(64, 128), 16);
    if (!len || isNaN(len)) return null;
    return hexToText(h.slice(128, 128 + len * 2)) || null;
  }

  function decodeUint(res) {
    if (!res || res === "0x") return null;
    try { return Number(BigInt(res)); } catch (e) { return null; }
  }

  function call(chain, to, data) {
    return rpc(chain, "eth_call", [{ to: to, data: data }, "latest"]);
  }

  function gateway(uri) {
    if (!uri) return null;
    if (uri.indexOf("ipfs://") === 0) return "https://ipfs.io/ipfs/" + uri.slice(7).replace(/^ipfs\//, "");
    if (uri.indexOf("ar://") === 0) return "https://arweave.net/" + uri.slice(5);
    return uri;
  }

  function chip(chain, on) {
    var b = el("button", "xs-chip" + (on ? " is-on" : ""), chain.name);
    b.type = "button";
    b.addEventListener("click", function () {
      current = chain;
      renderChips();
      var q = $("xs-input").value.trim();
      if (q) run(q);
    });
    return b;
  }

  function renderChips() {
    var box = $("xs-chains");
    box.innerHTML = "";
    CHAINS.forEach(function (c) { box.appendChild(chip(c, c.key === current.key)); });
  }

  function card(title, rows) {
    var c = el("div", "xs-card cellbox");
    c.appendChild(el("h3", null, title));
    rows.forEach(function (r) {
      if (r[1] == null || r[1] === "") return;
      var line = el("p", "xs-row");
      line.appendChild(el("span", "xs-k", r[0]));
      if (r[2]) {
        var a = el("a", "xs-v", r[1]);
        a.href = r[2]; a.target = "_blank"; a.rel = "noopener";
        line.appendChild(a);
      } else {
        line.appendChild(el("span", "xs-v", String(r[1])));
      }
      c.appendChild(line);
    });
    return c;
  }

  function fail(msg) {
    var out = $("xs-results");
    out.innerHTML = "";
    out.appendChild(el("p", "cellbox xs-error", msg));
  }

  function run(address) {
    var out = $("xs-results");
    out.innerHTML = "";
    if (!/^0x[a-fA-F0-9]{40}$/.test(address)) {
      fail("That is not a 40-character 0x address. Paste a contract or wallet address.");
      return;
    }
    out.appendChild(el("p", "cellbox", "Reading " + current.name + "…"));

    var settled = false;
    var watchdog = setTimeout(function () {
      if (settled) return;
      settled = true;
      wallet(address);
    }, 6000);

    Promise.all([
      call(current, address, SEL.name).catch(function () { return null; }),
      call(current, address, SEL.symbol).catch(function () { return null; }),
      call(current, address, SEL.supply).catch(function () { return null; })
    ]).then(function (res) {
      if (settled) return;
      settled = true;
      clearTimeout(watchdog);
      var name = decodeString(res[0]);
      var symbol = decodeString(res[1]);
      var supply = decodeUint(res[2]);
      if (name || symbol) return collection(address, name, symbol, supply);
      return wallet(address);
    }).catch(function (e) {
      if (settled) return;
      settled = true;
      clearTimeout(watchdog);
      fail("The chain did not answer: " + e.message);
    });
  }

  function collection(address, name, symbol, supply) {
    var out = $("xs-results");
    out.innerHTML = "";
    out.appendChild(card(name || "Unnamed collection", [
      ["Contract", address, current.explorer + "/address/" + address],
      ["Network", current.name],
      ["Symbol", symbol],
      ["Tokens in existence", supply == null ? null : supply.toLocaleString()]
    ]));

    var extras = [];
    if (current.blockscout) {
      extras.push(fetch(current.blockscout + "/api/v2/tokens/" + address)
        .then(function (r) { return r.json(); })
        .then(function (d) {
          if (!d || d.message) return;
          var rows = [
            ["Holders", d.holders_count == null ? null : Number(d.holders_count).toLocaleString()],
            ["Market cap", d.circulating_market_cap ? "$" + Number(d.circulating_market_cap).toLocaleString(undefined, { maximumFractionDigits: 0 }) : null],
            ["Type", d.type]
          ];
          out.appendChild(card("What the indexer sees", rows));
        }).catch(function () {}));
    }

    call(current, address, SEL.tokenURI + "0000000000000000000000000000000000000000000000000000000000000001")
      .then(function (res) {
        var uri = decodeString(res);
        var url = gateway(uri);
        if (!url) return;
        out.appendChild(card("Token #1 metadata", [["URI", url, url]]));
        return fetch(url, { cache: "no-store" })
          .then(function (r) { return r.json(); })
          .then(function (meta) {
            var img = gateway(meta.image || (meta.properties && meta.properties.image) || null);
            if (!img) return;
            var box = el("div", "xs-nft cellbox");
            var i = el("img", "xs-nft-img");
            i.src = img; i.alt = meta.name || "Token #1"; i.loading = "lazy";
            box.appendChild(i);
            box.appendChild(el("p", null, meta.name || "Token #1"));
            out.appendChild(box);
          });
      })
      .catch(function () {});

    return Promise.all(extras);
  }

  function nftGrid(items) {
    var out = $("xs-results");
    out.innerHTML = "";
    var grid = el("div", "xs-grid");
    items.slice(0, 60).forEach(function (it) {
      var b = el("div", "xs-nft cellbox");
      var src = it.image;
      if (src) {
        var img = el("img", "xs-nft-img");
        img.src = gateway(src); img.alt = it.name || "NFT"; img.loading = "lazy";
        b.appendChild(img);
      }
      b.appendChild(el("p", null, it.name || ("#" + (it.id || ""))));
      if (it.collection) b.appendChild(el("p", "xs-muted", it.collection));
      grid.appendChild(b);
    });
    out.appendChild(el("p", "cellbox", items.length + " NFTs held on " + current.name + "."));
    out.appendChild(grid);
  }

  function alchemyWallet(address) {
    $("xs-results").innerHTML = "";
    $("xs-results").appendChild(el("p", "cellbox", "Reading wallet holdings from Alchemy on " + current.name + "…"));
    var url = "https://" + current.alchemy + ".g.alchemy.com/nft/v3/" + CFG.alchemyKey +
      "/getNFTsForOwner?owner=" + address + "&withMetadata=true&pageSize=60";
    return fetch(url, { cache: "no-store" })
      .then(function (r) {
        if (r.ok) return r.json();
        return r.json().catch(function () { return {}; }).then(function (j) {
          throw new Error((j && j.error && j.error.message) || ("HTTP " + r.status));
        });
      })
      .then(function (d) {
        var owned = d.ownedNfts || [];
        if (!owned.length) {
          $("xs-results").innerHTML = "";
          $("xs-results").appendChild(el("p", "cellbox", "No NFTs found for that wallet on " + current.name + "."));
          return;
        }
        nftGrid(owned.map(function (n) {
          var img = n.image || {};
          return {
            name: n.name || (n.tokenId ? "#" + String(n.tokenId).slice(-6) : "NFT"),
            id: n.tokenId,
            image: img.cachedUrl || img.thumbnailUrl || img.originalUrl || null,
            collection: (n.collection && n.collection.name) || (n.contract && n.contract.name) || ""
          };
        }));
      })
      .catch(function (e) {
        var out = $("xs-results");
        var off = /not enabled/i.test((e && e.message) || "");
        out.innerHTML = "";
        out.appendChild(el("p", "cellbox xs-error", off
          ? "Wallet lookups on " + current.name + " are not switched on yet. The explorer has this wallet:"
          : "The indexer did not answer. The explorer has this wallet:"));
        var link = el("a", "cellbox", current.explorer + "/address/" + address);
        link.href = current.explorer + "/address/" + address;
        out.appendChild(link);
      });
  }

  function wallet(address) {
    if (CFG.alchemyKey && current.alchemy) return alchemyWallet(address);
    if (!current.blockscout) {
      var out = $("xs-results");
      out.innerHTML = "";
      out.appendChild(card("Wallet on " + current.name, [
        ["Address", address, current.explorer + "/address/" + address],
        ["Holdings", "Wallet browsing is live on Ethereum today — open the explorer for this network."]
      ]));
      return Promise.resolve();
    }
    $("xs-results").innerHTML = "";
    $("xs-results").appendChild(el("p", "cellbox", "Reading wallet holdings from the Ethereum indexer…"));
    return fetch(current.blockscout + "/api/v2/addresses/" + address + "/nft?type=ERC-721")
      .then(function (r) { return r.json(); })
      .then(function (d) {
        var out = $("xs-results");
        out.innerHTML = "";
        try {
        var items = (d.items || []);
        if (!items.length) {
          out.appendChild(el("p", "cellbox", "No NFTs found for that wallet on " + current.name + "."));
          return;
        }
        var grid = el("div", "xs-grid");
        items.slice(0, 60).forEach(function (it) {
          var meta = it.metadata || {};
          var b = el("div", "xs-nft cellbox");
          var src = meta.image || it.image_url || it.media_url;
          if (src) {
            var img = el("img", "xs-nft-img");
            img.src = gateway(src); img.alt = meta.name || "NFT"; img.loading = "lazy";
            b.appendChild(img);
          }
          var label = meta.name || (it.id ? "#" + String(it.id).slice(-6) : "NFT");
          b.appendChild(el("p", null, label));
          var col = it.token && it.token.name ? it.token.name : "";
          if (col) b.appendChild(el("p", "xs-muted", col));
          grid.appendChild(b);
        });
        out.appendChild(el("p", "cellbox", items.length + " NFTs held on " + current.name + "."));
        out.appendChild(grid);
        } catch (err) {
          out.appendChild(el("p", "cellbox xs-error", "Render failed: " + err.message));
        }
      })
      .catch(function () { fail("The indexer did not answer. Try the explorer link instead."); });
  }

  document.addEventListener("DOMContentLoaded", function () {
    cfgReady = fetch("data/nft-config.json", { cache: "no-store" })
      .then(function (r) { return r.json(); })
      .then(function (c) { CFG = c || {}; })
      .catch(function () { CFG = {}; });
    renderChips();
    $("xs-form").addEventListener("submit", function (e) {
      e.preventDefault();
      cfgReady.then(function () { run($("xs-input").value.trim()); });
    });
    try {
      var params = new URLSearchParams(location.search);
      var wanted = params.get("chain");
      if (wanted) {
        var match = CHAINS.filter(function (c) { return c.key === wanted; })[0];
        if (match) { current = match; renderChips(); }
      }
      var q = params.get("q");
      if (q) { $("xs-input").value = q; cfgReady.then(function () { run(q.trim()); }); }
      document.documentElement.setAttribute("data-chain", current.key);
    } catch (err) {
      document.documentElement.setAttribute("data-init-error", String(err && err.message || err));
    }
  });
})();
