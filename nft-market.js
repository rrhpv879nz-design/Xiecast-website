/* The market table. Everything shown comes from data/nft/market.json, which is
 * written by scripts/fetch_nft_market.py. Nothing is invented here: a missing
 * price shows as a dash rather than a zero. */
(function () {
  "use strict";

  var state = { rows: [], chain: "all", query: "" };

  function money(value) {
    if (value == null) return "—";
    if (value >= 1e9) return "$" + (value / 1e9).toFixed(1) + "b";
    if (value >= 1e6) return "$" + (value / 1e6).toFixed(1) + "m";
    if (value >= 1e3) return "$" + Math.round(value / 1e3) + "k";
    return "$" + Math.round(value);
  }

  function shortAddress(address) {
    return address ? address.slice(0, 6) + "…" + address.slice(-4) : "";
  }

  function sparkline(points) {
    var svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "spark");
    svg.setAttribute("width", "64");
    svg.setAttribute("height", "22");
    svg.setAttribute("viewBox", "0 0 64 22");
    svg.setAttribute("aria-hidden", "true");
    if (!points || points.length < 2) return svg;
    var line = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
    var d = points.map(function (v, i) {
      return (i / (points.length - 1) * 62 + 1).toFixed(1) + "," + (20 - v * 18).toFixed(1);
    }).join(" ");
    line.setAttribute("points", d);
    line.setAttribute("fill", "none");
    line.setAttribute("stroke", points[points.length - 1] >= points[0] ? "#86efac" : "#fca5a5");
    line.setAttribute("stroke-width", "1.4");
    svg.appendChild(line);
    return svg;
  }

  function cell(text, className) {
    var td = document.createElement("td");
    if (className) td.className = className;
    if (text != null) td.textContent = text;
    return td;
  }

  function render() {
    var host = document.getElementById("table");
    host.textContent = "";
    var rows = state.rows.filter(function (row) {
      var chainOk = state.chain === "all" || row.platform === state.chain;
      var queryOk = !state.query || (row.name || "").toLowerCase().indexOf(state.query) !== -1;
      return chainOk && queryOk;
    });

    if (!rows.length) {
      var empty = document.createElement("p");
      empty.className = "cellbox";
      empty.textContent = "No collections match that.";
      host.appendChild(empty);
      return;
    }

    var table = document.createElement("table");
    table.className = "mkt";
    var head = document.createElement("thead");
    var headRow = document.createElement("tr");
    ["#", "", "Collection", "Floor", "24h", "Volume 24h", "Week", "Born"].forEach(function (label, i) {
      var th = document.createElement("th");
      th.textContent = label;
      if (i === 5 || i === 3) th.className = "num";
      if (i === 6 || i === 7) th.className = "hide-sm";
      headRow.appendChild(th);
    });
    head.appendChild(headRow);
    table.appendChild(head);

    var body = document.createElement("tbody");
    rows.forEach(function (row) {
      var tr = document.createElement("tr");

      tr.appendChild(cell(String(row.rank), "num"));

      var imageCell = document.createElement("td");
      if (row.image) {
        var img = document.createElement("img");
        img.src = row.image;
        img.alt = row.name + " logo";
        img.loading = "lazy";
        img.width = 40;
        img.height = 40;
        imageCell.appendChild(img);
      }
      tr.appendChild(imageCell);

      var nameCell = document.createElement("td");
      var name = document.createElement("span");
      name.className = "name";
      name.textContent = row.name;
      nameCell.appendChild(name);
      var sub = document.createElement("span");
      sub.className = "sub";
      sub.textContent = row.platform_name + (row.contract ? " · " + shortAddress(row.contract) : "");
      nameCell.appendChild(sub);
      tr.appendChild(nameCell);

      tr.appendChild(cell(money(row.floor_usd), "num"));

      var change = row.change_24h_pct;
      var changeCell = cell(change == null ? "—" : (change > 0 ? "+" : "") + change.toFixed(1) + "%",
        "num " + (change == null ? "" : change >= 0 ? "up" : "down"));
      tr.appendChild(changeCell);

      tr.appendChild(cell(money(row.volume_24h_usd), "num"));

      var sparkCell = document.createElement("td");
      sparkCell.className = "hide-sm";
      sparkCell.appendChild(sparkline(row.spark));
      tr.appendChild(sparkCell);

      var bornCell = cell(row.born || "—");
      bornCell.className = "hide-sm";
      tr.appendChild(bornCell);

      body.appendChild(tr);
    });
    table.appendChild(body);
    host.appendChild(table);
  }

  function buildChainChips(rows) {
    var host = document.getElementById("chains");
    var counts = {};
    rows.forEach(function (row) { counts[row.platform_name] = (counts[row.platform_name] || 0) + 1; });
    var names = Object.keys(counts).sort(function (a, b) { return counts[b] - counts[a]; });
    names.unshift("all");

    names.forEach(function (name) {
      var button = document.createElement("button");
      button.className = "chip-btn" + (name === "all" ? " on" : "");
      button.textContent = name === "all" ? "All chains" : name + " (" + counts[name] + ")";
      button.addEventListener("click", function () {
        state.chain = name === "all" ? "all" : name;
        host.querySelectorAll(".chip-btn").forEach(function (node) { node.classList.remove("on"); });
        button.classList.add("on");
        render();
      });
      host.appendChild(button);
    });
  }

  function boot(data) {
    state.rows = data.rows || [];
    buildChainChips(state.rows);
    document.getElementById("stamp").textContent =
      state.rows.length + " collections across " + Object.keys(data.chains || {}).length +
      " chains · counted " + data.generated_utc + " · prices from CoinGecko, birth dates read from the chain";
    document.getElementById("search").addEventListener("input", function (event) {
      state.query = event.target.value.trim().toLowerCase();
      render();
    });
    render();
  }

  document.addEventListener("DOMContentLoaded", function () {
    fetch("data/nft/market.json", { cache: "no-cache" })
      .then(function (response) { if (!response.ok) throw new Error(response.status); return response.json(); })
      .then(boot)
      .catch(function (error) {
        document.getElementById("table").textContent = "The table could not be loaded: " + error.message;
      });
  });
})();
