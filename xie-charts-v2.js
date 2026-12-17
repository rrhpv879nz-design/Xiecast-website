/*
 * XieCharts — HD canvas charts for XieCast.
 *
 * No library, no build step, no dependency. One renderer that draws the price
 * path, the seven-day median, a moving average, the volume-weighted reference
 * and, when the data is old, says so on the chart rather than hiding it.
 *
 * Rules this file keeps:
 *  - Every chart carries its source and the time the data was true.
 *  - A stale chart dims and says how old it is. It never pretends to be live.
 *  - No arrows, no traffic lights, no buy or sell wording. A chart describes.
 *  - Sharp on a phone and on a 4K screen: the canvas is scaled by devicePixelRatio.
 *
 * Usage:
 *   XieCharts.render(canvas, { series: [1,2,3], asOf: "2026-12-16T16:28:58Z",
 *                              source: "CoinGecko sparkline", staleHours: 7 });
 */
(function (global) {
  "use strict";

  var DEFAULTS = {
    line: "#38bdf8",
    fillTop: "rgba(56,189,248,0.30)",
    fillBottom: "rgba(56,189,248,0.02)",
    median: "#94a3b8",
    average: "#f59e0b",
    band: "rgba(248,113,113,0.12)",
    grid: "rgba(148,163,184,0.18)",
    text: "#94a3b8",
    crosshair: "rgba(226,232,240,0.55)",
    padding: { top: 18, right: 12, bottom: 40, left: 56 },
    font: "11px ui-monospace, SFMono-Regular, Menlo, monospace",
    averageWindow: 5,
    bandLast: 0,
    xLabels: null,
    overlays: [],
    levels: []
  };

  function merge(a, b) {
    var out = {}, k;
    for (k in a) if (Object.prototype.hasOwnProperty.call(a, k)) out[k] = a[k];
    for (k in b) if (Object.prototype.hasOwnProperty.call(b, k) && b[k] !== undefined) out[k] = b[k];
    return out;
  }

  function median(values) {
    if (!values.length) return null;
    var sorted = values.slice().sort(function (a, b) { return a - b; });
    var mid = Math.floor(sorted.length / 2);
    return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }

  function movingAverage(values, window) {
    var out = [], sum = 0, i;
    for (i = 0; i < values.length; i++) {
      sum += values[i];
      if (i >= window) sum -= values[i - window];
      out.push(i >= window - 1 ? sum / window : null);
    }
    return out;
  }

  function hoursSince(stamp, now) {
    if (!stamp) return null;
    var then = Date.parse(stamp);
    if (isNaN(then)) return null;
    return ((now || Date.now()) - then) / 3600000;
  }

  function ageLabel(hours) {
    if (hours === null) return "time unknown";
    if (hours < 1) return Math.round(hours * 60) + " min old";
    if (hours < 48) return Math.round(hours) + " h old";
    return Math.round(hours / 24) + " days old";
  }

  function fmtNumber(value, format) {
    if (format) return format(value);
    if (value === 0) return "0";
    var abs = Math.abs(value);
    if (abs >= 1e12) return (value / 1e12).toFixed(2) + "T";
    if (abs >= 1e9) return (value / 1e9).toFixed(2) + "B";
    if (abs >= 1e6) return (value / 1e6).toFixed(2) + "M";
    if (abs >= 1e3) return (value / 1e3).toFixed(2) + "k";
    if (abs >= 1) return value.toFixed(2);
    return value.toPrecision(3);
  }

  function sizeCanvas(canvas) {
    var rect = canvas.getBoundingClientRect();
    var dpr = global.devicePixelRatio || 1;
    var width = Math.max(80, Math.round(rect.width));
    var height = Math.max(60, Math.round(rect.height));
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
    var ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx: ctx, width: width, height: height };
  }

  function drawGrid(ctx, box, opts, lo, hi) {
    var steps = 4, i, y, value;
    ctx.save();
    ctx.font = opts.font;
    ctx.fillStyle = opts.text;
    ctx.strokeStyle = opts.grid;
    ctx.lineWidth = 1;
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    for (i = 0; i <= steps; i++) {
      y = box.top + (box.height * i) / steps;
      value = hi - ((hi - lo) * i) / steps;
      ctx.beginPath();
      ctx.moveTo(box.left, Math.round(y) + 0.5);
      ctx.lineTo(box.left + box.width, Math.round(y) + 0.5);
      ctx.stroke();
      ctx.fillText(fmtNumber(value, opts.format), box.left - 8, y);
    }
    ctx.restore();
  }

  function drawSeries(ctx, box, opts, points, lo, hi) {
    var xOf = function (i) { return box.left + (box.width * i) / (points.length - 1); };
    var yOf = function (v) { return box.top + box.height - ((v - lo) / (hi - lo)) * box.height; };

    if (opts.bandLast > 0 && points.length > opts.bandLast + 1) {
      var start = points.length - opts.bandLast - 1;
      ctx.save();
      ctx.fillStyle = opts.band;
      ctx.fillRect(xOf(start), box.top, xOf(points.length - 1) - xOf(start), box.height);
      ctx.restore();
    }

    var gradient = ctx.createLinearGradient(0, box.top, 0, box.top + box.height);
    gradient.addColorStop(0, opts.fillTop);
    gradient.addColorStop(1, opts.fillBottom);
    ctx.beginPath();
    ctx.moveTo(xOf(0), yOf(points[0]));
    var i;
    for (i = 1; i < points.length; i++) ctx.lineTo(xOf(i), yOf(points[i]));
    ctx.lineTo(xOf(points.length - 1), box.top + box.height);
    ctx.lineTo(xOf(0), box.top + box.height);
    ctx.closePath();
    ctx.fillStyle = gradient;
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(xOf(0), yOf(points[0]));
    for (i = 1; i < points.length; i++) ctx.lineTo(xOf(i), yOf(points[i]));
    ctx.strokeStyle = opts.line;
    ctx.lineWidth = 2;
    ctx.lineJoin = "round";
    ctx.stroke();

    return { xOf: xOf, yOf: yOf };
  }

  function drawReference(ctx, box, opts, value, colour, label, dashed) {
    if (value === null || isNaN(value)) return;
    var lo = box.lo, hi = box.hi;
    if (value < lo || value > hi) return;
    var y = box.top + box.height - ((value - lo) / (hi - lo)) * box.height;
    ctx.save();
    ctx.strokeStyle = colour;
    ctx.lineWidth = 1;
    if (dashed && ctx.setLineDash) ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(box.left, Math.round(y) + 0.5);
    ctx.lineTo(box.left + box.width, Math.round(y) + 0.5);
    ctx.stroke();
    if (ctx.setLineDash) ctx.setLineDash([]);
    ctx.font = opts.font;
    ctx.fillStyle = colour;
    ctx.textAlign = "left";
    ctx.textBaseline = "bottom";
    ctx.fillText(label, box.left + 4, y - 3);
    ctx.restore();
  }

  function drawAverage(ctx, box, opts, values, lo, hi) {
    var xOf = function (i) { return box.left + (box.width * i) / (values.length - 1); };
    var yOf = function (v) { return box.top + box.height - ((v - lo) / (hi - lo)) * box.height; };
    var started = false;
    ctx.save();
    ctx.beginPath();
    ctx.strokeStyle = opts.average;
    ctx.lineWidth = 1.5;
    ctx.globalAlpha = 0.9;
    values.forEach(function (v, i) {
      if (v === null) return;
      if (!started) { ctx.moveTo(xOf(i), yOf(v)); started = true; }
      else ctx.lineTo(xOf(i), yOf(v));
    });
    ctx.stroke();
    ctx.restore();
  }

  function drawXLabels(ctx, box, opts) {
    if (!opts.xLabels || !opts.xLabels.length) return;
    ctx.save();
    ctx.font = opts.font;
    ctx.fillStyle = opts.text;
    ctx.textBaseline = "top";
    ctx.textAlign = "left";
    ctx.fillText(opts.xLabels[0], box.left, box.top + box.height + 6);
    ctx.textAlign = "right";
    ctx.fillText(opts.xLabels[opts.xLabels.length - 1], box.left + box.width, box.top + box.height + 6);
    ctx.restore();
  }

  function drawFooter(ctx, box, opts, note) {
    ctx.save();
    ctx.font = opts.font;
    ctx.fillStyle = opts.text;
    ctx.textAlign = "left";
    ctx.textBaseline = "top";
    ctx.fillText(note, box.left, box.top + box.height + 21);
    ctx.restore();
  }

  function attachCrosshair(canvas, state) {
    if (canvas.__xieChart) {
      canvas.removeEventListener("pointermove", canvas.__xieChart.move);
      canvas.removeEventListener("pointerleave", canvas.__xieChart.leave);
    }
    var move = function (event) {
      var rect = canvas.getBoundingClientRect();
      var x = event.clientX - rect.left;
      var box = state.box, points = state.points;
      if (!box || !points || points.length < 2) return;
      var ratio = (x - box.left) / box.width;
      var index = Math.round(ratio * (points.length - 1));
      index = Math.max(0, Math.min(points.length - 1, index));
      state.draw(index);
    };
    var leave = function () { state.draw(null); };
    canvas.addEventListener("pointermove", move);
    canvas.addEventListener("pointerleave", leave);
    canvas.__xieChart = { move: move, leave: leave };
  }

  function render(canvas, options) {
    if (!canvas || !canvas.getContext) return null;
    var opts = merge(DEFAULTS, options || {});
    var series = (opts.series || []).filter(function (v) {
      return typeof v === "number" && isFinite(v);
    });
    if (series.length < 2) {
      var empty = sizeCanvas(canvas);
      empty.ctx.save();
      empty.ctx.font = opts.font;
      empty.ctx.fillStyle = opts.text;
      empty.ctx.fillText("Not enough points to draw a chart.", 8, 20);
      empty.ctx.restore();
      return null;
    }

    var state = { points: series, box: null };

    function drawOverlays(ctx, box) {
      (opts.overlays || []).forEach(function (overlay) {
        var line = (overlay.series || []);
        if (!line.length) return;
        ctx.save();
        ctx.strokeStyle = overlay.color || opts.average;
        ctx.lineWidth = overlay.width || 1.5;
        ctx.setLineDash(overlay.dash || []);
        ctx.beginPath();
        var started = false;
        for (var i = 0; i < line.length; i++) {
          var v = line[i];
          if (typeof v !== "number" || !isFinite(v)) { started = false; continue; }
          var x = box.left + (line.length === 1 ? 0 : (i / (line.length - 1)) * box.width);
          var y = box.top + box.height - ((v - box.lo) / (box.hi - box.lo)) * box.height;
          if (!started) { ctx.moveTo(x, y); started = true; } else { ctx.lineTo(x, y); }
        }
        ctx.stroke();
        ctx.restore();
      });

      (opts.levels || []).forEach(function (level) {
        var v = level.value;
        if (typeof v !== "number" || !isFinite(v)) return;
        if (v < box.lo || v > box.hi) return;
        var y = box.top + box.height - ((v - box.lo) / (box.hi - box.lo)) * box.height;
        ctx.save();
        ctx.strokeStyle = level.color || opts.grid;
        ctx.lineWidth = 1;
        ctx.setLineDash(level.dash || [4, 4]);
        ctx.beginPath();
        ctx.moveTo(box.left, y);
        ctx.lineTo(box.left + box.width, y);
        ctx.stroke();
        if (level.label) {
          ctx.setLineDash([]);
          ctx.fillStyle = level.color || opts.text;
          ctx.font = opts.font;
          ctx.fillText(level.label, box.left + 4, y - 4);
        }
        ctx.restore();
      });
    }

    function draw(hoverIndex) {
      var sized = sizeCanvas(canvas);
      var ctx = sized.ctx;
      var pad = opts.padding;
      var box = {
        left: pad.left,
        top: pad.top,
        width: Math.max(10, sized.width - pad.left - pad.right),
        height: Math.max(10, sized.height - pad.top - pad.bottom)
      };

      var lo = Math.min.apply(null, series);
      var hi = Math.max.apply(null, series);
      if (lo === hi) { lo = lo * 0.999; hi = hi * 1.001; }
      var padY = (hi - lo) * 0.08;
      lo -= padY;
      hi += padY;
      box.lo = lo;
      box.hi = hi;
      state.box = box;

      ctx.clearRect(0, 0, sized.width, sized.height);
      drawGrid(ctx, box, opts, lo, hi);
      var scale = drawSeries(ctx, box, opts, series, lo, hi);

      if (opts.averageWindow > 1) {
        drawAverage(ctx, box, opts, movingAverage(series, opts.averageWindow), lo, hi);
      }
      drawReference(ctx, box, opts, median(series), opts.median, "7-day median", true);
      drawOverlays(ctx, box);

      if (hoverIndex !== null && hoverIndex !== undefined) {
        var x = scale.xOf(hoverIndex);
        var y = scale.yOf(series[hoverIndex]);
        ctx.save();
        ctx.strokeStyle = opts.crosshair;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x, box.top);
        ctx.lineTo(x, box.top + box.height);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(x, y, 3.5, 0, Math.PI * 2);
        ctx.fillStyle = opts.line;
        ctx.fill();
        var text = fmtNumber(series[hoverIndex], opts.format);
        ctx.font = opts.font;
        var width = ctx.measureText(text).width + 12;
        var bx = Math.min(x + 8, box.left + box.width - width);
        ctx.fillStyle = "rgba(15,23,42,0.92)";
        ctx.fillRect(bx, box.top + 2, width, 18);
        ctx.fillStyle = "#e2e8f0";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(text, bx + 6, box.top + 11);
        ctx.restore();
      }

      var age = hoursSince(opts.asOf);
      var stale = opts.staleHours && age !== null && age > opts.staleHours;
      if (stale) {
        ctx.save();
        ctx.fillStyle = "rgba(15,23,42,0.55)";
        ctx.fillRect(box.left, box.top, box.width, box.height);
        ctx.fillStyle = "#fbbf24";
        ctx.font = opts.font;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("Data is " + ageLabel(age) + ". Not live.", box.left + box.width / 2, box.top + box.height / 2);
        ctx.restore();
      }

      drawXLabels(ctx, box, opts);

      var note = (opts.source ? opts.source : "Source not stated") +
        (age === null ? "" : " \u00b7 " + ageLabel(age));
      drawFooter(ctx, box, opts, note);
    }

    state.draw = draw;
    draw(null);
    attachCrosshair(canvas, state);

    if (global.ResizeObserver && !canvas.__xieResize) {
      canvas.__xieResize = new ResizeObserver(function () { draw(null); });
      canvas.__xieResize.observe(canvas);
    }
    return { redraw: function () { draw(null); } };
  }

  function spark(canvas, series, options) {
    return render(canvas, merge({
      padding: { top: 4, right: 4, bottom: 4, left: 4 },
      averageWindow: 0,
      staleHours: 0
    }, merge(options || {}, { series: series })));
  }

  global.XieCharts = { render: render, spark: spark, median: median, movingAverage: movingAverage };
})(window);
