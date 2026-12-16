/* XieCast weather globe: MapLibre globe projection with public hazard feeds. */
(function () {
  "use strict";

  var STYLE = "globe-style.json";
  var EMPTY = { type: "FeatureCollection", features: [] };
  var map;
  var container = document.getElementById("xie-globe");
  var statusEl = document.getElementById("globe-status");
  var errorEl = document.getElementById("globe-error");
  var groups = {
    earth: ["earth-raster"],
    daynight: ["daynight-fill", "sun-glow", "sun-core"],
    lights: ["city-light-glow", "city-light"],
    power: ["power-ring", "power-symbol"],
    hackers: ["hacker-glow", "hacker-spy", "hacker-count"],
    flood: ["flood-fill", "flood-line", "flood-symbol", "river-point", "rain-point"],
    quakes: ["quakes"],
    events: ["events", "event-storm", "event-labels"],
    wildfires: ["wildfire-area-fill", "wildfire-area-line", "wildfire-glow", "wildfire-symbol"],
    hotspots: ["hotspot-glow", "hotspot-point"],
    areas: ["area-fill", "area-line"],
    cities: ["city-temp", "city-labels"],
    towns: ["town-temp", "town-labels"],
    conditions: ["city-condition", "town-condition"],
    rain: ["city-rain"],
    snow: ["city-snow"],
    iss: ["iss", "iss-label"]
  };
  var counts = { flood: 0, river: 0, quakes: 0, events: 0, wildfires: 0, areas: 0, hotspots: 0, cities: 0, towns: 0, rain: 0, hackers: 0 };
  var floodFeatures = [];
  var powerOutages = [];
  var cityFC = { type: "FeatureCollection", features: [] };
  var townSearchPlaces = [];
  var popup = null;
  var ready = false;
  var readyQueue = [];

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (char) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char];
    });
  }

  function when(value) {
    if (!value) return "";
    var date = new Date(value);
    if (isNaN(date.getTime())) return String(value);
    return date.toISOString().replace("T", " ").slice(0, 16) + " UTC";
  }

  function setStatus(message) {
    if (statusEl) statusEl.textContent = message;
  }

  function fail(message) {
    if (errorEl) {
      errorEl.hidden = false;
      errorEl.textContent = message;
    }
    setStatus(message);
  }

  function getJSON(url) {
    return fetch(url, { cache: "no-store" }).then(function (response) {
      if (!response.ok) throw new Error("HTTP " + response.status);
      return response.json();
    });
  }

  function setData(id, data) {
    var source = map.getSource(id);
    if (source) source.setData(data);
  }

  function feature(geometry, properties) {
    return { type: "Feature", geometry: geometry, properties: properties };
  }

  function pointFeature(lat, lon, properties) {
    return feature({ type: "Point", coordinates: [Number(lon), Number(lat)] }, properties);
  }

  function layerGroup(name, visible) {
    (groups[name] || []).forEach(function (id) {
      if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", visible ? "visible" : "none");
    });
  }

  var cityPopupToken = 0;
  var cityPopupTimer = null;
  var popupRefreshTimer = null;
  var activePopupTab = "now";

  function pick() {
    for (var i = 0; i < arguments.length; i += 1) {
      var value = arguments[i];
      if (value !== null && value !== undefined && value !== "" && !(typeof value === "number" && isNaN(value))) return value;
    }
    return null;
  }

  function numberText(value, digits, suffix) {
    if (value === null || value === undefined || value === "") return "—";
    var number = Number(value);
    if (isNaN(number)) return "—";
    return (digits == null ? Math.round(number) : number.toFixed(digits)) + (suffix || "");
  }

  function weatherText(code) {
    if (code === null || code === undefined) return "";
    var value = Number(code);
    if (value === 0) return "Clear sky";
    if (value === 1) return "Mainly clear";
    if (value === 2) return "Partly cloudy";
    if (value === 3) return "Overcast";
    if (value === 45 || value === 48) return "Fog";
    if (value >= 51 && value <= 57) return "Drizzle";
    if (value >= 61 && value <= 67) return "Rain";
    if (value >= 71 && value <= 77) return "Snow";
    if (value >= 80 && value <= 82) return "Rain showers";
    if (value === 85 || value === 86) return "Snow showers";
    if (value >= 95) return "Thunderstorm";
    return "";
  }

  function conditionKey(code) {
    if (code === null || code === undefined || code === "") return "unknown";
    var value = Number(code);
    if (value === 0) return "clear";
    if (value === 1) return "mainly_clear";
    if (value === 2) return "partly_cloudy";
    if (value === 3) return "overcast";
    if (value === 45 || value === 48) return "fog";
    if (value === 51 || value === 53 || value === 55) return "drizzle";
    if (value === 56 || value === 57) return "freezing_drizzle";
    if (value === 61 || value === 63 || value === 65) return "rain";
    if (value === 66 || value === 67) return "freezing_rain";
    if (value === 71 || value === 73 || value === 75) return "snow";
    if (value === 77) return "snow_grains";
    if (value === 80 || value === 81 || value === 82) return "showers";
    if (value === 85 || value === 86) return "snow_showers";
    if (value === 95) return "storm";
    if (value === 96 || value === 99) return "storm_hail";
    return "unknown";
  }

  function iconKeyFor(key, gust, isDay) {
    var g = Number(gust);
    if (!isNaN(g) && g >= 60 && ["clear", "mainly_clear", "partly_cloudy", "overcast", "fog"].indexOf(key) !== -1) return "wind";
    if (Number(isDay) === 0 && NIGHT_ICON_KEYS[key]) return NIGHT_ICON_KEYS[key];
    return key || "unknown";
  }

  var CONDITION_ICON_KEYS = ["clear", "mainly_clear", "partly_cloudy", "overcast", "fog", "drizzle", "freezing_drizzle", "rain", "freezing_rain", "snow", "snow_grains", "showers", "snow_showers", "storm", "storm_hail", "wind", "unknown", "clear_night", "mainly_clear_night", "partly_cloudy_night", "overcast_night", "fog_night", "drizzle_night", "freezing_drizzle_night", "rain_night", "freezing_rain_night", "snow_night", "snow_grains_night", "showers_night", "snow_showers_night", "storm_night", "storm_hail_night"];

  var NIGHT_ICON_KEYS = {
    clear: "clear_night", mainly_clear: "mainly_clear_night", partly_cloudy: "partly_cloudy_night",
    overcast: "overcast_night", fog: "fog_night", drizzle: "drizzle_night",
    freezing_drizzle: "freezing_drizzle_night", rain: "rain_night", freezing_rain: "freezing_rain_night",
    snow: "snow_night", snow_grains: "snow_grains_night", showers: "showers_night",
    snow_showers: "snow_showers_night", storm: "storm_night", storm_hail: "storm_hail_night"
  };
  var conditionIconCache = {};

  function condCloud(ctx, cx, cy, scale, fill, stroke) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);
    ctx.beginPath();
    ctx.moveTo(-17, 9);
    ctx.bezierCurveTo(-25, 9, -24, -3, -14, -5);
    ctx.bezierCurveTo(-12, -16, 2, -18, 7, -10);
    ctx.bezierCurveTo(17, -14, 25, -5, 20, 4);
    ctx.bezierCurveTo(25, 11, 16, 15, 8, 15);
    ctx.lineTo(-10, 15);
    ctx.bezierCurveTo(-18, 15, -21, 11, -17, 9);
    ctx.closePath();
    ctx.fillStyle = fill || "#dbeafe";
    ctx.fill();
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1.4; ctx.stroke(); }
    ctx.restore();
  }

  function condSun(ctx, cx, cy, r) {
    ctx.save();
    ctx.fillStyle = "#fbbf24";
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#fde68a";
    ctx.lineWidth = 2;
    ctx.lineCap = "round";
    for (var i = 0; i < 8; i += 1) {
      var a = i * Math.PI / 4;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * (r + 4), cy + Math.sin(a) * (r + 4));
      ctx.lineTo(cx + Math.cos(a) * (r + 9), cy + Math.sin(a) * (r + 9));
      ctx.stroke();
    }
    ctx.restore();
  }

  function condMoon(ctx, cx, cy, r) {
    ctx.save();
    ctx.fillStyle = "#fef3c7";
    ctx.beginPath();
    ctx.arc(cx, cy, r, Math.PI * 0.25, Math.PI * 1.75, false);
    ctx.arc(cx + r * 0.45, cy - r * 0.12, r * 0.92, Math.PI * 1.75, Math.PI * 0.25, true);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#fde68a";
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();
  }

  function condStars(ctx, points, alpha) {
    ctx.save();
    ctx.fillStyle = "rgba(226,232,240," + (alpha == null ? 0.9 : alpha) + ")";
    points.forEach(function (p) {
      var x = p[0], y = p[1], r = p[2] || 1.3;
      ctx.beginPath();
      ctx.moveTo(x, y - r * 2);
      ctx.lineTo(x + r * 0.55, y - r * 0.55);
      ctx.lineTo(x + r * 2, y);
      ctx.lineTo(x + r * 0.55, y + r * 0.55);
      ctx.lineTo(x, y + r * 2);
      ctx.lineTo(x - r * 0.55, y + r * 0.55);
      ctx.lineTo(x - r * 2, y);
      ctx.lineTo(x - r * 0.55, y - r * 0.55);
      ctx.closePath();
      ctx.fill();
    });
    ctx.restore();
  }

  function condDrops(ctx, xs, y, len) {
    ctx.strokeStyle = "#38bdf8";
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    xs.forEach(function (x) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - 2, y + len);
      ctx.stroke();
    });
  }

  function condFlake(ctx, x, y, r) {
    ctx.strokeStyle = "#e0f2fe";
    ctx.lineWidth = 1.5;
    ctx.lineCap = "round";
    for (var i = 0; i < 3; i += 1) {
      var a = i * Math.PI / 3;
      ctx.beginPath();
      ctx.moveTo(x - Math.cos(a) * r, y - Math.sin(a) * r);
      ctx.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
      ctx.stroke();
    }
  }

  function condBolt(ctx, x, y, scale) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale || 1, scale || 1);
    ctx.fillStyle = "#facc15";
    ctx.beginPath();
    ctx.moveTo(5, 0);
    ctx.lineTo(-8, 15);
    ctx.lineTo(-1, 15);
    ctx.lineTo(-7, 28);
    ctx.lineTo(11, 10);
    ctx.lineTo(3, 10);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function condWind(ctx) {
    ctx.strokeStyle = "#7dd3fc";
    ctx.lineWidth = 2.8;
    ctx.lineCap = "round";
    [[9, 17, 31, 17], [7, 25, 24, 25], [13, 33, 35, 33]].forEach(function (line) {
      ctx.beginPath();
      ctx.moveTo(line[0], line[1]);
      ctx.quadraticCurveTo((line[0] + line[2]) / 2, line[1] - 5, line[2], line[3]);
      ctx.stroke();
    });
    ctx.beginPath();
    ctx.arc(33, 24, 5, Math.PI * 0.2, Math.PI * 1.5);
    ctx.stroke();
  }

  function drawConditionIcon(ctx, key) {
    ctx.clearRect(0, 0, 48, 48);
    ctx.fillStyle = "rgba(4,10,20,.58)";
    ctx.beginPath();
    ctx.arc(24, 24, 22, 0, Math.PI * 2);
    ctx.fill();
    if (key === "clear_night") {
      condMoon(ctx, 24, 24, 11);
      condStars(ctx, [[12, 12, 1.4], [36, 14, 1.2], [34, 34, 1.3], [13, 35, 1.1]], 0.95);
    } else if (key === "mainly_clear_night") {
      condMoon(ctx, 15, 15, 7);
      condCloud(ctx, 30, 29, 0.62, "#cbd5e1", "#64748b");
      condStars(ctx, [[35, 11, 1.2], [40, 20, 1.0], [11, 37, 1.1]], 0.9);
    } else if (key === "partly_cloudy_night") {
      condMoon(ctx, 16, 16, 7);
      condCloud(ctx, 28, 28, 0.72, "#cbd5e1", "#64748b");
      condStars(ctx, [[36, 12, 1.2], [10, 36, 1.1], [41, 28, 1.0]], 0.85);
    } else if (key === "overcast_night") {
      condCloud(ctx, 25, 21, 0.88, "#94a3b8", "#475569");
      condCloud(ctx, 29, 30, 0.52, "#64748b", "#334155");
      condStars(ctx, [[12, 10, 1.0], [37, 12, 1.0], [41, 31, 0.9]], 0.38);
    } else if (key === "fog_night") {
      condCloud(ctx, 24, 18, 0.72, "#94a3b8", "#475569");
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 2.2;
      ctx.lineCap = "round";
      [32, 38, 44].forEach(function (y) {
        ctx.beginPath();
        ctx.moveTo(10, y);
        ctx.lineTo(38, y);
        ctx.stroke();
      });
      condStars(ctx, [[12, 9, 1.0], [37, 10, 1.0], [41, 25, 0.9]], 0.38);
    } else if (key === "drizzle_night" || key === "freezing_drizzle_night") {
      condCloud(ctx, 24, 18, 0.76, "#cbd5e1", "#64748b");
      condDrops(ctx, [17, 24, 31], 32, 5);
      condStars(ctx, [[11, 10, 1.0], [38, 11, 1.0], [41, 30, 0.9]], 0.75);
      if (key === "freezing_drizzle_night") {
        ctx.fillStyle = "#bae6fd";
        ctx.beginPath();
        ctx.moveTo(39, 33);
        ctx.lineTo(43, 37);
        ctx.lineTo(39, 41);
        ctx.lineTo(35, 37);
        ctx.closePath();
        ctx.fill();
      }
    } else if (key === "rain_night" || key === "freezing_rain_night") {
      condCloud(ctx, 24, 18, 0.76, "#cbd5e1", "#64748b");
      condDrops(ctx, [16, 24, 32], 31, 9);
      condStars(ctx, [[11, 10, 1.0], [38, 11, 1.0], [41, 30, 0.9]], 0.75);
      if (key === "freezing_rain_night") {
        ctx.fillStyle = "#bae6fd";
        ctx.beginPath();
        ctx.moveTo(39, 33);
        ctx.lineTo(43, 37);
        ctx.lineTo(39, 41);
        ctx.lineTo(35, 37);
        ctx.closePath();
        ctx.fill();
      }
    } else if (key === "snow_night" || key === "snow_grains_night") {
      condCloud(ctx, 24, 18, 0.76, "#e2e8f0", "#94a3b8");
      if (key === "snow_night") {
        condFlake(ctx, 16, 36, 4);
        condFlake(ctx, 24, 39, 4);
        condFlake(ctx, 32, 36, 4);
      } else {
        ctx.fillStyle = "#e0f2fe";
        [[16, 36], [24, 39], [32, 36], [38, 42]].forEach(function (p) {
          ctx.beginPath();
          ctx.arc(p[0], p[1], 2, 0, Math.PI * 2);
          ctx.fill();
        });
      }
      condStars(ctx, [[11, 10, 1.0], [38, 11, 1.0], [41, 30, 0.9]], 0.75);
    } else if (key === "showers_night" || key === "snow_showers_night") {
      condMoon(ctx, 15, 15, 6);
      condCloud(ctx, 29, 24, 0.6, "#cbd5e1", "#64748b");
      if (key === "showers_night") condDrops(ctx, [23, 31, 37], 34, 7);
      else { condFlake(ctx, 23, 38, 3.2); condFlake(ctx, 32, 40, 3.2); condFlake(ctx, 39, 37, 3.2); }
      condStars(ctx, [[36, 10, 1.0], [10, 36, 0.9], [42, 28, 0.9]], 0.8);
    } else if (key === "storm_night" || key === "storm_hail_night") {
      condCloud(ctx, 24, 17, 0.8, "#94a3b8", "#475569");
      condBolt(ctx, 19, 27, 0.95);
      condStars(ctx, [[11, 9, 1.0], [37, 10, 1.0], [41, 27, 0.9]], 0.55);
      if (key === "storm_hail_night") {
        ctx.fillStyle = "#bae6fd";
        [[35, 37], [40, 42]].forEach(function (p) {
          ctx.beginPath();
          ctx.arc(p[0], p[1], 2.4, 0, Math.PI * 2);
          ctx.fill();
        });
      }
    } else if (key === "clear") {
      condSun(ctx, 24, 24, 11);
    } else if (key === "mainly_clear") {
      condSun(ctx, 16, 16, 7);
      condCloud(ctx, 30, 29, 0.62, "#dbeafe", "#93c5fd");
    } else if (key === "partly_cloudy") {
      condSun(ctx, 16, 16, 7);
      condCloud(ctx, 28, 28, 0.72, "#e2e8f0", "#94a3b8");
    } else if (key === "overcast") {
      condCloud(ctx, 25, 21, 0.88, "#cbd5e1", "#64748b");
      condCloud(ctx, 29, 30, 0.52, "#94a3b8", "#475569");
    } else if (key === "fog") {
      condCloud(ctx, 24, 18, 0.72, "#e2e8f0", "#94a3b8");
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 2.2;
      ctx.lineCap = "round";
      [32, 38, 44].forEach(function (y) {
        ctx.beginPath();
        ctx.moveTo(10, y);
        ctx.lineTo(38, y);
        ctx.stroke();
      });
    } else if (key === "drizzle" || key === "freezing_drizzle") {
      condCloud(ctx, 24, 18, 0.76, "#e2e8f0", "#94a3b8");
      condDrops(ctx, [17, 24, 31], 32, 5);
      if (key === "freezing_drizzle") {
        ctx.fillStyle = "#bae6fd";
        ctx.beginPath();
        ctx.moveTo(39, 33);
        ctx.lineTo(43, 37);
        ctx.lineTo(39, 41);
        ctx.lineTo(35, 37);
        ctx.closePath();
        ctx.fill();
      }
    } else if (key === "rain" || key === "freezing_rain") {
      condCloud(ctx, 24, 18, 0.76, "#dbeafe", "#93c5fd");
      condDrops(ctx, [16, 24, 32], 31, 9);
      if (key === "freezing_rain") {
        ctx.fillStyle = "#bae6fd";
        ctx.beginPath();
        ctx.moveTo(39, 33);
        ctx.lineTo(43, 37);
        ctx.lineTo(39, 41);
        ctx.lineTo(35, 37);
        ctx.closePath();
        ctx.fill();
      }
    } else if (key === "snow" || key === "snow_grains") {
      condCloud(ctx, 24, 18, 0.76, "#f1f5f9", "#bae6fd");
      if (key === "snow") {
        condFlake(ctx, 16, 36, 4);
        condFlake(ctx, 24, 39, 4);
        condFlake(ctx, 32, 36, 4);
      } else {
        ctx.fillStyle = "#e0f2fe";
        [[16, 36], [24, 39], [32, 36], [38, 42]].forEach(function (p) {
          ctx.beginPath();
          ctx.arc(p[0], p[1], 2, 0, Math.PI * 2);
          ctx.fill();
        });
      }
    } else if (key === "showers" || key === "snow_showers") {
      condSun(ctx, 15, 15, 6);
      condCloud(ctx, 29, 24, 0.6, "#e2e8f0", "#94a3b8");
      if (key === "showers") condDrops(ctx, [23, 31, 37], 34, 7);
      else { condFlake(ctx, 23, 38, 3.2); condFlake(ctx, 32, 40, 3.2); condFlake(ctx, 39, 37, 3.2); }
    } else if (key === "storm" || key === "storm_hail") {
      condCloud(ctx, 24, 17, 0.8, "#cbd5e1", "#64748b");
      condBolt(ctx, 19, 27, 0.95);
      if (key === "storm_hail") {
        ctx.fillStyle = "#bae6fd";
        [[35, 37], [40, 42]].forEach(function (p) {
          ctx.beginPath();
          ctx.arc(p[0], p[1], 2.4, 0, Math.PI * 2);
          ctx.fill();
        });
      }
    } else if (key === "wind") {
      condWind(ctx);
    } else {
      condCloud(ctx, 24, 18, 0.7, "#e2e8f0", "#94a3b8");
      ctx.fillStyle = "#fbbf24";
      ctx.font = "bold 20px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("?", 24, 40);
    }
  }

  function conditionIconDataUrl(key) {
    key = key || "unknown";
    if (conditionIconCache[key]) return conditionIconCache[key];
    var canvas = document.createElement("canvas");
    canvas.width = 48;
    canvas.height = 48;
    drawConditionIcon(canvas.getContext("2d"), key);
    conditionIconCache[key] = canvas.toDataURL();
    return conditionIconCache[key];
  }

  function compass(degrees) {
    if (degrees === null || degrees === undefined || isNaN(Number(degrees))) return "";
    var names = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
    return names[Math.round(Number(degrees) / 45) % 8];
  }

  function uvText(value) {
    if (value === null || value === undefined || isNaN(Number(value))) return "—";
    var uv = Number(value);
    var label = uv < 3 ? "Low" : uv < 6 ? "Moderate" : uv < 8 ? "High" : uv < 11 ? "Very high" : "Extreme";
    return uv.toFixed(1) + " · " + label;
  }

  function aqiText(value) {
    if (value === null || value === undefined || isNaN(Number(value))) return "—";
    var aqi = Number(value);
    var label = aqi <= 50 ? "Good" : aqi <= 100 ? "Moderate" : aqi <= 150 ? "Sensitive groups" : aqi <= 200 ? "Unhealthy" : aqi <= 300 ? "Very unhealthy" : "Hazardous";
    return Math.round(aqi) + " US AQI · " + label;
  }

  function shortTime(value) {
    if (!value) return "—";
    var text = String(value);
    return text.length > 15 ? text.slice(11, 16) : text;
  }

  function popupRow(label, value) {
    return "<div><span>" + esc(label) + "</span><b>" + esc(value) + "</b></div>";
  }

  function weatherShort(code) {
    if (code === null || code === undefined) return "—";
    var value = Number(code);
    if (value === 0) return "Clear";
    if (value === 1) return "Mainly clear";
    if (value === 2) return "Partly cloudy";
    if (value === 3) return "Cloudy";
    if (value === 45 || value === 48) return "Fog";
    if (value >= 51 && value <= 57) return "Drizzle";
    if (value >= 61 && value <= 67) return "Rain";
    if (value >= 71 && value <= 77) return "Snow";
    if (value >= 80 && value <= 82) return "Showers";
    if (value === 85 || value === 86) return "Snow showers";
    if (value >= 95) return "Storm";
    return "—";
  }

  function dayLabel(value) {
    var text = String(value || "");
    var date = new Date(text + "T00:00:00Z");
    if (isNaN(date.getTime())) return text || "—";
    return ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][date.getUTCDay()] + " " + text.slice(8, 10);
  }

  function popupTable(headers, rows) {
    var html = "<table class='xie-popup-table'><thead><tr>";
    headers.forEach(function (header) { html += "<th>" + esc(header) + "</th>"; });
    html += "</tr></thead><tbody>";
    rows.forEach(function (row) {
      html += "<tr>";
      row.forEach(function (cell) { html += "<td>" + esc(cell) + "</td>"; });
      html += "</tr>";
    });
    return html + "</tbody></table>";
  }

  function cityPopupHtml(props, live, cameras) {
    live = live || {};
    var name = props.name || String(props.headline || "City").split(",")[0];
    var country = props.country || "";
    var temp = pick(live.temp, props.temp, props.temp_c);
    var feels = pick(live.feels, props.apparent_c);
    var code = pick(live.code, props.weather_code);
    var condition = pick(weatherText(code), props.condition, props.description);
    var wind = pick(live.wind, props.wind_kmh);
    var gust = pick(live.gust, props.gust_kmh);
    var dir = pick(live.dir, props.wind_dir);
    var humidity = pick(live.humidity, props.humidity_pct);
    var rainNow = pick(live.rain, props.rain_1h, props.rain60);
    var rain24 = pick(live.rain24, props.rain_24h);
    var uv = live.uv;
    var aqi = pick(live.aqi, props.us_aqi);
    var pm25 = pick(live.pm25, props.pm2_5);
    var pm10 = pick(live.pm10, props.pm10);
    var cloud = live.cloud;
    var pressure = live.pressure;
    var snow = live.snow;
    var updated = pick(live.time, props.when);
    var windText = numberText(wind, 0, " km/h");
    if (dir !== null) windText += " " + compass(dir);
    if (gust !== null) windText += " · gust " + numberText(gust, 0, " km/h");
    var rainText = numberText(rainNow, 1, " mm");
    if (snow !== null && Number(snow) > 0) rainText += " · snow " + numberText(snow, 1, " cm");
    var hasForecast = (live.hourlyRows && live.hourlyRows.length) || (live.dailyRows && live.dailyRows.length);
    var hasTabs = hasForecast || (cameras && cameras.length);
    var iconKey = pick(props.icon_key, conditionKey(code));
    var iconUrl = conditionIconDataUrl(iconKey);
    var html = "<div class='xie-popup'>";
    html += "<div class='xie-popup-kicker'>" + (props.kind === "town" ? "Town weather" : "City weather") + "</div>";
    html += "<strong class='xie-popup-title'>" + esc(name) + (country ? ", " + esc(country) : "") + "</strong>";
    html += "<div class='xie-popup-main'><span class='xie-popup-temp'>" + numberText(temp, 0, "°C") + "</span><span class='xie-popup-cond'>" + (iconUrl ? "<img class='xie-popup-cond-icon' src='" + iconUrl + "' alt=''>" : "") + esc(condition || "Conditions unavailable") + "</span></div>";
    if (hasTabs) {
      html += "<div class='xie-popup-tabs' role='tablist'>";
      html += "<button type='button' class='xie-popup-tab is-on' data-popup-tab='now'>Now</button>";
      if (hasForecast) {
        html += "<button type='button' class='xie-popup-tab' data-popup-tab='hourly'>24 hours</button>";
        html += "<button type='button' class='xie-popup-tab' data-popup-tab='daily'>7 days</button>";
      }
      if (cameras && cameras.length) html += "<button type='button' class='xie-popup-tab' data-popup-tab='cameras'>Cameras</button>";
      html += "</div>";
      html += "<div data-popup-panel='now'>";
    }
    html += "<div class='xie-popup-grid'>";
    if (props.forecast_short) html += popupRow("Forecast", props.forecast_short);
    html += popupRow("Feels like", numberText(feels, 0, "°C"));
    html += popupRow("Wind", windText);
    html += popupRow("Rain now", rainText);
    html += popupRow("Rain 24 h", numberText(rain24, 1, " mm"));
    html += popupRow("Humidity", numberText(humidity, 0, "%"));
    html += popupRow("UV index", uvText(uv));
    html += popupRow("Air quality", aqiText(aqi));
    html += popupRow("PM2.5 / PM10", numberText(pm25, 1, " / ") + numberText(pm10, 1, " µg/m³"));
    html += popupRow("Cloud cover", numberText(cloud, 0, "%"));
    html += popupRow("Pressure", numberText(pressure, 0, " hPa"));
    html += popupRow("Dew point", numberText(live.dew, 0, "°C"));
    html += popupRow("Today high / low", numberText(live.high, 0, "°C") + " / " + numberText(live.low, 0, "°C"));
    html += popupRow("Rain chance", numberText(live.rainChance, 0, "%"));
    html += popupRow("Sunrise / sunset", shortTime(live.sunrise) + " / " + shortTime(live.sunset));
    if (props.camera_label) html += popupRow("Camera", props.camera_label);
    if (props.camera_checked) html += popupRow("Camera check", when(props.camera_checked));
    html += "</div>";
    if (hasTabs) html += "</div>";
    if (hasForecast) {
      html += "<div data-popup-panel='hourly' hidden>";
      html += popupTable(["Time", "Temp", "Rain", "Wind", "UV", "Sky"], (live.hourlyRows || []).map(function (row) {
        return [shortTime(row.time), numberText(row.temp, 0, "°"), numberText(row.rain, 1, " mm"), numberText(row.wind, 0, " km/h"), numberText(row.uv, 1, ""), weatherShort(row.code)];
      }));
      html += "<div class='xie-popup-note'>Next 24 hours, UTC. Rain in mm; wind in km/h; UV index.</div>";
      html += "</div>";
      html += "<div data-popup-panel='daily' hidden>";
      html += popupTable(["Day", "High / low", "Rain", "Wind", "UV", "Sky"], (live.dailyRows || []).map(function (row) {
        var rain = numberText(row.rain, 1, " mm");
        if (row.chance != null) rain += " (" + numberText(row.chance, 0, "%") + ")";
        return [dayLabel(row.date), numberText(row.high, 0, "°") + " / " + numberText(row.low, 0, "°"), rain, numberText(row.wind, 0, " km/h"), numberText(row.uv, 1, ""), weatherShort(row.code)];
      }));
      html += "<div class='xie-popup-note'>Next 7 days, UTC. Rain total in mm; chance in brackets.</div>";
      html += "</div>";
    }
    if (cameras && cameras.length) {
      html += "<div data-popup-panel='cameras' hidden>";
      html += "<div class='xie-popup-camera-head'>Cameras · " + esc(cameras[0].place || cameras[0].network || "network") + "</div>";
      html += "<div class='xie-popup-camera-grid'>";
      var cameraStamp = Date.now();
      cameras.slice(0, 4).forEach(function (cam) {
        var caption = (cam.name || "Camera") + " · " + (cam.place || cam.network || "");
        var still = cam.image_url + (cam.image_url.indexOf("?") < 0 ? "?" : "&") + "t=" + cameraStamp;
        html += "<button type='button' class='xie-popup-camera-item' data-camera-url='" + esc(still) + "' data-camera-caption='" + esc(caption) + "'>";
        html += "<img src='" + esc(still) + "' alt='" + esc(caption) + "' loading='lazy' onerror=\"this.style.display='none'\">";
        html += "<span>" + esc(cam.name || "Camera") + "</span></button>";
      });
      html += "</div>";
      html += "<div class='xie-popup-note'>Network cameras may not be this exact street. Click a still for full screen.</div>";
      html += "</div>";
    }
    if (updated) html += "<div class='xie-popup-note'>Updated " + esc(when(updated)) + ".</div>";
    html += "<div class='xie-popup-note'>" + (live.temp != null ? "Live Open-Meteo reading and forecast for this point." : "Fetching live temperature, wind, UV and forecast…") + "</div>";
    html += "</div>";
    return html;
  }

  function powerPopupHtml(props) {
    var title = props.headline || props.location || "Power outage";
    var html = "<div class='xie-popup'>";
    html += "<div class='xie-popup-kicker'>Power outage</div>";
    html += "<strong class='xie-popup-title'>" + esc(title) + "</strong>";
    html += "<div class='xie-popup-grid xie-popup-grid-one'>";
    if (props.type) html += popupRow("Type", props.type === "unplanned" ? "Unplanned" : "Planned");
    if (props.country) html += popupRow("Country", props.country);
    if (props.customers != null) html += popupRow("Customers", numberText(props.customers, 0, ""));
    if (props.network) html += popupRow("Network", props.network);
    if (props.source) html += popupRow("Source", props.source);
    if (props.status) html += popupRow("Status", props.status);
    if (props.started) html += popupRow("Started", props.started);
    if (props.restore) html += popupRow("Estimated restore", props.restore);
    if (props.postcodes) html += popupRow("Postcodes", props.postcodes);
    html += "</div>";
    if (props.description) html += "<div class='xie-popup-text'>" + esc(String(props.description)) + "</div>";
    if (props.url) html += "<a class='xie-popup-link' href='" + esc(props.url) + "' target='_blank' rel='noopener'>Official source</a>";
    html += "</div>";
    return html;
  }

  function startPopupRefresh(fn) {
    if (popupRefreshTimer) clearInterval(popupRefreshTimer);
    popupRefreshTimer = setInterval(fn, 300000);
  }

  function refreshFloodPopup(props) {
    fetch("data/flood-watch.json", { cache: "no-store" }).then(function (response) {
      if (!response.ok) throw new Error("flood " + response.status);
      return response.json();
    }).then(function (data) {
      if (!popup) return;
      var alerts = data.alerts || [];
      var found = null;
      for (var i = 0; i < alerts.length; i += 1) {
        if ((props.url && alerts[i].url === props.url) || (alerts[i].headline === props.headline && alerts[i].area === props.area)) { found = alerts[i]; break; }
      }
      if (!found) return;
      popup.setHTML(floodPopupHtml({
        kind: "flood", headline: found.headline || found.event, event: found.event, source: found.source,
        country: found.country, area: found.area, description: found.description, url: found.url,
        expires: found.expires, when: found.expires, severity: found.severity
      }));
    }).catch(function () {});
  }

  function refreshPowerPopup(props) {
    fetch("data/power/outages-world.json", { cache: "no-store" }).then(function (response) {
      if (!response.ok) throw new Error("power " + response.status);
      return response.json();
    }).then(function (data) {
      if (!popup) return;
      var rows = data.outages || [];
      var found = null;
      for (var i = 0; i < rows.length; i += 1) if (rows[i].id === props.id) { found = rows[i]; break; }
      if (!found) return;
      popup.setHTML(powerPopupHtml({
        id: found.id, network: found.network, country: found.country_name || found.country, source: found.source,
        type: found.type, customers: found.customers,
        location: found.location, source_url: found.source_url, status: found.status,
        started: found.started_local, restore: found.estimated_restore_local, postcodes: found.postcodes,
        headline: (found.location || "Power outage") + " — " + found.network,
        description: (found.type === "unplanned" ? "Unplanned" : "Planned") +
          " outage" + (found.customers ? ", " + found.customers + " customers" : "") +
          ". Source: " + found.network + ".",
        url: found.source_url
      }));
    }).catch(function () {});
  }

  function floodPopupHtml(props) {
    var title = props.event || props.headline || props.title || "Flood alert";
    var isRiver = props.kind === "river";
    var isRain = props.kind === "rain";
    var html = "<div class='xie-popup'>";
    html += "<div class='xie-popup-kicker'>" + (isRain ? "Rain watch" : (isRiver ? "River-flow watch" : "Flood alert")) + "</div>";
    html += "<strong class='xie-popup-title'>" + esc(title) + "</strong>";
    if (props.headline && props.headline !== title) html += "<div class='xie-popup-sub'>" + esc(props.headline) + "</div>";
    html += "<div class='xie-popup-grid xie-popup-grid-one'>";
    if (props.area) html += popupRow("Area", props.area);
    if (props.country) html += popupRow("Country", props.country);
    if (props.severity) html += popupRow("Severity", props.severity);
    if (props.source) html += popupRow("Source", props.source);
    if (props.expires || props.when) html += popupRow("Expires", when(props.expires || props.when));
    if (props.peak_m3s != null) html += popupRow("Model peak", numberText(props.peak_m3s, 2, " m³/s"));
    if (props.p75_m3s != null) html += popupRow("75th percentile", numberText(props.p75_m3s, 2, " m³/s"));
    if (props.ratio != null) html += popupRow("Ratio to 75th", "×" + numberText(props.ratio, 1, ""));
    if (props.rain_24h != null) html += popupRow("Rain next 24 h", numberText(props.rain_24h, 1, " mm"));
    if (props.rain_3h != null) html += popupRow("3 h max (48 h)", numberText(props.rain_3h, 1, " mm"));
    if (props.rain_1h != null) html += popupRow("1 h max (48 h)", numberText(props.rain_1h, 1, " mm"));
    html += "</div>";
    if (props.description) html += "<div class='xie-popup-text'>" + esc(String(props.description)) + "</div>";
    if (props.url) html += "<a class='xie-popup-link' href='" + esc(props.url) + "' target='_blank' rel='noopener'>Official source</a>";
    html += "</div>";
    return html;
  }

  function popupOffset(lngLat) {
    try {
      var height = map.getCanvas().clientHeight;
      var y = map.project(lngLat).y;
      if (y >= height * 0.5) return [0, -Math.min(380, Math.max(120, y - 20))];
    } catch (error) {}
    return [0, 10];
  }

  function closeCameraFullscreen() {
    var overlay = document.getElementById("xie-camera-full");
    if (overlay) overlay.style.display = "none";
    if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(function () {});
  }

  function openCameraFullscreen(url, caption) {
    if (!url) return;
    var overlay = document.getElementById("xie-camera-full");
    if (!overlay) {
      overlay = document.createElement("div");
      overlay.id = "xie-camera-full";
      overlay.style.cssText = "align-items:center;background:rgba(3,8,16,.97);display:none;flex-direction:column;inset:0;justify-content:center;padding:18px;position:fixed;z-index:2147483647;";
      overlay.innerHTML = "<button type='button' aria-label='Close camera' style='background:#ffffff;border:0;border-radius:999px;color:#0b1220;cursor:pointer;font-size:26px;line-height:1;padding:4px 12px;position:absolute;right:18px;top:18px;'>&times;</button>" +
        "<img alt='' style='border-radius:8px;box-shadow:0 20px 60px rgba(0,0,0,.6);height:86vh;object-fit:contain;width:94vw;'>" +
        "<div style='color:#e2e8f0;font:600 13px/1.4 system-ui,sans-serif;margin-top:10px;text-align:center;'></div>";
      overlay.querySelector("button").onclick = closeCameraFullscreen;
      overlay.addEventListener("click", function (event) { if (event.target === overlay) closeCameraFullscreen(); });
      document.addEventListener("keydown", function (event) { if (event.key === "Escape") closeCameraFullscreen(); });
      document.addEventListener("fullscreenchange", function () { if (!document.fullscreenElement) overlay.style.display = "none"; });
      document.body.appendChild(overlay);
    }
    overlay.querySelector("img").src = url;
    overlay.querySelector("div").textContent = caption || "";
    overlay.style.display = "flex";
    if (overlay.requestFullscreen) overlay.requestFullscreen().catch(function () {});
  }

  function wirePopupCameras(root) {
    var items = root.querySelectorAll("[data-camera-url]");
    Array.prototype.forEach.call(items, function (item) {
      item.onclick = function (event) {
        event.preventDefault();
        openCameraFullscreen(item.getAttribute("data-camera-url"), item.getAttribute("data-camera-caption"));
      };
    });
  }

  function wirePopupTabs() {
    if (!popup) return;
    var root = popup.getElement();
    if (!root) return;
    var tabs = root.querySelectorAll("[data-popup-tab]");
    var panels = root.querySelectorAll("[data-popup-panel]");
    if (!tabs.length) { wirePopupCameras(root); return; }
    function apply() {
      Array.prototype.forEach.call(tabs, function (tab) {
        tab.className = "xie-popup-tab" + (tab.getAttribute("data-popup-tab") === activePopupTab ? " is-on" : "");
      });
      Array.prototype.forEach.call(panels, function (panel) {
        panel.hidden = panel.getAttribute("data-popup-panel") !== activePopupTab;
      });
    }
    Array.prototype.forEach.call(tabs, function (tab) {
      tab.onclick = function () { activePopupTab = tab.getAttribute("data-popup-tab"); apply(); };
    });
    apply();
    wirePopupCameras(root);
  }

  function showPopup(html, lngLat, centered) {
    if (popup) popup.remove();
    activePopupTab = "now";
    popup = new maplibregl.Popup({ closeButton: true, offset: centered ? [0, 0] : popupOffset(lngLat), anchor: centered ? "center" : "top", maxWidth: "380px" })
      .setLngLat(lngLat)
      .setHTML(html)
      .addTo(map);
    if (centered && popup.getElement()) popup.getElement().classList.add("xie-city-popup");
    popup.on("close", function () {
      if (cityPopupTimer) { clearInterval(cityPopupTimer); cityPopupTimer = null; }
      if (popupRefreshTimer) { clearInterval(popupRefreshTimer); popupRefreshTimer = null; }
    });
    wirePopupTabs();
  }

  function fetchCityLive(lat, lon) {
    var forecastUrl = "https://api.open-meteo.com/v1/forecast?latitude=" + encodeURIComponent(lat) +
      "&longitude=" + encodeURIComponent(lon) +
      "&current=temperature_2m,relative_humidity_2m,dew_point_2m,apparent_temperature,precipitation,rain,showers,snowfall,weather_code,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,uv_index,is_day" +
      "&hourly=temperature_2m,precipitation,weather_code,wind_speed_10m,uv_index" +
      "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,wind_speed_10m_max,uv_index_max,sunrise,sunset" +
      "&past_days=1&forecast_days=7&timezone=UTC";
    var airUrl = "https://air-quality-api.open-meteo.com/v1/air-quality?latitude=" + encodeURIComponent(lat) +
      "&longitude=" + encodeURIComponent(lon) + "&current=pm2_5,pm10,us_aqi,european_aqi&timezone=UTC";
    var forecast = fetch(forecastUrl, { cache: "no-store" }).then(function (response) {
      if (!response.ok) throw new Error("weather " + response.status);
      return response.json();
    });
    var air = fetch(airUrl, { cache: "no-store" }).then(function (response) {
      if (!response.ok) throw new Error("air " + response.status);
      return response.json();
    }).catch(function () { return {}; });
    return Promise.all([forecast, air]).then(function (rows) {
      var f = rows[0] || {};
      var a = rows[1] || {};
      var current = f.current || {};
      var acurrent = a.current || {};
      var daily = f.daily || {};
      var hourly = f.hourly || {};
      var times = hourly.time || [];
      var values = hourly.precipitation || [];
      var hour = String(current.time || "").slice(0, 13);
      var end = times.length - 1;
      for (var i = 0; i < times.length; i += 1) if (String(times[i]).slice(0, 13) === hour) { end = i; break; }
      var rain24 = 0;
      for (var j = Math.max(0, end - 23); j <= end; j += 1) if (typeof values[j] === "number") rain24 += values[j];
      var today = String(current.time || "").slice(0, 10);
      var dayIndex = 0;
      for (var d = 0; d < (daily.time || []).length; d += 1) if (String(daily.time[d]).slice(0, 10) === today) { dayIndex = d; break; }
      var hourlyRows = [];
      for (var h = end; h < Math.min(end + 24, times.length); h += 1) {
        hourlyRows.push({ time: times[h], temp: (hourly.temperature_2m || [])[h], rain: (hourly.precipitation || [])[h], code: (hourly.weather_code || [])[h], wind: (hourly.wind_speed_10m || [])[h], uv: (hourly.uv_index || [])[h] });
      }
      var dailyRows = [];
      for (var k = dayIndex; k < Math.min(dayIndex + 7, (daily.time || []).length); k += 1) {
        dailyRows.push({ date: daily.time[k], code: (daily.weather_code || [])[k], high: (daily.temperature_2m_max || [])[k], low: (daily.temperature_2m_min || [])[k], rain: (daily.precipitation_sum || [])[k], chance: (daily.precipitation_probability_max || [])[k], wind: (daily.wind_speed_10m_max || [])[k], uv: (daily.uv_index_max || [])[k] });
      }
      return {
        temp: current.temperature_2m, feels: current.apparent_temperature,
        code: current.weather_code, wind: current.wind_speed_10m, gust: current.wind_gusts_10m,
        dir: current.wind_direction_10m, humidity: current.relative_humidity_2m,
        rain: current.precipitation, rain24: Math.round(rain24 * 10) / 10,
        snow: current.snowfall, cloud: current.cloud_cover, pressure: current.pressure_msl,
        uv: current.uv_index, aqi: acurrent.us_aqi, pm25: acurrent.pm2_5, pm10: acurrent.pm10,
        dew: current.dew_point_2m, high: (daily.temperature_2m_max || [])[dayIndex],
        low: (daily.temperature_2m_min || [])[dayIndex],
        rainChance: (daily.precipitation_probability_max || [])[dayIndex],
        sunrise: (daily.sunrise || [])[dayIndex], sunset: (daily.sunset || [])[dayIndex],
        hourlyRows: hourlyRows, dailyRows: dailyRows,
        time: current.time
      };
    });
  }

  function fetchCityCameras(name, network) {
    if (!network) return Promise.resolve([]);
    return fetch("data/city-cameras.json", { cache: "no-store" }).then(function (response) {
      if (!response.ok) throw new Error("cameras " + response.status);
      return response.json();
    }).then(function (data) {
      return ((data && data.cities) || {})[name] || [];
    }).catch(function () { return []; });
  }

  function cityPopup(props, lngLat) {
    var token = ++cityPopupToken;
    var lat = pick(props.lat, props.latitude);
    var lon = pick(props.lon, props.longitude);
    showPopup(cityPopupHtml(props, null), lngLat, true);
    if (lat === null || lon === null) return;
    function load(initial) {
      Promise.all([fetchCityLive(lat, lon), fetchCityCameras(props.name, props.camera_network)]).then(function (rows) {
        if (token !== cityPopupToken || !popup) return;
        popup.setHTML(cityPopupHtml(props, rows[0], rows[1]));
        wirePopupTabs();
      }).catch(function () {
        if (initial && token === cityPopupToken && popup) {
          popup.setHTML(cityPopupHtml(props, {}, []));
          wirePopupTabs();
        }
      });
    }
    load(true);
    if (cityPopupTimer) clearInterval(cityPopupTimer);
    cityPopupTimer = setInterval(function () { load(false); }, 300000);
  }

  function hackerPopupHtml(props) {
    var reports = [];
    try { reports = JSON.parse(props.reports || "[]"); } catch (error) { reports = []; }
    var items = reports.map(function (report) {
      return "<li><a href='" + esc(report.source_url) + "' target='_blank' rel='noopener'>" + esc(report.title) + "</a>" +
        "<span>" + esc(report.source) + " · " + esc(when(report.published)) + "</span></li>";
    }).join("");
    var html = "<div class='xie-popup'>";
    html += "<div class='xie-popup-kicker'>Reported cyber incidents · last 24 h</div>";
    html += "<strong class='xie-popup-title'>" + esc(props.country || "Reported country") + "</strong>";
    html += "<div class='xie-popup-sub'>" + esc(props.count) + " report" + (Number(props.count) === 1 ? "" : "s") + " in the last 24 hours</div>";
    if (items) html += "<ul class='xie-popup-list'>" + items + "</ul>";
    html += "<div class='xie-popup-note'>Rough country location from the news report, not the attacker's location. Reports are unverified.</div>";
    html += "<a class='xie-popup-link' href='hacker-tracker.html'>Open the full Hacker Tracker</a>";
    html += "</div>";
    return html;
  }

  function alertAreaPopupHtml(props) {
    var typeNames = { FL: "Flood", TC: "Tropical cyclone", VO: "Volcano", WF: "Wildfire", EQ: "Earthquake", TS: "Tsunami" };
    var type = typeNames[props.eventtype] || props.eventtype || "Hazard";
    var detail = [type, props.alertlevel || "Alert"];
    if (props.country) detail.push(props.country);
    if (props.fromdate) detail.push("from " + when(props.fromdate));
    if (props.todate) detail.push("to " + when(props.todate));
    if (props.severitytext) detail.push(props.severitytext);
    var html = "<div class='xie-popup'>";
    html += "<div class='xie-popup-kicker'>Published alert area · GDACS</div>";
    html += "<strong class='xie-popup-title'>" + esc(props.name || type) + "</strong>";
    html += "<div class='xie-popup-sub'>" + esc(detail.join(" · ")) + "</div>";
    html += "<div class='xie-popup-note'>This is the publisher's alert area, not a measured flood, fire or wind footprint. Check the official source before acting.</div>";
    if (props.url) html += "<a class='xie-popup-link' href='" + esc(props.url) + "' target='_blank' rel='noopener'>Open the official source</a>";
    html += "</div>";
    return html;
  }

  function hotspotPopupHtml(props) {
    var detail = [];
    if (props.frp != null) detail.push(Number(props.frp).toFixed(1) + " MW fire radiative power");
    if (props.confidence != null) detail.push(Number(props.confidence) + "% confidence");
    if (props.acq_utc) detail.push(when(props.acq_utc));
    if (props.satellite) detail.push(props.satellite);
    if (props.nearest_place) detail.push("near " + props.nearest_place + (props.distance_km != null ? " (" + Number(props.distance_km).toFixed(0) + " km)" : ""));
    var html = "<div class='xie-popup'>";
    html += "<div class='xie-popup-kicker'>Satellite hotspot · NASA FIRMS</div>";
    html += "<strong class='xie-popup-title'>Thermal detection</strong>";
    html += "<div class='xie-popup-sub'>" + esc(detail.join(" · ")) + "</div>";
    html += "<div class='xie-popup-note'>A 1 km MODIS thermal anomaly. It can be a wildfire, crop burning or industrial heat. It is not a measured fire perimeter.</div>";
    html += "<a class='xie-popup-link' href='https://firms.modaps.eosdis.nasa.gov/' target='_blank' rel='noopener'>Open NASA FIRMS</a>";
    html += "</div>";
    return html;
  }
  function wildfirePopupHtml(props) {
    var alert = props.alertlevel || "Open";
    var detail = [alert];
    if (props.country) detail.push(props.country);
    if (props.nearest_place) detail.push("near " + props.nearest_place + (props.distance_km != null ? " (" + Number(props.distance_km).toFixed(0) + " km)" : "") + (props.location_scope === "gdacs_bbox_centre" ? " from the box centre" : ""));
    if (props.published) detail.push("reported " + when(props.published));
    if (props.severity) detail.push(props.severity);
    var html = "<div class='xie-popup'>";
    html += "<div class='xie-popup-kicker'>Wildfire notification · " + esc(props.source || "GDACS") + "</div>";
    html += "<strong class='xie-popup-title'>" + esc(props.headline || "Forest fire") + "</strong>";
    html += "<div class='xie-popup-sub'>" + esc(detail.join(" · ")) + "</div>";
    if (props.description) html += "<div class='xie-popup-text'>" + esc(String(props.description).slice(0, 1200)) + "</div>";
    if (props.bbox && props.bbox.length === 4) {
      html += "<div class='xie-popup-note'>The red box is the GDACS notification bounding box, not a measured fire perimeter. The point is the published fire location.</div>";
    }
    html += "<div class='xie-popup-note'>Green is a low-impact notification, not a no-risk statement. This is a relay, not an evacuation order.</div>";
    if (props.url) html += "<a class='xie-popup-link' href='" + esc(props.url) + "' target='_blank' rel='noopener'>Open the official source</a>";
    if (props.latitude != null && props.longitude != null) {
      html += "<a class='xie-popup-link' href='https://www.openstreetmap.org/#map=12/" + encodeURIComponent(props.latitude) + "/" + encodeURIComponent(props.longitude) + "' target='_blank' rel='noopener'>Find nearby fire stations on OSM</a>";
      html += "<div class='xie-popup-note'>Mapped fire stations are not confirmation of which service is fighting this fire. Follow the local emergency service.</div>";
    }
    html += "<a class='xie-popup-link' href='hazards-wildfires.html'>Open the wildfire board</a>";
    html += "</div>";
    return html;
  }

  function popupFor(event) {
    if (!event.features || !event.features.length) return;
    var feature = event.features[0];
    var props = feature.properties || {};
    var layerId = feature.layer && feature.layer.id;
    if (layerId === "city-temp" || layerId === "city-labels" || layerId === "city-snow" || layerId === "city-rain" || layerId === "city-condition" || layerId === "town-temp" || layerId === "town-labels" || layerId === "town-condition" || layerId === "town-hit") {
      cityPopup(props, event.lngLat);
      return;
    }
    if (layerId === "flood-symbol" || layerId === "flood-fill" || layerId === "flood-line" || layerId === "river-point" || layerId === "rain-point") {
      showPopup(floodPopupHtml(props), event.lngLat);
      if (props.kind === "flood") startPopupRefresh(function () { refreshFloodPopup(props); });
      return;
    }
    if (layerId === "power-ring" || layerId === "power-symbol") {
      showPopup(powerPopupHtml(props), event.lngLat);
      startPopupRefresh(function () { refreshPowerPopup(props); });
      return;
    }
    if (layerId === "hacker-glow" || layerId === "hacker-spy" || layerId === "hacker-count") {
      showPopup(hackerPopupHtml(props), event.lngLat);
      return;
    }
    if (layerId === "wildfire-glow" || layerId === "wildfire-symbol" || layerId === "wildfire-area-fill" || layerId === "wildfire-area-line") {
      showPopup(wildfirePopupHtml(props), event.lngLat);
      return;
    }
    if (layerId === "hotspot-glow" || layerId === "hotspot-point") {
      showPopup(hotspotPopupHtml(props), event.lngLat);
      return;
    }
    if (layerId === "area-fill" || layerId === "area-line") {
      showPopup(alertAreaPopupHtml(props), event.lngLat);
      return;
    }
    var title = props.headline || props.title || props.name || props.event || "Map feature";
    var detail = [];
    if (props.source) detail.push(props.source);
    if (props.category) detail.push(props.category);
    if (props.country) detail.push(props.country);
    if (props.area) detail.push(props.area);
    if (props.mag != null) detail.push("M" + Number(props.mag).toFixed(1));
    if (props.depth != null) detail.push(Number(props.depth).toFixed(1) + " km deep");
    if (props.severity) detail.push(props.severity);
    if (props.status) detail.push(props.status);
    if (props.customers != null) detail.push(Number(props.customers).toLocaleString() + " customers");
    if (props.network) detail.push(props.network);
    if (props.peak_m3s != null) detail.push("peak " + Number(props.peak_m3s).toFixed(1) + " m³/s");
    if (props.p75_m3s != null) detail.push("75th pct " + Number(props.p75_m3s).toFixed(1) + " m³/s");
    if (props.ratio != null) detail.push("×" + Number(props.ratio).toFixed(1) + " 75th pct");
    if (props.expires) detail.push("expires " + when(props.expires));
    if (props.felt != null) detail.push("felt by " + Number(props.felt).toLocaleString());
    if (props.tsunami) detail.push("tsunami flag");
    if (props.alert) detail.push("alert " + props.alert);
    if (props.temp != null) detail.push(Math.round(Number(props.temp)) + "°C");
    if (props.condition) detail.push(props.condition);
    if (props.rain60 != null && Number(props.rain60) > 0) detail.push(Number(props.rain60).toFixed(1) + " mm next hour");
    if (props.when) detail.push(when(props.when));
    var html = "<div class='xie-popup'><strong class='xie-popup-title'>" + esc(title) + "</strong>";
    if (detail.length) html += "<div class='xie-popup-sub'>" + esc(detail.join(" · ")) + "</div>";
    if (props.description) html += "<div class='xie-popup-text'>" + esc(String(props.description).slice(0, 1400)) + "</div>";
    if (props.url) html += "<a class='xie-popup-link' href='" + esc(props.url) + "' target='_blank' rel='noopener'>Official source</a>";
    html += "</div>";
    showPopup(html, event.lngLat);
  }

  function nearestTown(point) {
    if (!map.getSource("towns")) return null;
    var features = map.querySourceFeatures("towns");
    var best = null;
    var bestDistance = 26 * 26;
    for (var i = 0; i < features.length; i += 1) {
      var feature = features[i];
      if (!feature.geometry || !feature.geometry.coordinates) continue;
      var projected = map.project(feature.geometry.coordinates);
      var dx = projected.x - point.x;
      var dy = projected.y - point.y;
      var distance = dx * dx + dy * dy;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = feature;
      }
    }
    return best;
  }

  function addSources() {
    if (!map.getSource("earth")) {
      map.addSource("earth", {
        type: "raster",
        tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
        tileSize: 256,
        maxzoom: 18,
        attribution: "Esri, Maxar, Earthstar Geographics"
      });
    }
    map.addSource("daynight", { type: "geojson", data: EMPTY });
    map.addSource("sun", { type: "geojson", data: EMPTY });
    map.addSource("flood", { type: "geojson", data: EMPTY });
    map.addSource("quakes", { type: "geojson", data: EMPTY });
    map.addSource("events", { type: "geojson", data: EMPTY });
    map.addSource("wildfires", { type: "geojson", data: EMPTY });
    map.addSource("areas", { type: "geojson", data: EMPTY });
    map.addSource("hotspots", { type: "geojson", data: EMPTY });
    map.addSource("cities", { type: "geojson", data: EMPTY });
    map.addSource("towns", { type: "geojson", data: EMPTY });
    map.addSource("power", { type: "geojson", data: EMPTY });
    map.addSource("hackers", { type: "geojson", data: EMPTY });
    map.addSource("iss", { type: "geojson", data: EMPTY });
  }

  function roundedRect(ctx, x, y, width, height, radius) {
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.arcTo(x + width, y, x + width, y + height, radius);
    ctx.arcTo(x + width, y + height, x, y + height, radius);
    ctx.arcTo(x, y + height, x, y, radius);
    ctx.arcTo(x, y, x + width, y, radius);
    ctx.closePath();
  }

  function addMapIcon(id, size, draw) {
    var canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    var ctx = canvas.getContext("2d");
    draw(ctx, size);
    map.addImage(id, ctx.getImageData(0, 0, size, size));
  }

  function addMapIcons() {
    var floodStyles = {
      extreme: { fill: "#7f1d1d", border: "#fecaca", wave: "#fee2e2", shape: "triangle" },
      severe: { fill: "#c2410c", border: "#fed7aa", wave: "#fff7ed", shape: "square" },
      moderate: { fill: "#a16207", border: "#fef08a", wave: "#fffbeb", shape: "circle" },
      minor: { fill: "#0b63b6", border: "#bae6fd", wave: "#ffffff", shape: "square" }
    };
    Object.keys(floodStyles).forEach(function (level) {
      var style = floodStyles[level];
      addMapIcon("flood-" + level, 48, function (ctx) {
        ctx.fillStyle = style.fill;
        if (style.shape === "triangle") {
          ctx.beginPath();
          ctx.moveTo(24, 3);
          ctx.lineTo(45, 44);
          ctx.lineTo(3, 44);
          ctx.closePath();
        } else if (style.shape === "circle") {
          ctx.beginPath();
          ctx.arc(24, 24, 21, 0, Math.PI * 2);
        } else {
          roundedRect(ctx, 2, 2, 44, 44, 9);
        }
        ctx.fill();
        ctx.strokeStyle = style.border;
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.strokeStyle = style.wave;
        ctx.lineWidth = 4;
        ctx.lineCap = "round";
        (style.shape === "triangle" ? [28, 35] : [18, 27, 36]).forEach(function (y) {
          ctx.beginPath();
          ctx.moveTo(8, y);
          ctx.quadraticCurveTo(14, y - 6, 20, y);
          ctx.quadraticCurveTo(26, y + 6, 32, y);
          ctx.quadraticCurveTo(38, y - 6, 44, y);
          ctx.stroke();
        });
      });
    });
    addMapIcon("rain-cloud", 48, function (ctx) {
      ctx.fillStyle = "#e0f2fe";
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(10, 29);
      ctx.arc(15, 22, 8, Math.PI * 0.5, Math.PI * 1.5);
      ctx.arc(24, 16, 11, Math.PI, Math.PI * 1.9);
      ctx.arc(35, 23, 8, Math.PI * 1.4, Math.PI * 0.5);
      ctx.lineTo(38, 30);
      ctx.lineTo(10, 30);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 3;
      ctx.lineCap = "round";
      [[16, 35, 14, 42], [24, 35, 22, 43], [32, 35, 30, 42]].forEach(function (drop) {
        ctx.beginPath();
        ctx.moveTo(drop[0], drop[1]);
        ctx.lineTo(drop[2], drop[3]);
        ctx.stroke();
      });
    });
    CONDITION_ICON_KEYS.forEach(function (key) {
      addMapIcon("cond-" + key, 48, function (ctx) { drawConditionIcon(ctx, key); });
    });
    ["unplanned", "planned", "large"].forEach(function (type) {
      addMapIcon("power-bolt-" + type, 48, function (ctx) {
        ctx.fillStyle = type === "unplanned" ? "#dc2626" : type === "planned" ? "#d97706" : "#7f1d1d";
        ctx.beginPath();
        ctx.arc(24, 24, type === "large" ? 23 : 21, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = type === "large" ? "#fecaca" : "#fff7ed";
        ctx.lineWidth = type === "large" ? 4 : 3;
        ctx.stroke();
        if (type === "large") {
          ctx.strokeStyle = "rgba(255,255,255,.55)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(24, 24, 18, 0, Math.PI * 2);
          ctx.stroke();
        }
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.moveTo(27, 8);
        ctx.lineTo(13, 27);
        ctx.lineTo(22, 27);
        ctx.lineTo(18, 41);
        ctx.lineTo(35, 20);
        ctx.lineTo(25, 20);
        ctx.closePath();
        ctx.fill();
      });
    });
    addMapIcon("hacker-spy", 48, function (ctx) {
      ctx.fillStyle = "#2e1065";
      ctx.beginPath();
      ctx.arc(24, 24, 21, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#f0abfc";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = "#fbbf24";
      ctx.beginPath();
      ctx.ellipse(24, 18, 16, 4.5, 0, 0, Math.PI * 2);
      ctx.fill();
      roundedRect(ctx, 14, 7, 20, 13, 5);
      ctx.fill();
      ctx.fillStyle = "#e0f2fe";
      ctx.beginPath();
      ctx.ellipse(17, 29, 6, 4, 0, 0, Math.PI * 2);
      ctx.ellipse(31, 29, 6, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#0f172a";
      ctx.beginPath();
      ctx.arc(17, 29, 1.8, 0, Math.PI * 2);
      ctx.arc(31, 29, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#e0f2fe";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(23, 29);
      ctx.lineTo(25, 29);
      ctx.stroke();
      ctx.fillStyle = "#c4b5fd";
      ctx.beginPath();
      ctx.moveTo(10, 45);
      ctx.quadraticCurveTo(15, 36, 24, 36);
      ctx.quadraticCurveTo(33, 36, 38, 45);
      ctx.closePath();
      ctx.fill();
    });
    addMapIcon("cyclone-eye", 64, function (ctx) {
      ctx.translate(32, 32);
      var glow = ctx.createRadialGradient(0, 0, 4, 0, 0, 31);
      glow.addColorStop(0, "rgba(56,189,248,.32)");
      glow.addColorStop(1, "rgba(56,189,248,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, 31, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineCap = "round";
      ctx.strokeStyle = "#fb923c";
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(-4, 2);
      ctx.bezierCurveTo(-18, -6, -20, -20, -8, -26);
      ctx.bezierCurveTo(4, -32, 16, -22, 16, -8);
      ctx.stroke();
      ctx.strokeStyle = "#fde68a";
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(4, -2);
      ctx.bezierCurveTo(18, 6, 20, 20, 8, 26);
      ctx.bezierCurveTo(-4, 32, -16, 22, -16, 8);
      ctx.stroke();
      ctx.fillStyle = "#fff7ed";
      ctx.beginPath();
      ctx.arc(0, 0, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#431407";
      ctx.beginPath();
      ctx.arc(0, 0, 3.6, 0, Math.PI * 2);
      ctx.fill();
    });
    addMapIcon("tornado-funnel", 64, function (ctx) {
      ctx.translate(32, 32);
      ctx.fillStyle = "#cbd5e1";
      ctx.beginPath();
      ctx.moveTo(-13, -25);
      ctx.lineTo(-5, 18);
      ctx.quadraticCurveTo(0, 26, 5, 18);
      ctx.lineTo(13, -25);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = "#64748b";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-12, -18);
      ctx.quadraticCurveTo(0, -13, 12, -18);
      ctx.moveTo(-10, -9);
      ctx.quadraticCurveTo(0, -4, 10, -9);
      ctx.moveTo(-8, 1);
      ctx.quadraticCurveTo(0, 6, 8, 1);
      ctx.moveTo(-6, 11);
      ctx.quadraticCurveTo(0, 15, 6, 11);
      ctx.stroke();
      ctx.fillStyle = "#e2e8f0";
      ctx.beginPath();
      ctx.ellipse(0, -25, 13, 3, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(148,163,184,.7)";
      [[-10, 24], [-4, 27], [3, 24], [9, 28], [-1, 30]].forEach(function (d) {
        ctx.beginPath();
        ctx.arc(d[0], d[1], 1.4, 0, Math.PI * 2);
        ctx.fill();
      });
    });
    addMapIcon("wildfire-flame", 48, function (ctx) {
      ctx.fillStyle = "#450a0a";
      ctx.beginPath();
      ctx.arc(24, 24, 21, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "#ef4444";
      ctx.lineWidth = 3;
      ctx.stroke();
      ctx.fillStyle = "#ef4444";
      ctx.beginPath();
      ctx.moveTo(24, 7);
      ctx.bezierCurveTo(32, 14, 36, 19, 33, 28);
      ctx.bezierCurveTo(30, 38, 18, 42, 13, 32);
      ctx.bezierCurveTo(9, 24, 15, 18, 18, 14);
      ctx.bezierCurveTo(18, 20, 20, 22, 22, 23);
      ctx.bezierCurveTo(22, 17, 22, 12, 24, 7);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#fecaca";
      ctx.beginPath();
      ctx.moveTo(24, 20);
      ctx.bezierCurveTo(28, 24, 29, 28, 27, 33);
      ctx.bezierCurveTo(25, 38, 19, 38, 18, 32);
      ctx.bezierCurveTo(17, 27, 21, 25, 22, 21);
      ctx.bezierCurveTo(22, 25, 24, 26, 24, 20);
      ctx.closePath();
      ctx.fill();
    });
  }

  function addLayers() {
    addMapIcons();
    var style = map.getStyle();
    var firstLabel = (style && style.layers || []).filter(function (layer) { return layer.type === "symbol"; })[0];
    if (!map.getLayer("earth-raster")) {
      map.addLayer({
        id: "earth-raster", type: "raster", source: "earth",
        paint: { "raster-opacity": 0.92, "raster-fade-duration": 0 }
      }, firstLabel && firstLabel.id);
    }
    map.addLayer({
      id: "daynight-fill", type: "fill", source: "daynight",
      layout: { visibility: "none" },
      paint: { "fill-color": "#020617", "fill-opacity": 0 }
    });
    map.addLayer({
      id: "city-light-glow", type: "circle", source: "cities",
      filter: [">", ["get", "night_alpha"], 0],
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 4, 5, 8, 9, 14],
        "circle-color": "#ffb24a",
        "circle-opacity": ["*", ["get", "night_alpha"], 0.2],
        "circle-blur": 1.6
      }
    });
    map.addLayer({
      id: "city-light", type: "circle", source: "cities",
      filter: [">", ["get", "night_alpha"], 0],
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 1.4, 5, 2.6, 9, 4.5],
        "circle-color": "#ffcf7a",
        "circle-opacity": ["get", "night_alpha"],
        "circle-blur": 1.2,
        "circle-stroke-color": "#ffb24a",
        "circle-stroke-width": 0.4,
        "circle-stroke-opacity": ["get", "night_alpha"]
      }
    });
    map.addLayer({
      id: "power-ring", type: "circle", source: "power",
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 7, 5, 12, 9, 22],
        "circle-color": ["case", ["==", ["get", "type"], "unplanned"], "#ff4d5e", "#ffb24a"],
        "circle-opacity": 0.12,
        "circle-blur": 0.5,
        "circle-stroke-color": ["case", ["==", ["get", "type"], "unplanned"], "#ff4d5e", "#ffb24a"],
        "circle-stroke-width": 1.8,
        "circle-stroke-opacity": 0.9
      }
    });
    map.addLayer({
      id: "power-symbol", type: "symbol", source: "power",
      layout: {
        "icon-image": ["case", ["==", ["get", "type"], "unplanned"], "power-bolt-unplanned", "power-bolt-planned"],
        "icon-size": ["interpolate", ["linear"], ["zoom"], 1, ["*", 0.45, ["interpolate", ["linear"], ["coalesce", ["get", "customers"], 0], 0, 0.82, 500, 1.0, 2000, 1.22]], 5, ["*", 0.65, ["interpolate", ["linear"], ["coalesce", ["get", "customers"], 0], 0, 0.82, 500, 1.0, 2000, 1.22]], 9, ["*", 0.95, ["interpolate", ["linear"], ["coalesce", ["get", "customers"], 0], 0, 0.82, 500, 1.0, 2000, 1.22]]],
        "icon-allow-overlap": true,
        "icon-ignore-placement": true
      }
    });
    map.addLayer({
      id: "hacker-glow", type: "circle", source: "hackers",
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 6, 5, 9, 9, 14],
        "circle-color": "#c084fc",
        "circle-opacity": 0.14,
        "circle-blur": 0.7
      }
    });
    map.addLayer({
      id: "hacker-spy", type: "symbol", source: "hackers",
      layout: {
        "icon-image": "hacker-spy",
        "icon-size": ["interpolate", ["linear"], ["zoom"], 1, 0.28, 5, 0.38, 9, 0.5, 12, 0.58, 16, 0.64],
        "icon-allow-overlap": true,
        "icon-ignore-placement": true
      }
    });
    map.addLayer({
      id: "hacker-count", type: "symbol", source: "hackers",
      layout: {
        "text-field": ["to-string", ["get", "count"]],
        "text-size": 8,
        "text-offset": [0, 0.95],
        "text-allow-overlap": true,
        "text-ignore-placement": true
      },
      paint: { "text-color": "#fbbf24", "text-halo-color": "#04060c", "text-halo-width": 2 }
    });
    map.addLayer({
      id: "sun-glow", type: "circle", source: "sun",
      layout: { visibility: "none" },
      paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 10, 6, 24], "circle-color": "#ffcf5a", "circle-opacity": 0 }
    });
    map.addLayer({
      id: "sun-core", type: "circle", source: "sun",
      layout: { visibility: "none" },
      paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 3, 6, 6], "circle-color": "#ffe9a8", "circle-stroke-color": "#ffcf5a", "circle-stroke-width": 1, "circle-opacity": 0 }
    });

    map.addLayer({
      id: "flood-fill", type: "fill", source: "flood",
      filter: ["==", "$type", "Polygon"],
      paint: { "fill-color": ["match", ["get", "severity"], "Extreme", "#ef4444", "Severe", "#fb923c", "Moderate", "#facc15", "yellow", "#facc15", "Minor", "#38bdf8", "#38bdf8"], "fill-opacity": 0.20 }
    });
    map.addLayer({
      id: "flood-line", type: "line", source: "flood",
      filter: ["==", "$type", "Polygon"],
      paint: { "line-color": ["match", ["get", "severity"], "Extreme", "#fecaca", "Severe", "#fed7aa", "Moderate", "#fef08a", "yellow", "#fef08a", "Minor", "#bae6fd", "#bae6fd"], "line-width": 1.8, "line-opacity": 0.95 }
    });
    map.addLayer({
      id: "flood-symbol", type: "symbol", source: "flood",
      filter: ["==", "kind", "flood"],
      layout: {
        "icon-image": ["match", ["get", "severity"], "Extreme", "flood-extreme", "Severe", "flood-severe", "Moderate", "flood-moderate", "yellow", "flood-moderate", "flood-minor"],
        "icon-size": ["interpolate", ["linear"], ["zoom"], 1, ["*", 0.45, ["match", ["get", "severity"], "Extreme", 1.25, "Severe", 1.12, "Moderate", 1.0, 0.9]], 5, ["*", 0.65, ["match", ["get", "severity"], "Extreme", 1.25, "Severe", 1.12, "Moderate", 1.0, 0.9]], 9, ["*", 0.95, ["match", ["get", "severity"], "Extreme", 1.25, "Severe", 1.12, "Moderate", 1.0, 0.9]]],
        "icon-allow-overlap": true,
        "icon-ignore-placement": true
      }
    });
    map.addLayer({
      id: "river-point", type: "circle", source: "flood",
      filter: ["==", "kind", "river"],
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 2.5, 6, 5],
        "circle-color": "#5eead4", "circle-stroke-color": "#ccfbf1", "circle-stroke-width": 0.6,
        "circle-opacity": 0.8
      }
    });

    map.addLayer({
      id: "rain-point", type: "circle", source: "flood",
      filter: ["==", "kind", "rain"],
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 3.5, 6, 7],
        "circle-color": ["match", ["get", "severity"], "alert", "#a855f7", "#38bdf8"],
        "circle-stroke-color": "#f0f9ff", "circle-stroke-width": 0.8,
        "circle-opacity": 0.85
      }
    });

    map.addLayer({
      id: "quakes", type: "circle", source: "quakes",
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["get", "mag"], 2.5, 3, 5, 7, 7, 13],
        "circle-color": ["interpolate", ["linear"], ["get", "mag"], 2.5, "#fbbf24", 5, "#fb923c", 7, "#ef4444"],
        "circle-stroke-color": "#fff7ed", "circle-stroke-width": 0.7, "circle-opacity": 0.78
      }
    });

    map.addLayer({
      id: "events", type: "circle", source: "events",
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 3, 6, 6],
        "circle-color": ["get", "colour"],
        "circle-stroke-color": "#ffffff", "circle-stroke-width": 0.6, "circle-opacity": 0.8
      }
    });
    map.addLayer({
      id: "event-labels", type: "symbol", source: "events", minzoom: 3.2,
      layout: {
        "text-field": ["get", "short"], "text-size": 10, "text-offset": [0, 1.2],
        "text-anchor": "top", "text-allow-overlap": false, "text-optional": true
      },
      paint: { "text-color": "#ffd9a3", "text-halo-color": "rgba(2,8,14,.9)", "text-halo-width": 1.1 }
    });

    map.addLayer({
      id: "hotspot-glow", type: "circle", source: "hotspots",
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 4.5, 5, 7, 9, 10],
        "circle-color": "#ef4444", "circle-opacity": 0.10, "circle-blur": 1
      }
    });
    map.addLayer({
      id: "hotspot-point", type: "circle", source: "hotspots",
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 2.0, 5, 3.2, 9, 5.0],
        "circle-color": ["interpolate", ["linear"], ["get", "frp"], 0, "#fbbf24", 20, "#fb923c", 80, "#ef4444", 250, "#b91c1c"],
        "circle-stroke-color": "#fff7ed", "circle-stroke-width": 0.4, "circle-opacity": 0.78
      }
    });
    map.addLayer({
      id: "area-fill", type: "fill", source: "areas",
      paint: {
        "fill-color": ["match", ["get", "eventtype"], "FL", "#38bdf8", "TC", "#fb923c", "VO", "#c084fc", "WF", "#ef4444", "EQ", "#facc15", "TS", "#22d3ee", "#94a3b8"],
        "fill-opacity": 0.10
      }
    });
    map.addLayer({
      id: "area-line", type: "line", source: "areas",
      paint: {
        "line-color": ["match", ["get", "eventtype"], "FL", "#7dd3fc", "TC", "#fdba74", "VO", "#e9d5ff", "WF", "#fca5a5", "EQ", "#fde68a", "TS", "#a5f3fc", "#cbd5e1"],
        "line-width": 1.3, "line-opacity": 0.85
      }
    });
    map.addLayer({
      id: "event-storm", type: "symbol", source: "events", minzoom: 1.4,
      filter: ["in", ["get", "stormType"], ["literal", ["cyclone", "tornado"]]],
      layout: {
        "icon-image": ["match", ["get", "stormType"], "tornado", "tornado-funnel", "cyclone-eye"],
        "icon-size": ["interpolate", ["linear"], ["zoom"], 1, 0.5, 5, 0.75, 9, 1.0],
        "icon-allow-overlap": true,
        "icon-ignore-placement": true
      }
    });
    map.addLayer({
      id: "wildfire-area-fill", type: "fill", source: "wildfires", minzoom: 3.5,
      filter: ["==", "kind", "wildfire-area"],
      paint: { "fill-color": "#ef4444", "fill-opacity": 0.09 }
    });
    map.addLayer({
      id: "wildfire-area-line", type: "line", source: "wildfires", minzoom: 3.5,
      filter: ["==", "kind", "wildfire-area"],
      paint: { "line-color": "#ef4444", "line-width": 1.4, "line-opacity": 0.9, "line-dasharray": [3, 2] }
    });
    map.addLayer({
      id: "wildfire-glow", type: "circle", source: "wildfires",
      filter: ["==", "kind", "wildfire"],
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 5, 5, 9, 9, 14],
        "circle-color": "#ef4444", "circle-opacity": 0.18,
        "circle-stroke-color": "#fca5a5", "circle-stroke-width": 0.6, "circle-stroke-opacity": 0.45
      }
    });
    map.addLayer({
      id: "wildfire-symbol", type: "symbol", source: "wildfires", minzoom: 1.2,
      filter: ["==", "kind", "wildfire"],
      layout: {
        "icon-image": "wildfire-flame",
        "icon-size": ["interpolate", ["linear"], ["zoom"], 1, 0.28, 5, 0.38, 9, 0.5, 12, 0.58, 16, 0.64],
        "icon-allow-overlap": true,
        "icon-ignore-placement": true
      }
    });

    map.addLayer({
      id: "city-temp", type: "circle", source: "cities",
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 2.2, 4, 4.5, 8, 6],
        "circle-color": ["case", ["!=", ["get", "temp"], null], ["interpolate", ["linear"], ["get", "temp"], -20, "#7dd3fc", 0, "#67e8f9", 10, "#facc15", 20, "#fb923c", 30, "#ef4444", 40, "#b91c1c"], "#64748b"],
        "circle-stroke-color": "rgba(255,255,255,.55)", "circle-stroke-width": 0.5, "circle-opacity": 0.86
      }
    });
    map.addLayer({
      id: "city-labels", type: "symbol", source: "cities", minzoom: 3.1,
      layout: {
        "text-field": ["get", "name"], "text-size": 9.5, "text-offset": [0, 1.1],
        "text-anchor": "top", "text-allow-overlap": false, "text-optional": true
      },
      paint: { "text-color": "#d8ecf8", "text-halo-color": "rgba(2,8,14,.92)", "text-halo-width": 1 }
    });
    map.addLayer({
      id: "city-rain", type: "symbol", source: "cities",
      filter: [">", ["get", "rain60"], 0],
      layout: {
        visibility: "none",
        "icon-image": "rain-cloud",
        "icon-size": ["interpolate", ["linear"], ["zoom"], 1, 0.5, 5, 0.75, 9, 1.05],
        "icon-allow-overlap": true,
        "icon-ignore-placement": true
      }
    });
    map.addLayer({
      id: "city-snow", type: "circle", source: "cities",
      filter: ["in", ["get", "weather_code"], ["literal", [71, 73, 75, 77, 85, 86]]],
      layout: { visibility: "none" },
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 4, 5, 8],
        "circle-color": "#e0f2fe", "circle-opacity": 0.85,
        "circle-stroke-color": "#7dd3fc", "circle-stroke-width": 1
      }
    });

    map.addLayer({
      id: "town-hit", type: "circle", source: "towns", minzoom: 3,
      paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 3, 5, 8, 8, 14, 10],
        "circle-color": "#000000", "circle-opacity": 0.01, "circle-stroke-width": 0
      }
    });
    map.addLayer({
      id: "town-temp", type: "symbol", source: "towns",
      layout: {
        "text-field": "●",
        "text-size": ["interpolate", ["linear"], ["zoom"], 3, 5, 8, 8, 12, 11],
        "text-allow-overlap": false,
        "text-ignore-placement": false,
        "text-padding": 1,
        "symbol-sort-key": ["-", ["coalesce", ["get", "population"], 0]]
      },
      paint: {
        "text-color": ["interpolate", ["linear"], ["coalesce", ["get", "temp"], 0], -20, "#7dd3fc", 0, "#67e8f9", 10, "#facc15", 20, "#fb923c", 30, "#ef4444", 40, "#b91c1c"],
        "text-halo-color": "rgba(2,8,14,.9)",
        "text-halo-width": 0.5,
        "text-opacity": 0.9
      }
    });
    map.addLayer({
      id: "town-labels", type: "symbol", source: "towns", minzoom: 5.2,
      layout: {
        "text-field": ["get", "name"], "text-size": ["interpolate", ["linear"], ["zoom"], 5.2, 8, 8, 11], "text-offset": [0, 1.1],
        "text-anchor": "top", "text-allow-overlap": false, "text-optional": true,
        "text-max-width": 8, "symbol-sort-key": ["-", ["get", "population"]]
      },
      paint: { "text-color": "#cfe7f5", "text-halo-color": "rgba(2,8,14,.92)", "text-halo-width": 1 }
    });

    map.addLayer({
      id: "city-condition", type: "symbol", source: "cities", minzoom: 3.2,
      layout: {
        "icon-image": ["concat", "cond-", ["coalesce", ["get", "icon_key"], "unknown"]],
        "icon-size": ["interpolate", ["linear"], ["zoom"], 3.2, 0.38, 6, 0.5, 9, 0.66],
        "icon-allow-overlap": false,
        "icon-ignore-placement": false,
        "icon-padding": 2,
        "symbol-sort-key": ["-", ["coalesce", ["get", "population"], 0]]
      },
      paint: { "icon-opacity": 0.95 }
    });
    map.addLayer({
      id: "town-condition", type: "symbol", source: "towns", minzoom: 5.4,
      layout: {
        "icon-image": ["concat", "cond-", ["coalesce", ["get", "icon_key"], "unknown"]],
        "icon-size": ["interpolate", ["linear"], ["zoom"], 5.4, 0.3, 7, 0.4, 9, 0.52, 12, 0.64],
        "icon-allow-overlap": false,
        "icon-ignore-placement": false,
        "icon-padding": 2,
        "symbol-sort-key": ["-", ["coalesce", ["get", "population"], 0]]
      },
      paint: { "icon-opacity": 0.95 }
    });

    map.addLayer({
      id: "iss", type: "circle", source: "iss",
      paint: { "circle-radius": 4, "circle-color": "#f5d0fe", "circle-stroke-color": "#ffffff", "circle-stroke-width": 1 }
    });
    map.addLayer({
      id: "iss-label", type: "symbol", source: "iss", minzoom: 1.5,
      layout: { "text-field": "ISS", "text-size": 10, "text-offset": [0, 1.3], "text-anchor": "top" },
      paint: { "text-color": "#f5d0fe", "text-halo-color": "rgba(2,8,14,.92)", "text-halo-width": 1.1 }
    });

    ["flood-symbol", "flood-fill", "flood-line", "rain-point", "quakes", "events", "event-storm", "hotspot-glow", "hotspot-point", "area-fill", "area-line", "wildfire-area-fill", "wildfire-area-line", "wildfire-glow", "wildfire-symbol", "city-temp", "city-labels", "city-snow", "city-rain", "city-condition", "town-temp", "town-labels", "town-condition", "town-hit", "iss", "power-ring", "power-symbol", "hacker-glow", "hacker-spy", "hacker-count"].forEach(function (id) {
      map.on("click", id, popupFor);
      map.on("mouseenter", id, function () { map.getCanvas().style.cursor = "pointer"; });
      map.on("mouseleave", id, function () { map.getCanvas().style.cursor = ""; });
    });

    map.on("click", function (event) {
      var hits = map.queryRenderedFeatures(event.point);
      for (var i = 0; i < hits.length; i += 1) {
        if (hits[i].layer && hits[i].layer.type !== "raster") return;
      }
      var near = nearestTown(event.point);
      if (near) cityPopup(near.properties, near.geometry.coordinates);
    });
  }

  function solarPosition(date) {
    var rad = Math.PI / 180;
    var start = new Date(Date.UTC(date.getUTCFullYear(), 0, 0));
    var day = Math.floor((date - start) / 86400000);
    var hours = date.getUTCHours() + date.getUTCMinutes() / 60 + date.getUTCSeconds() / 3600;
    var b = 2 * Math.PI * (day - 81) / 364;
    var equationOfTime = 9.87 * Math.sin(2 * b) - 7.53 * Math.cos(b) - 1.5 * Math.sin(b);
    var decl = 23.44 * Math.sin(2 * Math.PI * (day - 81) / 365);
    var subLon = 180 - (hours + equationOfTime / 60) * 15;
    while (subLon > 180) subLon -= 360;
    while (subLon < -180) subLon += 360;
    return { decl: decl, subLon: subLon };
  }

  function solarAltitude(lat, lon, sun) {
    var rad = Math.PI / 180;
    var hourAngle = (lon - sun.subLon) * rad;
    var value = Math.sin(lat * rad) * Math.sin(sun.decl * rad) +
      Math.cos(lat * rad) * Math.cos(sun.decl * rad) * Math.cos(hourAngle);
    return Math.asin(Math.max(-1, Math.min(1, value))) / rad;
  }

  function lightAlpha(lat, lon, sun) {
    return Math.max(0, Math.min(1, (-solarAltitude(lat, lon, sun) - 1) / 8));
  }

  function isDayAt(lat, lon, sun) {
    return solarAltitude(Number(lat), Number(lon), sun) > -0.833;
  }

  function distanceKm(lat1, lon1, lat2, lon2) {
    var rad = Math.PI / 180;
    var dLat = (lat2 - lat1) * rad;
    var dLon = (lon2 - lon1) * rad;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * rad) * Math.cos(lat2 * rad) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a)));
  }

  function applyPowerOutages() {
    var features = cityFC.features;
    if (!features.length) return;
    for (var i = 0; i < features.length; i++) features[i].properties.power_out = false;
    for (var j = 0; j < powerOutages.length; j++) {
      var outage = powerOutages[j];
      if (outage.lat == null || outage.lon == null) continue;
      var nearest = null;
      var nearestKm = 31;
      for (var k = 0; k < features.length; k++) {
        var p = features[k].properties;
        var km = distanceKm(Number(outage.lat), Number(outage.lon), Number(p.lat), Number(p.lon));
        if (km < nearestKm) { nearestKm = km; nearest = p; }
      }
      if (nearest) nearest.power_out = true;
    }
    updateCityLights(solarPosition(new Date()));
  }

  function updateCityLights(sun) {
    var features = cityFC.features;
    if (!features.length) return;
    for (var i = 0; i < features.length; i++) {
      var p = features[i].properties;
      p.night_alpha = p.power_out ? 0 : lightAlpha(Number(p.lat), Number(p.lon), sun);
    }
    setData("cities", cityFC);
  }

  function loadPowerOutages() {
    return getJSON("data/power/outages-world.json").then(function (data) {
      powerOutages = (data && data.outages) || [];
      var features = powerOutages.filter(function (o) { return o.lat != null && o.lon != null; }).map(function (o) {
        return pointFeature(o.lat, o.lon, {
          id: o.id, network: o.network, country: o.country_name || o.country, source: o.source,
          type: o.type, customers: o.customers,
          location: o.location, source_url: o.source_url, status: o.status,
          started: o.started_local, restore: o.estimated_restore_local, postcodes: o.postcodes,
          headline: (o.location || "Power outage") + " — " + o.network,
          description: (o.type === "unplanned" ? "Unplanned" : "Planned") +
            " outage" + (o.customers ? ", " + o.customers + " customers" : "") +
            ". Source: " + o.network + ".",
          url: o.source_url
        });
      });
      setData("power", { type: "FeatureCollection", features: features });
      applyPowerOutages();
    }).catch(function () {});
  }

  function nightGeometry(sun) {
    var rad = Math.PI / 180;
    var decl = sun.decl * rad;
    if (Math.abs(decl) < 0.00035) decl = decl < 0 ? -0.00035 : 0.00035;
    var points = [];
    for (var lon = -180; lon <= 180; lon += 1) {
      var hourAngle = (lon - sun.subLon) * rad;
      var lat = Math.atan(-Math.cos(hourAngle) / Math.tan(decl)) / rad;
      points.push([lon, Math.max(-89.5, Math.min(89.5, lat))]);
    }
    if (decl >= 0) points.push([180, -89.5], [-180, -89.5]);
    else points.push([180, 89.5], [-180, 89.5]);
    return { type: "FeatureCollection", features: [feature({ type: "Polygon", coordinates: [points] }, {})] };
  }

  function updateNight() {
    var now = new Date();
    var sun = solarPosition(now);
    setData("daynight", nightGeometry(sun));
    setData("sun", { type: "FeatureCollection", features: [pointFeature(sun.decl, sun.subLon, { name: "Sun overhead" })] });
    updateCityLights(sun);
  }

  function updateClock() {
    var clock = document.getElementById("daynight-clock");
    if (clock) clock.textContent = "UTC " + new Date().toISOString().slice(11, 19);
  }

  function loadFlood() {
    return Promise.all([
      getJSON("data/flood-watch.json"),
      getJSON("data/globe/rain-watch.json").catch(function () { return { points: [] }; })
    ]).then(function (results) {
      var data = results[0];
      var rain = results[1] || {};
      var features = [];
      (data.alerts || []).forEach(function (alert) {
        var geometry = alert.geometry;
        if (!geometry && alert.lat != null && alert.lon != null) geometry = { type: "Point", coordinates: [Number(alert.lon), Number(alert.lat)] };
        if (!geometry) return;
        features.push(feature(geometry, {
          kind: "flood", headline: alert.headline || alert.event, event: alert.event, source: alert.source,
          country: alert.country, area: alert.area, description: alert.description, url: alert.url,
          expires: alert.expires, when: alert.expires, severity: alert.severity
        }));
      });
      (data.river_watch || []).forEach(function (river) {
        features.push(pointFeature(river.lat, river.lon, {
          kind: "river", headline: "River-flow watch", source: "Copernicus GloFAS via Open-Meteo",
          peak_m3s: river.peak_m3s, p75_m3s: river.p75_m3s, ratio: river.ratio,
          description: "Model peak " + river.peak_m3s + " m³/s; 75th percentile " + river.p75_m3s + " m³/s; ratio ×" + river.ratio + ". Not a flood warning."
        }));
      });
      (rain.points || []).forEach(function (p) {
        features.push(pointFeature(p.lat, p.lon, {
          kind: "rain", headline: (p.level === "alert" ? "Alert" : "Watch") + " rain", event: "Rain watch",
          source: p.source || "Open-Meteo forecast", country: p.country, area: p.county,
          severity: p.level, rain_24h: p.rain_24h, rain_3h: p.rain_3h, rain_1h: p.rain_1h,
          description: "Forecast rain: " + p.rain_24h + " mm in 24 h; " + p.rain_3h + " mm in 3 h; " + p.rain_1h + " mm in 1 h. A rain watch, not a flood prediction."
        }));
      });
      counts.flood = (data.alerts || []).length;
      counts.river = (data.river_watch || []).length;
      counts.rain = (rain.points || []).length;
      floodFeatures = features;
      setData("flood", { type: "FeatureCollection", features: features });
      return data;
    }).catch(function () {
      counts.flood = -1;
      return null;
    });
  }

  function loadQuakes() {
    return getJSON("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_hour.geojson").then(function (data) {
      var features = (data.features || []).filter(function (item) {
        return item.properties && item.properties.mag != null && Number(item.properties.mag) >= 2.5;
      }).map(function (item) {
        return feature(item.geometry, {
          headline: "M" + Number(item.properties.mag).toFixed(1) + " earthquake",
          mag: item.properties.mag, depth: item.geometry && item.geometry.coordinates && item.geometry.coordinates[2],
          felt: item.properties.felt, tsunami: item.properties.tsunami, alert: item.properties.alert, status: item.properties.status,
          area: item.properties.place, when: item.properties.time,
          url: item.properties.url, description: item.properties.type
        });
      });
      counts.quakes = features.length;
      setData("quakes", { type: "FeatureCollection", features: features });
    }).catch(function () { counts.quakes = -1; });
  }

  function loadEvents() {
    return getJSON("data/hazard-live.json").then(function (data) {
      var colours = { "Severe Storms": "#fb923c", "Wildfires": "#ef4444", "Volcanoes": "#c084fc", "Floods": "#38bdf8" };
      var features = (data.nasa_events || []).filter(function (event) {
        return event.latitude != null && event.longitude != null;
      }).map(function (event) {
        var category = event.category || "Natural event";
        var text = category + " " + (event.title || "");
        var stormType = /tornado/i.test(text) ? "tornado" : /hurricane|typhoon|cyclone|severe storm|storm/i.test(text) ? "cyclone" : "";
        return pointFeature(event.latitude, event.longitude, {
          headline: event.title, category: category, short: event.title, when: event.date_utc,
          description: event.description, source: event.source || "NASA EONET", country: event.country, area: category,
          url: event.url, colour: colours[category] || "#fbbf24", stormType: stormType
        });
      });
      counts.events = features.length;
      setData("events", { type: "FeatureCollection", features: features });
    }).catch(function () { counts.events = -1; });
  }

  var hotspotMeta = "";
  var hotspotBusy = false;
  function loadHotspots() {
    if (hotspotBusy) return Promise.resolve();
    return getJSON("data/globe/fire-hotspots-meta.json").then(function (meta) {
      if (meta.generated_utc === hotspotMeta) return null;
      hotspotBusy = true;
      return getJSON("data/globe/fire-hotspots.json").then(function (data) {
        hotspotMeta = meta.generated_utc || "";
        var features = (data.features || []).filter(function (item) {
          return item.geometry && item.geometry.type === "Point" && item.properties;
        });
        counts.hotspots = features.length;
        setData("hotspots", { type: "FeatureCollection", features: features });
      });
    }).catch(function () { counts.hotspots = -1; }).then(function () { hotspotBusy = false; });
  }

  function loadGdacsAreas() {
    return getJSON("data/globe/gdacs.json").then(function (data) {
      var features = (data.features || []).filter(function (item) {
        return item.geometry && (item.geometry.type === "Polygon" || item.geometry.type === "MultiPolygon") && item.properties;
      }).map(function (item) {
        var p = item.properties;
        return feature(item.geometry, {
          kind: "alert-area", eventtype: p.eventtype, eventid: p.eventid, name: p.name,
          alertlevel: p.alertlevel, country: p.country, fromdate: p.fromdate, todate: p.todate,
          severitytext: p.severitytext, url: p.url, source: p.source
        });
      });
      counts.areas = features.length;
      setData("areas", { type: "FeatureCollection", features: features });
    }).catch(function () { counts.areas = -1; });
  }

  function loadWildfires() {
    return getJSON("data/globe/wildfires.json").then(function (data) {
      var features = [];
      var fireCount = 0;
      (data.features || []).forEach(function (item) {
        if (!item.geometry || item.geometry.type !== "Point" || !item.properties) return;
        var p = item.properties;
        var lon = Number(item.geometry.coordinates[0]);
        var lat = Number(item.geometry.coordinates[1]);
        if (p.center && p.center.length === 2) {
          lon = Number(p.center[0]);
          lat = Number(p.center[1]);
        }
        var base = {
          kind: "wildfire", headline: p.headline, country: p.country, alertlevel: p.alertlevel,
          severity: p.severity, fromdate: p.fromdate, published: p.published, source: p.source,
          description: p.description, url: p.url, new_today: p.new_today, iscurrent: p.iscurrent,
          bbox: p.bbox, latitude: lat, longitude: lon,
          nearest_place: p.nearest_place, nearest_region: p.nearest_region,
          distance_km: p.distance_km, location_scope: p.location_scope
        };
        features.push(feature({ type: "Point", coordinates: [lon, lat] }, base));
        fireCount += 1;
        if (p.bbox && p.bbox.length === 4) {
          var west = Number(p.bbox[0]), south = Number(p.bbox[1]), east = Number(p.bbox[2]), north = Number(p.bbox[3]);
          if ([west, south, east, north].every(isFinite) && west < east && south < north) {
            var areaProps = {};
            Object.keys(base).forEach(function (key) { areaProps[key] = base[key]; });
            areaProps.kind = "wildfire-area";
            features.push(feature({ type: "Polygon", coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]] }, areaProps));
          }
        }
      });
      counts.wildfires = fireCount;
      setData("wildfires", { type: "FeatureCollection", features: features });
    }).catch(function () { counts.wildfires = -1; });
  }

  function loadCities() {
    return getJSON("data/weather/city-refresh.json").then(function (data) {
      var features = [];
      var sunNow = solarPosition(new Date());
      counts.rain = 0;
      (data.cities || []).forEach(function (city) {
        if (!city.now || city.lat == null || city.lon == null) return;
        var rain = Number(city.now.next_60m_mm || 0);
        var cityKey = conditionKey(city.now.weather_code);
        var cityIsDay = isDayAt(city.lat, city.lon, sunNow) ? 1 : 0;
        var cityDay = (city.days || [])[0];
        var cityShort = cityDay ? [cityDay.condition, numberText(cityDay.tmax_c, 1, "°") + " / " + numberText(cityDay.tmin_c, 1, "°"), "rain " + numberText(cityDay.rain_mm, 1, " mm") + " (" + numberText(cityDay.rain_probability_pct, 0, "%") + ")"].join(" · ") : "";
        features.push(pointFeature(city.lat, city.lon, {
          kind: "city", headline: city.name + ", " + city.country,
          name: city.name, country: city.country, region: city.region || "", temp: city.now.temperature_c,
          condition: city.now.condition, condition_key: cityKey, icon_key: iconKeyFor(cityKey, city.now.gust_kmh, cityIsDay), is_day: cityIsDay, rain60: rain, weather_code: city.now.weather_code, gust_kmh: city.now.gust_kmh, when: city.now.time,
          forecast_short: cityShort,
          camera_network: city.camera && city.camera.network, camera_label: city.camera && city.camera.label,
          camera_checked: city.camera && city.camera.checked_utc,
          lat: Number(city.lat), lon: Number(city.lon), night_alpha: 0, power_out: false
        }));
        if (rain > 0) counts.rain += 1;
      });
      counts.cities = features.length;
      cityFC = { type: "FeatureCollection", features: features };
      setData("cities", cityFC);
      applyPowerOutages();
    }).catch(function () { counts.cities = -1; });
  }

  var TOWNS_WORLD = "data/weather/towns-world.json";

  function iconBaseKey(key) {
    var map = {
      "sunny": "clear", "clear": "clear",
      "cloudy": "overcast", "overcast": "overcast",
      "partly-cloudy": "partly_cloudy", "partly_cloudy": "partly_cloudy",
      "thunder": "storm", "storm": "storm",
      "heavy-rain": "rain", "rain": "rain", "showers": "showers",
      "snow": "snow", "fog": "fog", "drizzle": "drizzle"
    };
    return map[key] || key || "unknown";
  }

  function loadTowns() {
    return getJSON(TOWNS_WORLD).then(function (data) {
      var features = [];
      var searchRows = [];
      var sunNow = solarPosition(new Date());
      counts.towns = 0;
      if (!data || !data.places) return;
      var fields = data.fields || [];
      var index = {};
      fields.forEach(function (name, i) { index[name] = i; });
      function val(row, name) { var i = index[name]; return i == null ? null : row[i]; }
      (data.places || []).forEach(function (row) {
        var lat = Number(val(row, "lat"));
        var lon = Number(val(row, "lon"));
        if (!isFinite(lat) || !isFinite(lon)) return;
        var key = val(row, "condition_key") || "unknown";
        if (key === "unknown") {
          var rowDays = val(row, "days");
          if (rowDays && rowDays.length && rowDays[0] && rowDays[0][5]) key = rowDays[0][5];
        }
        var townIsDay = isDayAt(lat, lon, sunNow) ? 1 : 0;
        var iconKey = iconKeyFor(iconBaseKey(key), val(row, "gust_kmh"), townIsDay);
        var temp = val(row, "temp_c");
        var days = (val(row, "days") || []).map(function (day) {
          if (!day || !day.length) return null;
          return { date: day[0], high: day[1], low: day[2], rain: day[3], chance: day[4], condition_key: day[5], condition: day[6] };
        }).filter(Boolean);
        var day0 = days[0] || {};
        var short = "";
        if (day0.date) {
          short = [day0.condition || "", numberText(day0.high, 0, "°") + " / " + numberText(day0.low, 0, "°"), "rain " + numberText(day0.rain, 1, " mm") + (day0.chance != null ? " (" + numberText(day0.chance, 0, "%") + ")" : "")].join(" · ");
        }
        var props = {
          kind: "town", id: val(row, "id"),
          headline: (val(row, "name") || "Town") + ", " + (val(row, "country") || ""),
          name: val(row, "name"), country: val(row, "country"), country_code: val(row, "country_code"),
          region: val(row, "region") || "", population: val(row, "population") || 0,
          temp: temp, temp_c: temp, temp_kind: val(row, "now_time") ? "now" : "high",
          condition: val(row, "condition"), condition_key: key, icon_key: iconKey, is_day: townIsDay,
          weather_code: null, rain60: null, rain_24h: val(row, "rain_mm"), rain_chance_pct: val(row, "rain_chance_pct"),
          wind_kmh: val(row, "wind_kmh"), gust_kmh: val(row, "gust_kmh"),
          apparent_c: val(row, "feels_c"), humidity_pct: val(row, "humidity_pct"),
          pressure_hpa: val(row, "pressure_hpa"), uv_cached: val(row, "uv"),
          pm2_5: val(row, "pm25"), pm10: val(row, "pm10"), cloud_pct: val(row, "cloud_pct"),
          high: val(row, "tmax_c"), low: val(row, "tmin_c"), when: val(row, "now_time") || day0.date,
          forecast_short: short, days: days,
          lat: lat, lon: lon, night_alpha: 0, power_out: false
        };
        features.push(pointFeature(lat, lon, props));
        searchRows.push(["town:" + props.id, props.name, props.region, props.country, props.country_code, lat, lon, props.population, props.country_code, props]);
      });
      counts.towns = features.length;
      townSearchPlaces = searchRows;
      setData("towns", { type: "FeatureCollection", features: features });
    }).catch(function () { counts.towns = -1; });
  }

  function loadISS() {
    return getJSON("data/iss.json").then(function (data) {
      if (data.latitude == null || data.longitude == null) return;
      setData("iss", { type: "FeatureCollection", features: [pointFeature(data.latitude, data.longitude, { headline: "International Space Station", when: data.observed_utc, description: "Position only, not a hazard sensor." })] });
    }).catch(function () {});
  }

  function tr(key) {
    var code = window.XIE_GLOBE_LANG || String(document.documentElement.lang || "en").slice(0, 2);
    var packs = window.XIE_GLOBE_I18N || {};
    var pack = packs[code] || packs.en || {};
    return pack[key] || (packs.en || {})[key] || key;
  }

  function refreshStatus() {
    var parts = [];
    var floodTotal = counts.flood + (counts.rain || 0);
    parts.push(counts.flood < 0 ? tr("flood") + " " + tr("failed") : floodTotal + " " + tr("flood"));
    parts.push(counts.river + " " + tr("rivers"));
    parts.push(counts.quakes < 0 ? tr("quakes") + " " + tr("failed") : counts.quakes + " " + tr("quakes"));
    parts.push(counts.events < 0 ? tr("events") + " " + tr("failed") : counts.events + " " + tr("events"));
    parts.push(counts.wildfires < 0 ? tr("wildfires") + " " + tr("failed") : counts.wildfires + " " + tr("wildfires"));
    parts.push(counts.areas < 0 ? tr("areas") + " " + tr("failed") : counts.areas + " " + tr("areas"));
    parts.push(counts.hotspots < 0 ? tr("hotspots") + " " + tr("failed") : Number(counts.hotspots).toLocaleString() + " " + tr("hotspots"));
    parts.push(counts.cities < 0 ? tr("cities") + " " + tr("failed") : counts.cities + " " + tr("cities"));
    parts.push(counts.towns < 0 ? tr("towns") + " " + tr("failed") : Number(counts.towns).toLocaleString() + " " + tr("towns"));
    parts.push(counts.hackers < 0 ? tr("hackers") + " " + tr("failed") : counts.hackers + " " + tr("hackers"));
    setStatus(parts.join(" · ") + " · " + new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC");
  }

  function loadHackers() {
    return getJSON("data/security/hacker-incidents.json").then(function (data) {
      var by = {};
      (data.incidents || []).forEach(function (row) {
        var lat = Number(row.lat);
        var lon = Number(row.lon);
        if (!isFinite(lat) || !isFinite(lon)) return;
        var key = row.country_code || row.country || "Unknown";
        if (!by[key]) by[key] = { country: row.country || key, count: 0, lat: 0, lon: 0, reports: [] };
        var item = by[key];
        item.count += 1;
        item.lat += lat;
        item.lon += lon;
        item.reports.push(row);
      });
      var features = Object.keys(by).map(function (key) {
        var item = by[key];
        return pointFeature(item.lat / item.count, item.lon / item.count, {
          country: item.country,
          count: item.count,
          reports: JSON.stringify(item.reports.slice(0, 8))
        });
      });
      counts.hackers = (data.incidents || []).length;
      setData("hackers", { type: "FeatureCollection", features: features });
    }).catch(function () { counts.hackers = -1; });
  }

  function loadAll() {
    setStatus("Loading public feeds…");
    Promise.all([loadFlood(), loadQuakes(), loadEvents(), loadWildfires(), loadHotspots(), loadGdacsAreas(), loadCities(), loadTowns(), loadISS(), loadPowerOutages(), loadHackers()]).then(refreshStatus);
  }

  function bindGlobeSearch() {
    var input = document.getElementById("globe-search-input");
    var list = document.getElementById("globe-search-results");
    if (!input || !list) return;
    var places = [];
    var placesPromise = null;
    function loadPlaces() {
      if (townSearchPlaces.length) return Promise.resolve(townSearchPlaces);
      if (!placesPromise) {
        placesPromise = getJSON("data/weather/mini.json").then(function (data) {
          places = (data && data.places || []).filter(function (row) {
            return row && row[1] && row[5] != null && row[6] != null;
          });
          return places;
        }).catch(function () { places = []; return places; });
      }
      return placesPromise;
    }
    function close() { list.hidden = true; list.innerHTML = ""; }
    function showHits(query) {
      list.innerHTML = "";
      var pool = townSearchPlaces.length ? townSearchPlaces : places;
      var hits = pool.filter(function (row) {
        return String(row[1]).toLowerCase().indexOf(query) !== -1 ||
          String(row[3] || "").toLowerCase().indexOf(query) !== -1;
      }).sort(function (a, b) {
        var an = String(a[1]).toLowerCase(), bn = String(b[1]).toLowerCase();
        var ae = an === query ? 0 : an.indexOf(query) === 0 ? 1 : 2;
        var be = bn === query ? 0 : bn.indexOf(query) === 0 ? 1 : 2;
        return ae - be || Number(b[7] || 0) - Number(a[7] || 0);
      }).slice(0, 8);
      if (!hits.length) return;
      hits.forEach(function (row) {
        var li = document.createElement("li");
        var btn = document.createElement("button");
        btn.type = "button";
        btn.textContent = row[1] + (row[2] ? ", " + row[2] : "") + (row[3] ? ", " + row[3] : "");
        btn.addEventListener("click", function () {
          input.value = row[1];
          close();
          map.flyTo({ center: [Number(row[6]), Number(row[5])], zoom: 6.2, pitch: 0, bearing: 0, duration: 1800, essential: true });
          setStatus("Flying to " + row[1] + ". Drag to turn the globe; scroll or pinch to zoom.");
          var props = row[9] || { kind: "town", name: row[1], region: row[2], country: row[3], country_code: row[4], lat: Number(row[5]), lon: Number(row[6]), population: row[7] };
          setTimeout(function () { cityPopup(props, new maplibregl.LngLat(Number(row[6]), Number(row[5]))); }, 1400);
        });
        li.appendChild(btn);
        list.appendChild(li);
      });
      list.hidden = false;
    }
    input.addEventListener("focus", loadPlaces);
    input.addEventListener("input", function () {
      var query = input.value.trim().toLowerCase();
      close();
      if (query.length < 2) return;
      if (places.length) showHits(query);
      else loadPlaces().then(function () { if (input.value.trim().toLowerCase() === query) showHits(query); });
    });
    input.addEventListener("keydown", function (event) {
      if (event.key === "Escape") { input.value = ""; close(); }
    });
    document.addEventListener("click", function (event) {
      if (!list.hidden && !list.contains(event.target) && event.target !== input) close();
    });
  }

  function bindControls() {
    document.querySelectorAll("[data-globe-layer]").forEach(function (input) {
      input.addEventListener("change", function () {
        var name = input.getAttribute("data-globe-layer");
        layerGroup(name, input.checked);
        if (name === "hackers") {
          try { localStorage.setItem("xie.globe.hackers", input.checked ? "1" : "0"); } catch (error) { /* storage may be blocked */ }
        }
      });
    });
    var hackerBox = document.querySelector('[data-globe-layer="hackers"]');
    if (hackerBox) {
      try {
        if (localStorage.getItem("xie.globe.hackers") === "0") hackerBox.checked = false;
      } catch (error) { /* storage may be blocked */ }
      layerGroup("hackers", hackerBox.checked);
    }
    var reset = document.querySelector("[data-globe-reset]");
    if (reset) reset.addEventListener("click", function () {
      map.easeTo({ center: [10, 20], zoom: 1.6, pitch: 0, bearing: 0, duration: 900 });
    });
    var floods = document.querySelector("[data-globe-find-floods]");
    if (floods) floods.addEventListener("click", function () {
      var features = floodFeatures;
      var points = [];
      features.forEach(function (item) {
        if (item.properties.kind !== "flood") return;
        var geometry = item.geometry;
        if (!geometry) return;
        if (geometry.type === "Point") points.push(geometry.coordinates);
        else if (geometry.type === "Polygon") points.push(geometry.coordinates[0][0]);
      });
      var box = document.querySelector('[data-globe-layer="flood"]');
      if (box) { box.checked = true; layerGroup("flood", true); }
      if (!points.length) { setStatus("The flood feed has no mapped alerts right now."); return; }
      var minLon = 180, maxLon = -180, minLat = 90, maxLat = -90;
      points.forEach(function (point) {
        minLon = Math.min(minLon, point[0]); maxLon = Math.max(maxLon, point[0]);
        minLat = Math.min(minLat, point[1]); maxLat = Math.max(maxLat, point[1]);
      });
      var span = Math.max(maxLon - minLon, maxLat - minLat);
      var zoom = span > 160 ? 1.4 : span > 80 ? 1.9 : span > 35 ? 2.6 : 3.5;
      map.easeTo({ center: [(minLon + maxLon) / 2, (minLat + maxLat) / 2], zoom: zoom, pitch: 0, duration: 900 });
      setStatus("Showing " + points.length + " mapped flood/rain alerts and " + counts.river + " river points.");
    });
  }

  if (!container) return;
  if (!window.maplibregl) {
    fail("The 3D globe library did not load. Check the network and reload.");
    return;
  }

  function applyWorldScan(detail) {
    if (!map || !detail || !map.getSource("quakes")) return;
    if (detail.quakes && detail.feeds && detail.feeds.usgs && detail.feeds.usgs.ok) {
      counts.quakes = detail.quakes.length;
      setData("quakes", { type: "FeatureCollection", features: detail.quakes });
    }
    if (detail.events && detail.feeds && detail.feeds.eonet && detail.feeds.eonet.ok) {
      counts.events = detail.events.length;
      setData("events", { type: "FeatureCollection", features: detail.events });
    }
    refreshStatus();
  }
  window.addEventListener("xie:worldscan", function (event) { applyWorldScan(event.detail); });

  window.XIE_GLOBE = {
    map: null,
    cityPopup: cityPopup,
    onReady: function (fn) { if (ready) fn(); else readyQueue.push(fn); },
    setStatus: setStatus,
    refreshStatus: refreshStatus,
    applyWorldScan: applyWorldScan
  };
  map = new maplibregl.Map({
    container: "xie-globe",
    style: STYLE,
    center: [10, 20],
    zoom: 1.6,
    pitch: 0,
    bearing: 0,
    maxZoom: 19,
    maxPitch: 40,
    antialias: true,
    attributionControl: false
  });
  window.XIE_GLOBE.map = map;
  map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
  map.addControl(new maplibregl.FullscreenControl(), "top-right");
  map.addControl(new maplibregl.AttributionControl({ compact: true }), "bottom-right");
  var attributionTouched = false;
  function closeAttribution() {
    if (attributionTouched) return;
    var boxes = document.querySelectorAll(".maplibregl-ctrl-attrib.maplibregl-compact");
    Array.prototype.forEach.call(boxes, function (box) {
      box.classList.remove("maplibregl-compact-show");
      box.removeAttribute("open");
    });
  }
  function markAttributionTouched(event) {
    if (event.target && event.target.closest && event.target.closest(".maplibregl-ctrl-attrib-button")) attributionTouched = true;
  }
  document.addEventListener("pointerdown", markAttributionTouched, true);
  document.addEventListener("click", markAttributionTouched, true);
  closeAttribution();
  setTimeout(closeAttribution, 0);
  setTimeout(closeAttribution, 500);
  setTimeout(closeAttribution, 1500);
  setTimeout(closeAttribution, 3000);
  map.on("load", closeAttribution);
  window.addEventListener("resize", closeAttribution);
  map.addControl(new maplibregl.ScaleControl({ maxWidth: 110, unit: "metric" }), "bottom-right");

  map.on("load", function () {
    try {
      map.setProjection({ type: "globe" });
    } catch (error) {
      fail("This browser loaded the map but not the globe projection.");
      return;
    }
    try {
      map.setSky({
        "sky-color": "#04060c", "horizon-color": "#0a2d4e", "fog-color": "#04060c",
        "sky-horizon-blend": 0.6, "horizon-fog-blend": 0.6, "fog-ground-blend": 0.5
      });
    } catch (error) { /* older MapLibre builds do not expose setSky */ }
    addSources();
    addLayers();
    bindControls();
    bindGlobeSearch();
    updateNight();
    updateClock();
    setInterval(updateNight, 60000);
    setInterval(updateClock, 1000);
    var feedsStarted = false;
    function startFeeds() {
      if (feedsStarted) return;
      feedsStarted = true;
      loadAll();
    }
    map.once("idle", startFeeds);
    setTimeout(startFeeds, 3500);
    setInterval(function () { if (feedsStarted) loadAll(); }, 120000);
    setInterval(function () {
      if (!feedsStarted || document.hidden) return;
      loadWildfires();
      loadGdacsAreas();
    }, 15000);
    setInterval(function () {
      if (!feedsStarted || document.hidden) return;
      loadHotspots();
    }, 10000);
    ready = true;
    readyQueue.splice(0).forEach(function (fn) { fn(); });
  });

  map.on("error", function (event) {
    if (event && event.error && errorEl) {
      errorEl.hidden = false;
      errorEl.textContent = "Map error: " + event.error.message;
    }
  });

  window.addEventListener("resize", function () { if (map) map.resize(); });
})();
