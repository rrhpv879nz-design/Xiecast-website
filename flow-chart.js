/* Hourly settlement flow. Gaps stay gaps: a line through a missing hour is a measurement nobody took. */
(function () {
  "use strict";

  var state = { points: [], median: null, built: null };

  function money(v) {
    if (v >= 1e9) return "$" + (v / 1e9).toFixed(1) + "bn";
    if (v >= 1e6) return "$" + (v / 1e6).toFixed(1) + "m";
    if (v >= 1e3) return "$" + (v / 1e3).toFixed(0) + "k";
    return "$" + Math.round(v);
  }

  function median(values) {
    if (!values.length) return null;
    var s = values.slice().sort(function (a, b) { return a - b; });
    var mid = Math.floor(s.length / 2);
    return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  }

  function shortHour(hour) {
    return hour.slice(5, 10).replace("-", "/") + " " + hour.slice(11, 13) + "h";
  }

  function draw() {
    var canvas = document.getElementById("flow-chart");
    if (!canvas) return;
    var wrap = canvas.parentNode;
    var dpr = window.devicePixelRatio || 1;
    var w = wrap.clientWidth || 720;
    var h = 260;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    canvas.style.width = w + "px";
    canvas.style.height = h + "px";
    var ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    var pts = state.points;
    if (!pts.length) {
      ctx.fillStyle = "#8892a6";
      ctx.font = "14px system-ui, sans-serif";
      ctx.fillText("No hourly readings yet.", 16, 40);
      return;
    }

    var padL = 62, padR = 14, padT = 16, padB = 30;
    var plotW = w - padL - padR, plotH = h - padT - padB;
    var values = pts.filter(function (p) { return p.usd_per_minute != null; })
                    .map(function (p) { return p.usd_per_minute; });
    var max = Math.max.apply(null, values) * 1.12;
    var min = 0;
    var x = function (i) { return padL + (pts.length === 1 ? plotW / 2 : (i / (pts.length - 1)) * plotW); };
    var y = function (v) { return padT + plotH - ((v - min) / (max - min)) * plotH; };

    // grid and axis labels
    ctx.strokeStyle = "rgba(255,255,255,0.08)";
    ctx.fillStyle = "#8892a6";
    ctx.font = "11px system-ui, sans-serif";
    ctx.lineWidth = 1;
    for (var g = 0; g <= 4; g++) {
      var v = min + ((max - min) * g) / 4;
      var gy = Math.round(y(v)) + 0.5;
      ctx.beginPath(); ctx.moveTo(padL, gy); ctx.lineTo(w - padR, gy); ctx.stroke();
      ctx.fillText(money(v) + "/min", 6, gy + 4);
    }

    // median rule: a comparison, not a forecast
    if (state.median != null) {
      var my = Math.round(y(state.median)) + 0.5;
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = "rgba(255,196,0,0.75)";
      ctx.beginPath(); ctx.moveTo(padL, my); ctx.lineTo(w - padR, my); ctx.stroke();
      ctx.restore();
      ctx.fillStyle = "rgba(255,196,0,0.95)";
      ctx.fillText("median " + money(state.median), padL + 8, my - 6);
    }

    // the line, broken wherever an hour has no reading
    ctx.strokeStyle = "#4da3ff";
    ctx.lineWidth = 1.8;
    ctx.lineJoin = "round";
    var drawing = false;
    pts.forEach(function (p, i) {
      if (p.usd_per_minute == null) { drawing = false; return; }
      var px = x(i), py = y(p.usd_per_minute);
      if (!drawing) { ctx.beginPath(); ctx.moveTo(px, py); drawing = true; }
      else { ctx.lineTo(px, py); }
    });
    ctx.stroke();

    // corrected hours drawn hollow so a repaired series is visible
    pts.forEach(function (p, i) {
      if (p.usd_per_minute == null) return;
      if (p.corrected) {
        ctx.beginPath();
        ctx.arc(x(i), y(p.usd_per_minute), 3.2, 0, Math.PI * 2);
        ctx.fillStyle = "#0b1220"; ctx.fill();
        ctx.strokeStyle = "#ff9f43"; ctx.lineWidth = 1.6; ctx.stroke();
      }
    });

    // x labels: first, middle, last
    ctx.fillStyle = "#8892a6";
    ctx.font = "11px system-ui, sans-serif";
    [0, Math.floor(pts.length / 2), pts.length - 1].forEach(function (i, n) {
      var label = shortHour(pts[i].hour);
      var lx = x(i);
      if (n === 1) { ctx.textAlign = "center"; }
      else if (n === 2) { ctx.textAlign = "right"; }
      else { ctx.textAlign = "left"; }
      ctx.fillText(label, lx, h - 8);
    });
    ctx.textAlign = "left";
  }

  function tooltip(evt) {
    var canvas = document.getElementById("flow-chart");
    var tip = document.getElementById("flow-tip");
    if (!canvas || !tip || !state.points.length) return;
    var rect = canvas.getBoundingClientRect();
    var frac = (evt.clientX - rect.left - 62) / Math.max(1, rect.width - 76);
    var idx = Math.round(frac * (state.points.length - 1));
    idx = Math.max(0, Math.min(state.points.length - 1, idx));
    var p = state.points[idx];
    if (!p) return;
    var lines = ["<b>" + p.hour.replace("T", " ").replace("Z", " UTC") + "</b>"];
    if (p.usd_per_minute == null) {
      lines.push("No reading this hour — drawn as a gap.");
    } else {
      lines.push(money(p.usd_per_minute) + " per minute");
      if (p.transfers != null) lines.push(p.transfers.toLocaleString() + " transfers");
      if (p.machine_share_pct != null) {
        lines.push(p.machine_share_pct.toFixed(1) + "% on contracts (" +
                   p.coverage_pct.toFixed(1) + "% of value covered)");
      } else {
        lines.push("Machine share not measured this hour");
      }
      if (p.corrected) lines.push("Corrected: re-derived from chain history");
    }
    tip.innerHTML = lines.join("<br>");
    tip.style.opacity = "1";
    var left = Math.max(8, Math.min(rect.width - 210, evt.clientX - rect.left - 100));
    tip.style.left = left + "px";
    tip.style.top = "12px";
  }

  function render(data) {
    state.points = data.points || [];
    state.built = data.built || null;
    var values = state.points.filter(function (p) { return p.usd_per_minute != null; })
                            .map(function (p) { return p.usd_per_minute; });
    state.median = median(values);

    var caption = document.getElementById("flow-caption");
    if (caption) {
      var awaiting = data.awaiting_reread_hours || 0;
      var gaps = state.points.length - values.length - awaiting;
      caption.innerHTML =
        "<b>" + values.length + " hours measured</b> from " +
        (data.first || "").replace("T", " ").replace("Z", " UTC") + " to " +
        (data.last || "").replace("T", " ").replace("Z", " UTC") +
        (gaps > 0 ? " · " + gaps + " hour" + (gaps === 1 ? "" : "s") + " with no reading, drawn as gaps" : "") +
        (awaiting > 0 ? " · " + awaiting + " hour" + (awaiting === 1 ? "" : "s") +
          " withheld until a clean re-read, drawn as gaps rather than shown short" : "") +
        (state.built ? " · series built " + state.built.replace("T", " ").replace("Z", " UTC") : "");
    }
    draw();
  }

  document.addEventListener("DOMContentLoaded", function () {
    var canvas = document.getElementById("flow-chart");
    if (canvas) {
      canvas.addEventListener("mousemove", tooltip);
      canvas.addEventListener("mouseleave", function () {
        var tip = document.getElementById("flow-tip");
        if (tip) tip.style.opacity = "0";
      });
      window.addEventListener("resize", draw);
    }
    fetch("data/crypto/flow-series.json", { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(render)
      .catch(function (err) {
        var caption = document.getElementById("flow-caption");
        if (caption) caption.textContent = "The hourly series could not be loaded (" + err.message + "). Nothing is shown rather than an older copy presented as current.";
      });
  });
})();
