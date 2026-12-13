/* XieScan — the multi-chain scanner.
 *
 * One implementation, three mounts, so they can never
 * disagree: the dedicated page (xiescan.html), the floating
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
    if (r.note) {
      container.appendChild(el("p", "xs-note cellbox", r.note));
    }
    container.appendChild(el("p", "xs-note cellbox",
      "These links open the explorers' own pages in a new " +
      "tab. XieScan fetched nothing and searched nothing — " +
      "you are checking the networks yourself, first-hand."));
    return r;
  }

  var XieScan = { detect: detect, renderResults: renderResults,
    EVM_CHAINS: EVM_CHAINS, BLOCKSCAN: BLOCKSCAN,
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
