/* Near-instant top-250 prices without putting the CoinGecko key in the
 * browser. OKX's public WebSocket carries the ticks; Coinbase's public
 * exchange-rates endpoint covers the symbols OKX does not list. The paid
 * CoinGecko build remains the fallback and the source of the coin list. */
(function () {
  "use strict";
  var ws = null, ping = null, cbTimer = null, started = false, stopped = false;
  var wanted = {}, bySymbol = {}, onPrice = null, onStatus = null;
  var okxOk = false, cbOk = false;

  function setRows(rows) {
    wanted = {};
    (rows || []).forEach(function (r) {
      if (r && r.symbol) wanted[String(r.symbol).toUpperCase()] = 1;
    });
  }

  function emit(sym, price, change, source) {
    if (!wanted[sym] || !isFinite(price) || price <= 0) return;
    onPrice(sym, price, change, source);
  }

  function status() {
    if (onStatus) onStatus({ okx: okxOk, coinbase: cbOk });
  }

  function connect(args) {
    if (stopped || !args.length) return;
    try { if (ws) ws.close(); } catch (e) {}
    ws = new WebSocket("wss://ws.okx.com:8443/ws/v5/public");
    ws.onopen = function () {
      okxOk = true; status();
      for (var i = 0; i < args.length; i += 100) {
        ws.send(JSON.stringify({ op: "subscribe", args: args.slice(i, i + 100) }));
      }
      if (ping) clearInterval(ping);
      ping = setInterval(function () {
        if (ws && ws.readyState === 1) ws.send("ping");
      }, 25000);
    };
    ws.onmessage = function (ev) {
      var msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      (msg.data || []).forEach(function (t) {
        var sym = String(t.instId || "").split("-")[0].toUpperCase();
        var price = parseFloat(t.last);
        var open = parseFloat(t.open24h);
        emit(sym, price, open > 0 ? (price / open - 1) * 100 : null, "OKX");
      });
    };
    ws.onerror = function () { okxOk = false; status(); };
    ws.onclose = function () {
      okxOk = false; status();
      if (ping) { clearInterval(ping); ping = null; }
      if (!stopped) setTimeout(function () { connect(args); }, 5000);
    };
  }

  function pollCoinbase() {
    fetch("https://api.coinbase.com/v2/exchange-rates?currency=USD", { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (d) {
        cbOk = true; status();
        var rates = (d.data && d.data.rates) || {};
        Object.keys(wanted).forEach(function (sym) {
          var rate = parseFloat(rates[sym]);
          if (rate > 0) emit(sym, 1 / rate, null, "Coinbase");
        });
      })
      .catch(function () { cbOk = false; status(); });
  }

  function start(opts) {
    opts = opts || {};
    onPrice = opts.onPrice || function () {};
    onStatus = opts.onStatus || function () {};
    setRows(opts.rows || []);
    if (started) { status(); return; }
    started = true; stopped = false; bySymbol = {};
    fetch("https://www.okx.com/api/v5/market/tickers?instType=SPOT", { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (d) {
        var args = [];
        (d.data || []).forEach(function (t) {
          var inst = t.instId || "";
          if (inst.slice(-5) !== "-USDT") return;
          var sym = inst.slice(0, -5).toUpperCase();
          if (bySymbol[sym]) return;
          bySymbol[sym] = inst;
          args.push({ channel: "tickers", instId: inst });
        });
        okxOk = true; status();
        connect(args);
      })
      .catch(function () { okxOk = false; status(); });
    pollCoinbase();
    cbTimer = setInterval(pollCoinbase, 10000);
  }

  function stop() {
    stopped = true;
    if (ws) { try { ws.close(); } catch (e) {} ws = null; }
    if (ping) { clearInterval(ping); ping = null; }
    if (cbTimer) { clearInterval(cbTimer); cbTimer = null; }
    started = false; bySymbol = {};
  }

  window.XieFast = { start: start, setRows: setRows, stop: stop };
})();
