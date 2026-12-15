// World rain and hazard watch. Keyless forecast data from Open-Meteo,
// earthquakes from USGS. This is a forecast-load board, not an official
// flood or storm warning service.
(function () {
  "use strict";

  var DEFAULT = { lat: 51.5072, lon: -0.1276, name: "London, United Kingdom" };
  var W3W_KEY = window.XIECAST_W3W_KEY || "";
  var CAMERAS = [
    { match: /pattaya/i, name: "Pattaya · Soi Buakhao",
      embed: "https://www.youtube.com/embed/Mqe-8X70ZNU",
      page: "https://www.skylinewebcams.com/en/webcam/thailand/eastern-thailand/pattaya/soi-buakhao.html" }
  ];
  var timer = null;
  var seq = 0;
  var current = DEFAULT;

  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function fmt(iso) {
    return iso ? iso.slice(11, 16) : "";
  }

  function wmo(code) {
    if (code === 0 || code === 1) return { k: "sunny", w: "Clear" };
    if (code === 2) return { k: "partly-cloudy", w: "Partly cloudy" };
    if (code === 3) return { k: "overcast", w: "Overcast" };
    if (code === 45 || code === 48) return { k: "cloudy", w: "Fog" };
    if (code >= 51 && code <= 57) return { k: "showers", w: "Drizzle" };
    if (code >= 61 && code <= 67) return { k: "rain", w: "Rain" };
    if (code >= 71 && code <= 77) return { k: "snow", w: "Snow" };
    if (code >= 80 && code <= 82) return { k: "showers", w: "Showers" };
    if (code >= 85 && code <= 86) return { k: "snow", w: "Snow showers" };
    if (code >= 95) return { k: "thunder", w: "Thunderstorm" };
    return { k: "cloudy", w: "Cloudy" };
  }

  function json(url) {
    return fetch(url, { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error("HTTP " + r.status);
      return r.json();
    });
  }

  function build() {
    var anchor = document.getElementById("local-weather");
    if (!anchor || document.getElementById("world-rain")) return;
    var sec = document.createElement("section");
    sec.id = "world-rain";
    sec.className = "local-strip";
    sec.setAttribute("aria-label", "World rain and hazard watch");
    sec.innerHTML =
      '<h2 style="margin:.2rem 0 .4rem">World rain &amp; hazard watch</h2>' +
      '<p class="cellbox" style="margin:.2rem 0 .6rem">Search any town or city, a UK postcode, or use GPS. ' +
      'Hourly rain, seven-day rain load and nearby earthquakes refresh every five minutes. ' +
      'This is a forecast-load board, not an official flood or storm warning.</p>' +
      '<div style="display:flex;flex-wrap:wrap;gap:.5rem;margin:.6rem 0">' +
        '<input id="wr-search" placeholder="Town, city, UK postcode or what3words" ' +
        'style="flex:1;min-width:220px;padding:.6rem;border-radius:9px;border:1px solid rgba(255,178,36,.35);' +
        'background:rgba(10,14,22,.8);color:inherit">' +
        '<button id="wr-go" class="cellbox" style="padding:.6rem .9rem;cursor:pointer">Search</button>' +
        '<button id="wr-gps" class="cellbox" style="padding:.6rem .9rem;cursor:pointer">Use my location</button>' +
      '</div>' +
      '<div id="wr-status" class="cellbox" style="margin:.3rem 0 .6rem">Starting…</div>' +
      '<div id="wr-results" class="cellbox" style="display:none;margin:.3rem 0 .6rem"></div>' +
      '<div id="wr-body"></div>' +
      '<div id="wr-quakes" style="margin-top:.8rem"></div>' +
      '<p class="cellbox" style="font-size:.72rem;margin-top:.8rem">Official warnings and alerts: ' +
        '<a href="https://www.gdacs.org/" target="_blank" rel="noopener">GDACS</a> · ' +
        '<a href="https://www.meteoalarm.org/" target="_blank" rel="noopener">MeteoAlarm</a> · ' +
        '<a href="https://www.spc.noaa.gov/" target="_blank" rel="noopener">NOAA SPC</a> · ' +
        '<a href="https://earthquake.usgs.gov/earthquakes/map/" target="_blank" rel="noopener">USGS</a>. ' +
        'XieCast does not issue official warnings.</p>';
    anchor.parentNode.insertBefore(sec, anchor.nextSibling);

    document.getElementById("wr-go").addEventListener("click", search);
    document.getElementById("wr-search").addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); search(); }
    });
    document.getElementById("wr-gps").addEventListener("click", function () {
      if (!navigator.geolocation) {
        status("This browser has no GPS access.");
        return;
      }
      status("Finding your position…");
      navigator.geolocation.getCurrentPosition(function (p) {
        setPlace(p.coords.latitude, p.coords.longitude, "My location");
      }, function () {
        status("GPS was not available. Search for a place instead.");
      }, { timeout: 10000 });
    });
  }

  function status(text) {
    var el = document.getElementById("wr-status");
    if (el) el.textContent = text;
  }

  function results(rows) {
    var host = document.getElementById("wr-results");
    if (!host) return;
    host.innerHTML = "";
    if (!rows.length) {
      host.style.display = "none";
      return;
    }
    host.style.display = "block";
    rows.forEach(function (r) {
      var b = document.createElement("button");
      b.className = "cellbox";
      b.style.cssText = "display:block;width:100%;text-align:left;padding:.45rem .55rem;margin:.2rem 0;cursor:pointer";
      b.textContent = r.name + (r.admin1 ? ", " + r.admin1 : "") + (r.country ? ", " + r.country : "");
      b.addEventListener("click", function () {
        host.style.display = "none";
        setPlace(r.latitude, r.longitude, b.textContent);
      });
      host.appendChild(b);
    });
  }

  function search() {
    var q = (document.getElementById("wr-search").value || "").trim();
    if (!q) return;
    results([]);

    // what3words needs its own API key. Never pretend the words resolved.
    if (/^[a-z]+\.[a-z]+\.[a-z]+$/i.test(q)) {
      if (!W3W_KEY) {
        status("what3words needs a free API key. Add window.XIECAST_W3W_KEY to use it; no key is present.");
        return;
      }
      status("Resolving what3words…");
      json("https://api.what3words.com/v3/convert-to-coordinates?words=" +
        encodeURIComponent(q) + "&key=" + encodeURIComponent(W3W_KEY))
        .then(function (d) {
          if (!d.coordinates) throw new Error("no coordinates");
          setPlace(d.coordinates.lat, d.coordinates.lng, q);
        }).catch(function (e) { status("what3words lookup failed: " + e.message); });
      return;
    }

    // UK postcode, keyless via postcodes.io.
    if (/^[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}$/i.test(q)) {
      status("Looking up postcode…");
      json("https://api.postcodes.io/postcodes/" + encodeURIComponent(q))
        .then(function (d) {
          if (!d.result) throw new Error("postcode not found");
          setPlace(d.result.latitude, d.result.longitude, q.toUpperCase());
        }).catch(function (e) { status("Postcode lookup failed: " + e.message); });
      return;
    }

    status("Searching worldwide…");
    json("https://geocoding-api.open-meteo.com/v1/search?name=" +
      encodeURIComponent(q) + "&count=8&language=en&format=json")
      .then(function (d) {
        var rows = (d.results || []).map(function (r) {
          return { name: r.name, latitude: r.latitude, longitude: r.longitude,
            admin1: r.admin1, country: r.country };
        });
        if (!rows.length) {
          status("No place found for “" + q + "”. Try a town name or a UK postcode.");
          return;
        }
        if (rows.length === 1) {
          setPlace(rows[0].latitude, rows[0].longitude, rows[0].name);
          return;
        }
        status("Choose a place:");
        results(rows);
      }).catch(function (e) { status("Place search failed: " + e.message); });
  }

  function setPlace(lat, lon, name) {
    current = { lat: lat, lon: lon, name: name || "Selected place" };
    status("Loading rain forecast for " + current.name + "…");
    loadRain();
  }

  function loadRain() {
    seq += 1;
    var mine = seq;
    if (timer) clearInterval(timer);
    var p = current;
    var url = "https://api.open-meteo.com/v1/forecast?latitude=" + encodeURIComponent(p.lat) +
      "&longitude=" + encodeURIComponent(p.lon) +
      "&hourly=precipitation,precipitation_probability,weather_code,temperature_2m" +
      "&daily=precipitation_sum,precipitation_probability_max,weather_code," +
      "temperature_2m_max,temperature_2m_min,uv_index_max" +
      "&forecast_days=7&timezone=auto";
    json(url).then(function (d) {
      if (mine !== seq) return;
      renderRain(d, p);
      status("Updated " + new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) +
        " · refreshes every 5 minutes · " + p.name);
    }).catch(function (e) {
      if (mine !== seq) return;
      status("Rain forecast could not be loaded: " + e.message);
    });
    loadQuakes(p, mine);
    timer = setInterval(loadRain, 5 * 60 * 1000);
  }

  function renderRain(d, p) {
    var host = document.getElementById("wr-body");
    if (!host) return;
    var daily = d.daily || {};
    var hourly = d.hourly || {};
    var days = daily.time || [];
    var sums = daily.precipitation_sum || [];
    var probs = daily.precipitation_probability_max || [];
    var codes = daily.weather_code || [];
    var tmax = daily.temperature_2m_max || [];
    var tmin = daily.temperature_2m_min || [];
    var uv = daily.uv_index_max || [];
    var weekly = sums.reduce(function (a, b) { return a + (b || 0); }, 0);
    var wetDays = sums.filter(function (x) { return (x || 0) >= 10; }).length;
    var label = weekly >= 100 || wetDays >= 4 ? "Severe rain load" :
      (weekly >= 50 || wetDays >= 3 ? "High rain load" :
      (weekly >= 20 || wetDays >= 2 ? "Watch" : "Quiet"));
    var colour = label === "Severe rain load" ? "#c2553f" :
      (label === "High rain load" ? "#d08a2c" :
      (label === "Watch" ? "#c8b23a" : "#3f9d6b"));

    var dailyHtml = "";
    days.forEach(function (day, i) {
      var w = wmo(codes[i]);
      dailyHtml += '<div style="display:grid;grid-template-columns:4.5rem 1.5rem 1fr auto;gap:.4rem;' +
        'align-items:center;padding:.35rem 0;border-top:1px solid rgba(255,178,36,.12)">' +
        '<span class="cellbox">' + esc(day.slice(5)) + '</span>' +
        '<span title="' + esc(w.w) + '">' + esc(w.w.slice(0, 1)) + '</span>' +
        '<span class="cellbox">' + (tmax[i] == null ? "—" : Math.round(tmax[i]) + "°") +
        ' / ' + (tmin[i] == null ? "—" : Math.round(tmin[i]) + "°") + ' · ' +
        (sums[i] == null ? "—" : sums[i].toFixed(1) + " mm") + '</span>' +
        '<span class="cellbox" style="text-align:right">' +
        (probs[i] == null ? "—" : probs[i] + "%") + '</span></div>';
    });

    var times = hourly.time || [];
    var rain = hourly.precipitation || [];
    var hcodes = hourly.weather_code || [];
    var start = Math.max(0, times.indexOf((d.current && d.current.time) || times[0]));
    var maxRain = 1;
    for (var j = start; j < Math.min(times.length, start + 24); j++) {
      if ((rain[j] || 0) > maxRain) maxRain = rain[j];
    }
    var hourlyHtml = "";
    for (var k = start; k < Math.min(times.length, start + 24); k++) {
      var hw = wmo(hcodes[k]);
      var mm = rain[k] || 0;
      hourlyHtml += '<div style="min-width:3.6rem;text-align:center;padding:.2rem">' +
        '<div class="cellbox" style="font-size:.65rem">' + fmt(times[k]) + '</div>' +
        '<div title="' + esc(hw.w) + '" style="font-size:.7rem;color:#6fd2ff">' + esc(hw.w.slice(0, 1)) + '</div>' +
        '<div style="height:44px;display:flex;align-items:flex-end;justify-content:center">' +
        '<div style="width:12px;height:' + Math.max(2, Math.round(mm / maxRain * 42)) +
        'px;background:#3aa7ff;border-radius:3px"></div></div>' +
        '<div class="cellbox" style="font-size:.65rem">' + mm.toFixed(1) + '</div></div>';
    }

    host.innerHTML =
      '<div style="display:flex;flex-wrap:wrap;gap:.5rem;align-items:center;margin:.4rem 0">' +
        '<div class="cellbox" style="padding:.55rem .7rem;border:1px solid ' + colour + ';border-radius:10px">' +
        '<strong style="color:' + colour + '">' + label + '</strong> · ' + weekly.toFixed(1) +
        ' mm over 7 days · ' + wetDays + ' day(s) ≥10 mm</div>' +
        '<div class="cellbox" style="padding:.55rem .7rem">UV max ' +
        (uv[0] == null ? "—" : uv[0].toFixed(1)) + '</div>' +
      '</div>' +
      '<h3 style="margin:.7rem 0 .2rem">Next 24 hours</h3>' +
      '<div style="display:flex;overflow:auto;gap:.1rem">' + hourlyHtml + '</div>' +
      '<h3 style="margin:.8rem 0 .2rem">Seven days</h3>' + dailyHtml +
      cameraBlock(p);
  }

  function cameraBlock(p) {
    var cam = null;
    for (var i = 0; i < CAMERAS.length; i++) {
      if (CAMERAS[i].match.test(p.name || "")) { cam = CAMERAS[i]; break; }
    }
    if (!cam) return "";
    return '<h3 style="margin:.9rem 0 .2rem">Live camera · ' + esc(cam.name) + '</h3>' +
      '<p class="cellbox" style="font-size:.72rem">Shown through the provider’s own player. ' +
      'XieCast does not record or re-serve the frame. ' +
      '<a href="' + cam.page + '" target="_blank" rel="noopener">Open the provider page</a>.</p>' +
      '<div style="position:relative;width:100%;max-width:720px;aspect-ratio:16/9;margin:.4rem 0">' +
      '<iframe src="' + cam.embed + '" title="' + esc(cam.name) + ' live camera" ' +
      'style="position:absolute;inset:0;width:100%;height:100%;border:0;border-radius:12px" ' +
      'allow="autoplay; encrypted-media; picture-in-picture" allowfullscreen loading="lazy" ' +
      'referrerpolicy="strict-origin-when-cross-origin"></iframe></div>';
  }

  function loadQuakes(p, mine) {
    json("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_day.geojson")
      .then(function (d) {
        if (mine !== seq) return;
        var rows = (d.features || []).map(function (f) {
          var c = f.geometry.coordinates;
          return { mag: f.properties.mag, place: f.properties.place, time: f.properties.time,
            lat: c[1], lon: c[0], dist: distance(p.lat, p.lon, c[1], c[0]) };
        }).filter(function (q) { return q.dist <= 1500; })
          .sort(function (a, b) { return b.mag - a.mag; }).slice(0, 3);
        var host = document.getElementById("wr-quakes");
        if (!host) return;
        if (!rows.length) {
          host.innerHTML = '<p class="cellbox">No earthquake of any size within 1,500 km in the past day.</p>';
          return;
        }
        host.innerHTML = '<h3 style="margin:.4rem 0 .2rem">Nearby earthquakes · past day</h3>' +
          rows.map(function (q) {
            return '<p class="cellbox">M' + q.mag + ' · ' + esc(q.place) + ' · ' +
              Math.round(q.dist) + ' km away · ' +
              new Date(q.time).toISOString().slice(11, 16) + ' UTC</p>';
          }).join("");
      }).catch(function () { /* earthquake feed is optional */ });
  }

  function distance(lat1, lon1, lat2, lon2) {
    var R = 6371, dLat = (lat2 - lat1) * Math.PI / 180, dLon = (lon2 - lon1) * Math.PI / 180;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
      Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.asin(Math.sqrt(a));
  }

  function init() {
    build();
    if (!document.getElementById("world-rain")) return;
    if (window.XieCastPlace && window.XieCastPlace.lat != null) {
      setPlace(window.XieCastPlace.lat, window.XieCastPlace.lon, window.XieCastPlace.title);
    } else {
      setPlace(DEFAULT.lat, DEFAULT.lon, DEFAULT.name);
    }
    document.addEventListener("xiecast:place", function (e) {
      var p = e.detail;
      if (p && p.lat != null) setPlace(p.lat, p.lon, p.title || p.name);
    });
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", init);
  else init();
})();
