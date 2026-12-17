/* Plain-language help bubbles.
 *
 * A small round "?" sits beside a heading or a column title. Pressing it opens a
 * short explanation in ordinary words, for someone who has never read a crypto
 * chart. Nothing here is advice and nothing is hidden behind the bubble: the
 * number is always visible, the bubble only says what the number means.
 *
 * Usage in HTML:  <span class="ex-bubble" data-explain="market-cap"></span>
 * Usage in JS:    XieExplain.attach(cellElement, "buys")
 */
(function (global) {
  "use strict";

  var TEXT = {
    "this-page": {
      title: "What this page is",
      lines: [
        "Three things sit here. The board lists coins with their price and size. " +
          "The flow table shows dollars actually moving through one trading pool on a chain. " +
          "The tools below read any token or wallet straight from the chain.",
        "Every panel says where its numbers come from and when it was last read. " +
          "If a panel cannot load, it says so instead of showing an old number as today's."
      ]
    },
    "moving-average": {
      title: "The two smooth lines (MA20 and MA50)",
      lines: [
        "MA means moving average. The orange line is the average price over the last 20 hours, " +
          "the purple line the average over the last 50 hours. Each point is the middle of the " +
          "price, so the line is calmer than the jagged price itself.",
        "Read it as a trend, not a signal. Price above the line means the last day has been " +
          "stronger than the last two days. Price below it means the reverse. That is all it says.",
        "Nobody knows where price goes next. A crossing line is a description of what already " +
          "happened, and plenty of them are followed by nothing at all."
      ]
    },
    "levels": {
      title: "The dashed lines (24 hour high and low)",
      lines: [
        "The red dashed line is the highest price in the last 24 hours. The green dashed line is " +
          "the lowest. Traders call these resistance and support because price has recently turned " +
          "near them.",
        "They are measured facts: this is where the price actually went. They are not walls and " +
          "they are not promises. Price goes through them all the time, especially on news.",
        "A simple way to use them: they tell you whether you are buying near the top of the recent " +
          "range or near the bottom, which is useful context before you decide anything."
      ]
    },
    "price": {
      title: "Price",
      lines: [
        "What one coin costs in US dollars right now, as the market last traded it.",
        "A price on its own tells you nothing about whether a coin is big, busy or safe. " +
          "That is what the next few columns are for."
      ]
    },
    "change": {
      title: "24 hour and 7 day change",
      lines: [
        "How much the price moved over the last day and the last week, as a percentage.",
        "+10% means it is a tenth more expensive than it was.",
        "A big move in one day is normal for a small coin and unusual for Bitcoin. " +
          "It is a description of the past, not a forecast."
      ]
    },
    "market-cap": {
      title: "Market cap",
      lines: [
        "Price multiplied by the number of coins in circulation. It is a rough size score.",
        "A coin at $1 with a trillion coins can be bigger than a coin at $30,000 with a " +
          "million coins. Price alone does not tell you size.",
        "Market cap is not money in the bank. It is what the last traded price implies."
      ]
    },
    "volume": {
      title: "24 hour volume",
      lines: [
        "The dollar value traded over the last day across the exchanges we can see.",
        "Thin volume means a small trade can move the price a long way, which cuts both ways."
      ]
    },
    "chain": {
      title: "Chain",
      lines: [
        "A chain is a separate public ledger with its own rules: Ethereum, Base, BNB Chain, " +
          "Arbitrum, Polygon, Avalanche, Optimism.",
        "The same coin can exist on several chains at once. They are separate copies with " +
          "separate prices, so the chain matters as much as the coin."
      ]
    },
    "pool": {
      title: "Pool",
      lines: [
        "A pool is a pot of two coins that anyone can trade against. A computer sets the " +
          "price from how much of each coin is in the pot, not a person.",
        "One pool is not the whole market for a coin. It is one shop among many, so the " +
          "table says which shop it is reading."
      ]
    },
    "traded": {
      title: "Traded",
      lines: [
        "The dollar value that passed through this one pool in the last few hours, read " +
          "from the swaps the pool itself published.",
        "\u201cNo swaps\u201d means the pool exists but nobody traded in that window. " +
          "That is a fact about the pool, not a judgement about the coin."
      ]
    },
    "buys": {
      title: "Buys vs sells",
      lines: [
        "Of the dollars that moved through this pool, how many were people buying the coin " +
          "rather than selling it.",
        "68% bought means buyers were the larger side. It does not mean the price must rise: " +
          "one large seller can outweigh many small buyers."
      ]
    },
    "whales": {
      title: "Large trades",
      lines: [
        "Swaps of $10,000 or more, and whether those big trades added to holdings or took out.",
        "A plus means the large trades ended up buying more than they sold. A minus means " +
          "the opposite. One big trade is not a trend."
      ]
    },
    "wallets": {
      title: "Top 3 wallets",
      lines: [
        "The share of this pool's trading done by its three busiest wallets.",
        "A high share means a few participants dominate. That is worth knowing, because a " +
          "few large holders can move a price quickly.",
        "It is not evidence that anyone did anything wrong."
      ]
    },
    "read": {
      title: "Read",
      lines: [
        "Opens the token in the explorer further down this page: name, symbol, decimals and " +
          "total supply, read straight from the contract on that chain.",
        "The small arrow beside it goes to the public explorer for the same address, where " +
          "you can check the record yourself."
      ]
    },
    "scan": {
      title: "Wallet and transaction scan",
      lines: [
        "Paste a wallet address to see its balance on each chain. Paste a transaction hash " +
          "to see whether it succeeded, in which block, and what it cost.",
        "Each chain is asked directly, so there is no middleman and no account to create."
      ]
    },
    "tiers": {
      title: "The four levels",
      lines: [
        "Free stays free: the board, the top 250 coins, the on-chain flow, the token explorer " +
          "and the wallet scan.",
        "The paid levels add the parts that cost us money to run and take work to prove: " +
          "deeper history, more coins, the experimental indicators with their track records, " +
          "alerts and exports.",
        "Nothing is sold as a signal. A level buys more evidence, not a promise."
      ]
    }
  };

  var open = null;

  function close() {
    if (open && open.parentNode) open.parentNode.removeChild(open);
    open = null;
  }

  function show(anchor, key) {
    var entry = TEXT[key];
    if (!entry) return;
    close();
    var box = document.createElement("div");
    box.className = "ex-pop";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-label", entry.title);

    var head = document.createElement("div");
    head.className = "ex-pop-head";
    var title = document.createElement("strong");
    title.textContent = entry.title;
    head.appendChild(title);
    var x = document.createElement("button");
    x.type = "button";
    x.className = "ex-pop-close";
    x.setAttribute("aria-label", "Close");
    x.textContent = "×";
    x.addEventListener("click", close);
    head.appendChild(x);
    box.appendChild(head);

    entry.lines.forEach(function (line) {
      var p = document.createElement("p");
      p.textContent = line;
      box.appendChild(p);
    });

    document.body.appendChild(box);
    var rect = anchor.getBoundingClientRect();
    var left = rect.left + window.scrollX;
    var top = rect.bottom + window.scrollY + 8;
    var width = box.offsetWidth || 320;
    if (left + width > window.scrollX + document.documentElement.clientWidth - 12) {
      left = Math.max(12, window.scrollX + document.documentElement.clientWidth - width - 12);
    }
    box.style.left = left + "px";
    box.style.top = top + "px";
    open = box;
  }

  function attach(anchor, key) {
    if (!anchor || !TEXT[key]) return anchor;
    var b = document.createElement("button");
    b.type = "button";
    b.className = "ex-bubble";
    b.textContent = "?";
    b.title = "What does this mean?";
    b.setAttribute("aria-label", TEXT[key].title);
    b.addEventListener("click", function (ev) {
      ev.preventDefault();
      ev.stopPropagation();
      if (open && open.dataset.key === key) { close(); return; }
      show(b, key);
      if (open) open.dataset.key = key;
    });
    anchor.appendChild(b);
    return b;
  }

  function boot() {
    var nodes = document.querySelectorAll("[data-explain]");
    for (var i = 0; i < nodes.length; i++) {
      attach(nodes[i], nodes[i].getAttribute("data-explain"));
    }
  }

  document.addEventListener("click", function (ev) {
    if (!open) return;
    if (ev.target.closest && ev.target.closest(".ex-pop")) return;
    if (ev.target.closest && ev.target.closest(".ex-bubble")) return;
    close();
  });
  document.addEventListener("keydown", function (ev) {
    if (ev.key === "Escape") close();
  });

  global.XieExplain = { attach: attach, close: close, text: TEXT };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})(window);
