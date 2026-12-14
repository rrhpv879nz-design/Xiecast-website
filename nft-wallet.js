/* The wallet finder. Reads every chain in parallel and shows what is actually
 * held, spam marked rather than deleted, so an old token cannot hide behind a
 * filter it did not ask for. */
(function () {
  "use strict";

  var CHAINS = [
    { key: "ethereum", label: "Ethereum", host: "https://eth-mainnet.g.alchemy.com" },
    { key: "base", label: "Base", host: "https://base-mainnet.g.alchemy.com" },
    { key: "polygon", label: "Polygon", host: "https://polygon-mainnet.g.alchemy.com" },
    { key: "optimism", label: "Optimism", host: "https://opt-mainnet.g.alchemy.com" },
    { key: "arbitrum", label: "Arbitrum", host: "https://arb-mainnet.g.alchemy.com" }
  ];

  var key = null;
  var items = [];

  function msg(text) {
    document.getElementById("msg").textContent = text;
  }

  function loadKey() {
    if (key) return Promise.resolve(key);
    return fetch("data/nft-config.json", { cache: "no-cache" })
      .then(function (r) { return r.json(); })
      .then(function (config) {
        key = config.alchemyKey || "";
        return key;
      })
      .catch(function () { key = ""; return ""; });
  }

  function fetchChain(chain, address) {
    if (!key) return Promise.resolve({ chain: chain, nfts: [], total: 0, note: "no key" });
    var url = chain.host + "/nft/v3/" + key + "/getNFTsForOwner?owner=" + encodeURIComponent(address) +
      "&withMetadata=true&pageSize=100";
    return fetch(url)
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (data) {
        var nfts = (data.ownedNfts || []).map(function (nft) {
          return {
            chain: chain.label,
            collection: (nft.contract && (nft.contract.name || nft.contract.symbol)) || "Unknown contract",
            contract: nft.contract && nft.contract.address,
            tokenId: nft.tokenId,
            tokenType: nft.contract && nft.contract.tokenType,
            name: nft.name || "",
            image: (nft.image && (nft.image.thumbnailUrl || nft.image.cachedUrl || nft.image.pngUrl)) || "",
            spam: !!(nft.contract && nft.contract.isSpam)
          };
        });
        return { chain: chain, nfts: nfts, total: data.totalCount || nfts.length };
      })
      .catch(function (error) {
        return { chain: chain, nfts: [], total: 0, note: "unavailable: " + error.message };
      });
  }

  function render() {
    var hideSpam = document.getElementById("hideSpam").checked;
    var hideAirdrops = document.getElementById("hideAirdrops").checked;
    var shown = items.filter(function (item) {
      if (hideSpam && item.spam) return false;
      if (hideAirdrops && !item.image) return false;
      return true;
    });

    var grid = document.getElementById("results");
    grid.textContent = "";
    shown.forEach(function (item) {
      var card = document.createElement("figure");
      card.className = "item" + (item.spam ? " spam" : "");

      if (item.image) {
        var img = document.createElement("img");
        img.src = item.image;
        img.alt = item.name || item.collection;
        img.loading = "lazy";
        img.onerror = function () { img.style.visibility = "hidden"; };
        card.appendChild(img);
      } else {
        var blank = document.createElement("div");
        blank.style.height = "0";
        card.appendChild(blank);
      }

      var meta = document.createElement("figcaption");
      meta.className = "meta";
      var coll = document.createElement("span");
      coll.className = "coll";
      coll.textContent = item.name || item.collection;
      meta.appendChild(coll);
      var token = document.createElement("span");
      token.className = "tok";
      token.textContent = item.collection + " · #" + item.tokenId + " · " + item.chain;
      meta.appendChild(token);
      card.appendChild(meta);
      grid.appendChild(card);
    });

    msg(shown.length + " shown" + (items.length !== shown.length ? " of " + items.length : "") + ".");
  }

  function lookup() {
    var address = document.getElementById("address").value.trim();
    if (!/^0x[a-fA-F0-9]{40}$/.test(address)) {
      msg("That does not look like a wallet address. It should start 0x and be forty characters long.");
      return;
    }
    msg("Reading five chains…");
    document.getElementById("results").textContent = "";
    document.getElementById("counts").textContent = "";

    loadKey().then(function () {
      if (!key) {
        msg("No Alchemy key is configured, so wallet browsing is switched off on this page.");
        return;
      }
      return Promise.all(CHAINS.map(function (chain) { return fetchChain(chain, address); }))
        .then(function (results) {
          items = [];
          var counts = document.getElementById("counts");
          results.forEach(function (result) {
            (result.nfts || []).forEach(function (nft) { items.push(nft); });
            var box = document.createElement("span");
            box.className = "count";
            box.innerHTML = "<b>" + (result.total || 0) + "</b> " + result.chain.label +
              (result.note ? " (" + result.note + ")" : "");
            counts.appendChild(box);
          });
          render();
        });
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    document.getElementById("go").addEventListener("click", lookup);
    document.getElementById("address").addEventListener("keydown", function (event) {
      if (event.key === "Enter") lookup();
    });
    document.getElementById("hideSpam").addEventListener("change", render);
    document.getElementById("hideAirdrops").addEventListener("change", render);
  });
})();
