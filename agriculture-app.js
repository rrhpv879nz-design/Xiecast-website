(function () {
  "use strict";

  var PLACES = {
    iowa: { name: "Iowa, USA", lat: 41.88, lon: -93.58 },
    california: { name: "California, USA", lat: 36.75, lon: -119.77 },
    kenya: { name: "Nairobi, Kenya", lat: -1.29, lon: 36.82 },
    punjab: { name: "Punjab, India", lat: 30.9, lon: 75.85 },
    queensland: { name: "Queensland, Australia", lat: -27.47, lon: 153.03 },
    brazil: { name: "São Paulo, Brazil", lat: -23.55, lon: -46.63 },
    france: { name: "Beauce, France", lat: 48.2, lon: 1.6 },
    southafrica: { name: "Free State, South Africa", lat: -28.0, lon: 26.0 }
  };

  var select = document.getElementById("ag-location");
  var button = document.getElementById("ag-run");
  var status = document.getElementById("ag-demo-status");
  var timeline = document.getElementById("ag-timeline");
  var best = document.getElementById("ag-best");
  var requestToken = 0;

  function esc(value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  }

  function number(value, digits) {
    var n = Number(value);
    if (!isFinite(n)) return "—";
    return n.toFixed(digits == null ? 1 : digits);
  }

  function wetBulb(t, rh) {
    rh = Math.max(1, Math.min(100, Number(rh)));
    return t * Math.atan(0.151977 * Math.sqrt(rh + 8.313659)) +
      Math.atan(t + rh) - Math.atan(rh - 1.676331) +
      0.00391838 * Math.pow(rh, 1.5) * Math.atan(0.023101 * rh) - 4.686035;
  }

  function deltaT(t, rh) {
    return t - wetBulb(t, rh);
  }

  function formatTime(value) {
    var date = new Date(value);
    if (isNaN(date.getTime())) return value;
    return date.toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit" });
  }

  function blockStatus(block) {
    var reasons = [];
    var avoid = false;
    var caution = false;
    if (block.rain6 >= 0.2) { avoid = true; reasons.push("rain within 6 h"); }
    if (block.windMax > 15) { avoid = true; reasons.push("wind above 15 km/h"); }
    if (block.windMax < 3) { avoid = true; reasons.push("too calm: drift and inversion risk"); }
    if (block.deltaT < 2) { avoid = true; reasons.push("Delta T below 2 °C"); }
    if (block.deltaT > 8) { avoid = true; reasons.push("Delta T above 8 °C"); }
    if (block.inversionProxy) { caution = true; reasons.push("possible inversion (proxy)"); }
    if (block.rh > 90) { caution = true; reasons.push("humidity above 90%"); }
    if (block.gustMax > 25) { caution = true; reasons.push("gusts above 25 km/h"); }
    if (!reasons.length) reasons.push("Delta T, wind and rain inside the generic demo range");
    var level = avoid ? "avoid" : (caution ? "caution" : "good");
    var label = avoid ? "Avoid" : (caution ? "Caution" : "Better window");
    return { level: level, label: label, reasons: reasons };
  }

  function buildBlocks(hourly) {
    var times = hourly.time || [];
    var temp = hourly.temperature_2m || [];
    var rh = hourly.relative_humidity_2m || [];
    var rain = hourly.precipitation || [];
    var wind = hourly.wind_speed_10m || [];
    var gust = hourly.wind_gusts_10m || [];
    var cloud = hourly.cloud_cover || [];
    var blocks = [];
    for (var start = 0; start + 2 < times.length && blocks.length < 16; start += 3) {
      var hours = [start, start + 1, start + 2];
      var tSum = 0, rhSum = 0, rainSum = 0, windMax = 0, gustMax = 0, cloudSum = 0, dtSum = 0;
      var night = false;
      hours.forEach(function (index) {
        var t = Number(temp[index]);
        var r = Number(rh[index]);
        var dt = deltaT(t, r);
        tSum += t;
        rhSum += r;
        dtSum += dt;
        rainSum += Number(rain[index]) || 0;
        windMax = Math.max(windMax, Number(wind[index]) || 0);
        gustMax = Math.max(gustMax, Number(gust[index]) || 0);
        cloudSum += Number(cloud[index]) || 0;
        var hour = new Date(times[index]).getHours();
        if (hour >= 20 || hour < 7) night = true;
      });
      var nextRain = 0;
      if (start + 5 < times.length) {
        for (var k = start + 3; k <= start + 5; k += 1) nextRain += Number(rain[k]) || 0;
      }
      var block = {
        time: times[start],
        temp: tSum / 3,
        rh: rhSum / 3,
        deltaT: dtSum / 3,
        rain: rainSum,
        rain6: rainSum + nextRain,
        windMax: windMax,
        gustMax: gustMax,
        cloud: cloudSum / 3,
        inversionProxy: night && windMax < 4 && (cloudSum / 3) < 30
      };
      block.status = blockStatus(block);
      blocks.push(block);
    }
    return blocks;
  }

  function renderBest(blocks) {
    var good = blocks.filter(function (block) { return block.status.level === "good"; });
    if (!good.length) {
      best.hidden = false;
      best.innerHTML = "<strong>No lower-risk window found in the next 48 hours.</strong> Check again later, use a local sensor, or ask an agronomist. The demo will not invent a window.";
      return;
    }
    good.sort(function (a, b) {
      return (Math.abs(a.deltaT - 3.5) + a.windMax * 0.05) - (Math.abs(b.deltaT - 3.5) + b.windMax * 0.05);
    });
    var pick = good[0];
    best.hidden = false;
    best.innerHTML = "<strong>Best demo window:</strong> <span class='ag-best-time'>" + esc(formatTime(pick.time)) +
      "</span> · Delta T " + number(pick.deltaT, 1) + " °C · wind " + number(pick.windMax, 0) +
      " km/h · rain next 6 h " + number(pick.rain6, 1) + " mm. " +
      "This is a ranking, not a guarantee. Check the product label and the local sensor.";
  }

  function renderTimeline(blocks) {
    timeline.innerHTML = blocks.map(function (block) {
      var s = block.status;
      return "<article class='ag-slot " + s.level + "'>" +
        "<span class='ag-chip " + s.level + "'>" + esc(s.label) + "</span>" +
        "<time datetime='" + esc(block.time) + "'>" + esc(formatTime(block.time)) + "</time>" +
        "<dl>" +
        "<dt>Temp</dt><dd>" + number(block.temp, 0) + " °C</dd>" +
        "<dt>Delta T</dt><dd>" + number(block.deltaT, 1) + " °C</dd>" +
        "<dt>Wind</dt><dd>" + number(block.windMax, 0) + " km/h</dd>" +
        "<dt>Rain 3 h</dt><dd>" + number(block.rain, 1) + " mm</dd>" +
        "<dt>Humidity</dt><dd>" + number(block.rh, 0) + "%</dd>" +
        "</dl>" +
        "<p class='ag-reasons'>" + esc(s.reasons.join("; ")) + "</p>" +
        "</article>";
    }).join("");
  }

  function fetchOpenMeteo(place) {
    var url = "https://api.open-meteo.com/v1/forecast?latitude=" + place.lat +
      "&longitude=" + place.lon +
      "&hourly=temperature_2m,relative_humidity_2m,dew_point_2m,precipitation,wind_speed_10m,wind_gusts_10m,cloud_cover" +
      "&forecast_days=3&timezone=auto";
    return fetch(url, { cache: "no-store" }).then(function (response) {
      if (!response.ok) throw new Error("Open-Meteo " + response.status);
      return response.json();
    }).then(function (data) {
      if (!data || !data.hourly) throw new Error("Open-Meteo shape");
      return data.hourly;
    });
  }

  function fetchMetNorway(place) {
    var url = "https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=" + place.lat + "&lon=" + place.lon;
    return fetch(url, { cache: "no-store" }).then(function (response) {
      if (!response.ok) throw new Error("MET Norway " + response.status);
      return response.json();
    }).then(function (data) {
      var rows = (data && data.properties && data.properties.timeseries) || [];
      var hourly = { time: [], temperature_2m: [], relative_humidity_2m: [], precipitation: [], wind_speed_10m: [], wind_gusts_10m: [], cloud_cover: [] };
      var offset = Math.round(place.lon / 15 * 60) * 60000;
      rows.forEach(function (row) {
        var details = row.data && row.data.instant && row.data.instant.details;
        if (!details) return;
        var local = new Date(new Date(row.time).getTime() + offset);
        var next = row.data.next_1_hours && row.data.next_1_hours.details;
        var wind = Number(details.wind_speed) * 3.6;
        hourly.time.push(local.toISOString().slice(0, 19));
        hourly.temperature_2m.push(details.air_temperature);
        hourly.relative_humidity_2m.push(details.relative_humidity);
        hourly.precipitation.push((next && next.precipitation_amount) || 0);
        hourly.wind_speed_10m.push(wind);
        hourly.wind_gusts_10m.push(wind);
        hourly.cloud_cover.push(details.cloud_area_fraction);
      });
      if (!hourly.time.length) throw new Error("MET Norway shape");
      return hourly;
    });
  }

  function run() {
    var place = PLACES[select.value] || PLACES.iowa;
    var token = ++requestToken;
    button.disabled = true;
    status.textContent = "Loading the demo forecast for " + place.name + "…";
    timeline.innerHTML = "";
    best.hidden = true;
    fetchOpenMeteo(place).then(function (hourly) {
      return { hourly: hourly, source: "Open-Meteo" };
    }).catch(function () {
      return fetchMetNorway(place).then(function (hourly) {
        return { hourly: hourly, source: "MET Norway" };
      });
    }).then(function (result) {
      if (token !== requestToken) return;
      var blocks = buildBlocks(result.hourly);
      if (!blocks.length) throw new Error("no forecast blocks");
      renderBest(blocks);
      renderTimeline(blocks);
      status.textContent = "Demo forecast loaded for " + place.name + " via " + result.source + ". Approximate local time. Generic rule; not a label.";
    }).catch(function (error) {
      if (token !== requestToken) return;
      timeline.innerHTML = "";
      best.hidden = true;
      status.textContent = "Live demo unavailable (" + error.message + "). The paid production feed is not connected; no values are invented.";
    }).finally(function () {
      if (token === requestToken) button.disabled = false;
    });
  }

  if (select && button && timeline && best) {
    button.addEventListener("click", run);
    select.addEventListener("change", run);
    run();
  }
})();
