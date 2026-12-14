/* The founders record: three separate truths per piece, never merged into one
 * flattering number. Artwork and metadata live here; ownership comes from the
 * chain. */
(function () {
  "use strict";

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function stat(value, label, note) {
    var box = el("div", "stat");
    box.appendChild(el("b", null, value));
    box.appendChild(el("span", null, label));
    if (note) box.appendChild(el("small", null, note));
    return box;
  }

  function render(record) {
    var stats = document.getElementById("stats");
    var counts = record.counts || {};
    var pct = record.percentages || {};

    stats.appendChild(stat(pct.art + "%", "Artwork held", counts.art + " of " + record.total + " crests drawn"));
    stats.appendChild(stat(pct.metadata + "%", "Metadata held", counts.metadata + " of " + record.total + " files"));
    stats.appendChild(stat(pct.metadata_matches + "%", "Metadata matches the set", "name, edition and traits line up"));
    stats.appendChild(stat(pct.on_chain + "%", "Read from the chain", counts.on_chain + " of " + record.total + " tokens"));

    var chain = record.chain || {};
    var chainBox = document.getElementById("chain");
    var lines = [
      ["Chain", chain.name ? chain.name + " (id " + chain.chain_id + ")" : "not chosen in this record"],
      ["Contract", chain.contract || "none yet"],
      ["Minted", chain.minted ? "yes" : "no"],
      ["Block read", chain.block || "—"]
    ];
    lines.forEach(function (pair) {
      var row = el("div", null);
      row.appendChild(document.createTextNode(pair[0] + ": "));
      row.appendChild(el("code", null, String(pair[1])));
      chainBox.appendChild(row);
    });

    var grid = document.getElementById("pieces");
    (record.pieces || []).forEach(function (piece) {
      var card = el("figure", "piece");
      var img = document.createElement("img");
      img.src = piece.file;
      img.alt = piece.name;
      img.loading = "lazy";
      img.width = 400;
      img.height = 400;
      card.appendChild(img);
      card.appendChild(el("p", null, "Nº " + String(piece.token).padStart(3, "0")));
      var held = el("span", "chip held", piece.art && piece.metadata ? "held" : "incomplete");
      card.appendChild(held);
      if (piece.status === "minted") {
        card.appendChild(el("span", "chip chain", "on chain"));
      }
      grid.appendChild(card);
    });

    document.getElementById("stamp").textContent =
      "Counted " + record.generated_utc + " · " + record.note;
  }

  document.addEventListener("DOMContentLoaded", function () {
    fetch("data/nft/record.json", { cache: "no-cache" })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(render)
      .catch(function (error) {
        document.getElementById("stats").appendChild(
          el("p", "cellbox", "The record could not be loaded: " + error.message));
      });
  });
})();
