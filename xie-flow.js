/* Flow chart and expert brief for one pool. Plain ES5, no build step.
 *
 * Draws three bands from the same window: the hourly close, the dollars traded
 * split by direction, and the net of the large trades. Beside it, the readings a
 * trader expects (RSI, MACD, Bollinger, stochastic, OBV, VWAP, volume profile,
 * Fibonacci) and the brief, which always states its confidence and its limits.
 */
(function (global) {
  var cache = { forecast: null, briefs: null, technicals: null, at: 0 };

  function getJSON(path) {
    return fetch(path, { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error(path + " " + r.status);
      return r.json();
    });
  }

  function load() {
    var now = Date.now();
    if (cache.forecast && now - cache.at < 60000) return Promise.resolve(cache);
    return Promise.all([
      getJSON("data/crypto/flow-forecast.json").catch(function () { return { pools: [] }; }),
      getJSON("data/crypto/expert-briefs.json").catch(function () { return { briefs: [] }; }),
      getJSON("data/crypto/technicals.json").catch(function () { return { pools: [] }; }),
      getJSON("data/crypto/flow-live.json").catch(function () { return { pools: [] }; })
    ]).then(function (parts) {
      cache.forecast = parts[0]; cache.briefs = parts[1]; cache.technicals = parts[2];
      cache.live = parts[3];
      cache.at = now;
      return cache;
    });
  }

  function find(list, key, symbol) {
    var wanted = String(symbol || "").toUpperCase();
    for (var i = 0; i < list.length; i++) {
      var item = list[i];
      if (String(item.label || "").toUpperCase() === wanted) return item;
      if (String(item.base || "").toUpperCase() === wanted) return item;
    }
    return null;
  }

  function usd(v) {
    if (v === null || v === undefined || !isFinite(v)) return "—";
    var a = Math.abs(v);
    if (a >= 1e9) return "$" + (v / 1e9).toFixed(2) + "B";
    if (a >= 1e6) return "$" + (v / 1e6).toFixed(2) + "M";
    if (a >= 1e3) return "$" + (v / 1e3).toFixed(0) + "k";
    return "$" + v.toFixed(0);
  }

  function num(v, dp) {
    if (v === null || v === undefined || !isFinite(v)) return "—";
    return Number(v).toFixed(dp === undefined ? 2 : dp);
  }

  function draw(canvas, closes, series) {
    var dpr = global.devicePixelRatio || 1;
    var cssW = canvas.clientWidth || 640;
    var cssH = 260;
    canvas.width = cssW * dpr; canvas.height = cssH * dpr;
    canvas.style.height = cssH + "px";
    var ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cssW, cssH);

    var pad = { left: 8, right: 8, top: 10, bottom: 18 };
    var w = cssW - pad.left - pad.right;
    var priceH = Math.round((cssH - pad.top - pad.bottom) * 0.56);
    var volH = Math.round((cssH - pad.top - pad.bottom) * 0.26);
    var whaleH = cssH - pad.top - pad.bottom - priceH - volH - 8;

    var n = closes.length;
    if (!n) return;
    var lo = Math.min.apply(null, closes), hi = Math.max.apply(null, closes);
    if (lo === hi) { lo -= 1; hi += 1; }
    var px = function (i) { return pad.left + (n === 1 ? w / 2 : (i / (n - 1)) * w); };
    var py = function (v) { return pad.top + priceH - ((v - lo) / (hi - lo)) * priceH; };

    // price
    ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 2; ctx.beginPath();
    for (var i = 0; i < n; i++) {
      var x = px(i), y = py(closes[i]);
      if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
    ctx.fillStyle = "#38bdf8";
    ctx.beginPath(); ctx.arc(px(n - 1), py(closes[n - 1]), 3, 0, Math.PI * 2); ctx.fill();

    // volume, split by direction
    var maxVol = 0;
    series.forEach(function (b) { maxVol = Math.max(maxVol, b.volume_usd || 0); });
    var volTop = pad.top + priceH + 6;
    var barW = Math.max(1, w / Math.max(1, series.length) - 1);
    series.forEach(function (b, idx) {
      var h = maxVol ? ((b.volume_usd || 0) / maxVol) * volH : 0;
      var bx = pad.left + (idx / Math.max(1, series.length)) * w;
      var buyH = b.volume_usd ? (b.buy_usd / b.volume_usd) * h : 0;
      ctx.fillStyle = "rgba(52,211,153,0.85)";
      ctx.fillRect(bx, volTop + volH - buyH, barW, buyH);
      ctx.fillStyle = "rgba(248,113,113,0.85)";
      ctx.fillRect(bx, volTop + volH - h, barW, h - buyH);
    });

    // whale net strip
    var whaleTop = volTop + volH + 6;
    var maxWhale = 0;
    series.forEach(function (b) { maxWhale = Math.max(maxWhale, Math.abs(b.whale_net_usd || 0)); });
    var mid = whaleTop + whaleH / 2;
    ctx.strokeStyle = "rgba(148,163,184,0.45)"; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(pad.left, mid); ctx.lineTo(pad.left + w, mid); ctx.stroke();
    series.forEach(function (b, idx) {
      var v = b.whale_net_usd || 0;
      var h = maxWhale ? (Math.abs(v) / maxWhale) * (whaleH / 2 - 1) : 0;
      var bx = pad.left + (idx / Math.max(1, series.length)) * w;
      ctx.fillStyle = v >= 0 ? "rgba(56,189,248,0.9)" : "rgba(251,146,60,0.9)";
      ctx.fillRect(bx, v >= 0 ? mid - h : mid, barW, h);
    });

    ctx.fillStyle = "rgba(148,163,184,0.9)"; ctx.font = "10px system-ui, sans-serif";
    ctx.fillText("price", pad.left, pad.top + 8);
    ctx.fillText("volume, buys green", pad.left, volTop + 9);
    ctx.fillText("large trades net", pad.left, whaleTop + 9);
  }

  function row(label, value, note) {
    var tr = document.createElement("tr");
    var th = document.createElement("th"); th.textContent = label; th.scope = "row";
    var td = document.createElement("td"); td.textContent = value;
    var tn = document.createElement("td"); tn.textContent = note || "";
    tr.appendChild(th); tr.appendChild(td); tr.appendChild(tn);
    return tr;
  }

  function renderReadings(host, t) {
    if (!t || !t.readings) return;
    var r = t.readings;
    var table = document.createElement("table");
    table.className = "flow-readings";
    var body = document.createElement("tbody");
    body.appendChild(row("RSI(14)", num(r.rsi, 1), "above 70 stretched, below 30 washed out"));
    body.appendChild(row("MACD", r.macd ? num(r.macd.histogram, 4) : "—", "histogram; sign is the lean"));
    body.appendChild(row("Bollinger %B", r.bollinger ? num(r.bollinger.percent_b, 2) : "—", "0 at the low band, 1 at the high"));
    body.appendChild(row("Stochastic", num(r.stochastic, 1), "close-only proxy"));
    body.appendChild(row("ATR proxy", num(r.atr_proxy, 4), "average hourly move, close to close"));
    body.appendChild(row("OBV", usd(r.obv), "volume on up hours minus down hours"));
    body.appendChild(row("VWAP", num(r.vwap, 4), "volume-weighted average price"));
    if (r.value_area) {
      body.appendChild(row("Value area", num(r.value_area.low, 4) + " – " + num(r.value_area.high, 4),
        "70% of the volume; control " + num(r.value_area.point_of_control, 4)));
    }
    if (r.fibonacci) {
      var f = r.fibonacci.levels;
      body.appendChild(row("Fibonacci 38.2 / 61.8", num(f["38.2"] || f["38"], 4) + " / " + num(f["61.8"] || f["61"], 4),
        "from the window high to the window low"));
    }
    if (r.levels) {
      body.appendChild(row("Support / resistance", num(r.levels.support, 4) + " / " + num(r.levels.resistance, 4),
        "rolling 10-hour low and high"));
    }
    table.appendChild(body);
    host.appendChild(table);
    var limit = document.createElement("p");
    limit.className = "flow-limit";
    limit.textContent = r.limits || "";
    host.appendChild(limit);
  }

  function renderBrief(host, b) {
    if (!b) return;
    var head = document.createElement("p");
    head.className = "flow-headline";
    head.textContent = b.headline;
    host.appendChild(head);

    if (b.next_hour_up !== null && b.next_hour_up !== undefined) {
      var prob = document.createElement("p");
      prob.className = "flow-prob";
      var card = b.scorecard || {};
      var edge = card.beats_base_rate ? "beat the base rate" : "did not beat the base rate";
      prob.textContent = "Next hour up: " + Math.round(b.next_hour_up * 100) + "% · confidence " +
        b.confidence + " · our model " + edge +
        (card.accuracy !== null && card.accuracy !== undefined
          ? " (" + Math.round(card.accuracy * 1000) / 10 + "% against " + Math.round(card.base_rate * 1000) / 10 + "% base)"
          : "");
      host.appendChild(prob);
    }

    var list = document.createElement("ul");
    list.className = "flow-evidence";
    (b.evidence || []).forEach(function (line) {
      var li = document.createElement("li"); li.textContent = line; list.appendChild(li);
    });
    host.appendChild(list);

    var limits = document.createElement("ul");
    limits.className = "flow-limits";
    (b.limits || []).forEach(function (line) {
      var li = document.createElement("li"); li.textContent = line; limits.appendChild(li);
    });
    host.appendChild(limits);

    var note = document.createElement("p");
    note.className = "flow-limit";
    note.textContent = b.note || "";
    host.appendChild(note);
  }

  function mount(container, coin) {
    if (!container || !coin) return;
    var symbol = coin.symbol || coin.base;
    load().then(function (data) {
      // The minute-refreshed file wins for the chart; the forecast keeps the brief.
      var pool = find((data.live && data.live.pools) || [], "label", symbol) ||
                 find(data.forecast.pools || [], "label", symbol);
      var brief = find(data.briefs.briefs || [], "label", symbol);
      var tech = find(data.technicals.pools || [], "label", symbol);
      if (!pool && !brief) return;

      var wrap = document.createElement("section");
      wrap.className = "flow-panel cellbox";
      var title = document.createElement("h3");
      title.textContent = "Pool flow, last " + ((pool && (pool.hours || (pool.series || []).length)) || 0) + " hours" +
        (data.live && data.live.generated_at ? " · read " + data.live.generated_at : "");
      wrap.appendChild(title);

      if (pool && pool.closes && pool.series && pool.closes.length > 2) {
        var cv = document.createElement("canvas");
        cv.style.width = "100%"; cv.style.display = "block";
        cv.setAttribute("role", "img");
        cv.setAttribute("aria-label", "Hourly close, volume by direction, and net large trades");
        wrap.appendChild(cv);
        draw(cv, pool.closes, pool.series);
        global.addEventListener("resize", function () { draw(cv, pool.closes, pool.series); });
      }

      var briefHost = document.createElement("div");
      renderBrief(briefHost, brief);
      wrap.appendChild(briefHost);

      var readingsHost = document.createElement("div");
      renderReadings(readingsHost, tech);
      wrap.appendChild(readingsHost);

      container.appendChild(wrap);
    }).catch(function () { /* a missing file must not break the token page */ });
  }

  global.XieFlow = { mount: mount, load: load };
})(window);
