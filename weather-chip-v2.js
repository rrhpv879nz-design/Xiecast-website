(function () {
  var CACHE_KEY = "xiecast.weatherchip.v2";
  var TTL = 20 * 60 * 1000;

  var SKY = {
    0: "Clear", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast",
    45: "Fog", 48: "Rime fog",
    51: "Light drizzle", 53: "Drizzle", 55: "Heavy drizzle",
    56: "Freezing drizzle", 57: "Freezing drizzle",
    61: "Light rain", 63: "Rain", 65: "Heavy rain",
    66: "Freezing rain", 67: "Freezing rain",
    71: "Light snow", 73: "Snow", 75: "Heavy snow", 77: "Snow grains",
    80: "Showers", 81: "Showers", 82: "Heavy showers",
    85: "Snow showers", 86: "Snow showers",
    95: "Thunderstorm", 96: "Thunderstorm", 99: "Thunderstorm"
  };


  var SUN = '<circle cx="12" cy="12" r="4.6" fill="#ffc14d"/>' +
    '<g stroke="#ffc14d" stroke-width="1.8" stroke-linecap="round">' +
    '<line x1="12" y1="2.4" x2="12" y2="5"/><line x1="12" y1="19" x2="12" y2="21.6"/>' +
    '<line x1="2.4" y1="12" x2="5" y2="12"/><line x1="19" y1="12" x2="21.6" y2="12"/>' +
    '<line x1="5.2" y1="5.2" x2="7" y2="7"/><line x1="17" y1="17" x2="18.8" y2="18.8"/>' +
    '<line x1="18.8" y1="5.2" x2="17" y2="7"/><line x1="7" y1="17" x2="5.2" y2="18.8"/></g>';
  var MOON = '<path d="M15.6 3.4a8.6 8.6 0 1 0 5 15.4 9.4 9.4 0 0 1-5-15.4z" fill="#cfe3fa"/>';
  var STARS = '<g fill="#e6eefb"><circle cx="4.6" cy="4.6" r="1.15"/><circle cx="8.6" cy="3" r=".8"/>' +
    '<circle cx="3.2" cy="9.2" r=".75"/><circle cx="19.4" cy="4" r=".9"/><circle cx="21.2" cy="8.4" r=".7"/></g>';
  var CLOUD = '<path d="M7.4 19h9.2a3.7 3.7 0 0 0 .4-7.4 5.6 5.6 0 0 0-10.7-1.2A3.9 3.9 0 0 0 7.4 19z" fill="#b9c8dd"/>';
  var CLOUD_DARK = '<path d="M7.4 18h9.2a3.7 3.7 0 0 0 .4-7.4 5.6 5.6 0 0 0-10.7-1.2A3.9 3.9 0 0 0 7.4 18z" fill="#93a7c4"/>';
  var FLAKE = '<g stroke="#e9f2fd" stroke-width="1.1" stroke-linecap="round">' +
    '<line x1="7" y1="19.4" x2="7" y2="23"/><line x1="5.5" y1="20.3" x2="8.5" y2="22.1"/>' +
    '<line x1="8.5" y1="20.3" x2="5.5" y2="22.1"/>' +
    '<line x1="16.6" y1="19.4" x2="16.6" y2="23"/><line x1="15.1" y1="20.3" x2="18.1" y2="22.1"/>' +
    '<line x1="18.1" y1="20.3" x2="15.1" y2="22.1"/></g>';

  function icon(code, day) {
    var open = '<svg class="wc-ico" viewBox="0 0 24 24" aria-hidden="true">';
    var close = "</svg>";
    var night = !day;

    if (code === 0 || code === 1) {
      return open + (night ? STARS + MOON : SUN) + close;
    }
    if (code === 2) {
      var small = night
        ? '<path d="M17.4 2.6a5.2 5.2 0 1 0 3 9.2 5.7 5.7 0 0 1-3-9.2z" fill="#cfe3fa"/>'
        : '<circle cx="16" cy="7.6" r="3.3" fill="#ffc14d"/>';
      return open + (night ? STARS : "") + small + CLOUD + close;
    }
    if (code === 3) return open + (night ? STARS : "") + CLOUD + close;
    if (code === 45 || code === 48) {
      return open + CLOUD_DARK +
        '<g stroke="#b9c8dd" stroke-width="1.6" stroke-linecap="round">' +
        '<line x1="4" y1="20.4" x2="14" y2="20.4"/><line x1="8" y1="22.6" x2="20" y2="22.6"/></g>' + close;
    }
    if (code >= 51 && code <= 57) {
      return open + CLOUD +
        '<g stroke="#6fd2ff" stroke-width="1.7" stroke-linecap="round">' +
        '<line x1="9" y1="20" x2="8" y2="22.6"/><line x1="14" y1="20" x2="13" y2="22.6"/></g>' + close;
    }
    if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) {
      return open + CLOUD_DARK +
        '<g stroke="#6fd2ff" stroke-width="1.7" stroke-linecap="round">' +
        '<line x1="8" y1="19.6" x2="6.8" y2="23"/><line x1="12" y1="19.6" x2="10.8" y2="23"/>' +
        '<line x1="16" y1="19.6" x2="14.8" y2="23"/></g>' + close;
    }
    if (code === 71 || code === 73 || code === 75 || code === 77 || code === 85 || code === 86) {
      return open + CLOUD + FLAKE + close;
    }
    if (code >= 95) {
      return open + CLOUD_DARK +
        '<path d="M12.6 15.6h3.2l-3 4.2h1.9l-3.6 4.6.7-3.6h-1.8z" fill="#ffd166"/>' + close;
    }
    return open + CLOUD + close;
  }

  function readCache() {
    try {
      var c = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
      if (c && Date.now() - c.at < TTL) return c;
    } catch (e) {}
    return null;
  }

  function writeCache(v) {
    try { localStorage.setItem(CACHE_KEY, JSON.stringify(v)); } catch (e) {}
  }

  function clockText() {
    var d = new Date();
    return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  }

  function paintClock() {
    var nodes = document.querySelectorAll(".wc-clock");
    for (var i = 0; i < nodes.length; i++) nodes[i].textContent = clockText();
  }

  function paint(v) {
    var header = document.querySelector(".site-header");
    if (!header || header.querySelector(".wc")) return;
    var a = document.createElement("a");
    a.className = "wc";
    a.href = "weather.html#local-weather";
    var at = new Date(v.at);
    a.title = v.place + " — " + v.sky + ", read at " +
      String(at.getHours()).padStart(2, "0") + ":" + String(at.getMinutes()).padStart(2, "0");
    a.innerHTML =
      icon(v.code, v.day) +
      (v.temp == null ? "" : '<span class="wc-temp">' + v.temp + "°</span>") +
      '<span class="wc-meta"><span class="wc-place"></span><span class="wc-sky"></span></span>' +
      '<span class="wc-clock" aria-label="Local time"></span>';
    a.querySelector(".wc-place").textContent = v.place;
    a.querySelector(".wc-sky").textContent = v.sky;
    a.querySelector(".wc-clock").textContent = clockText();
    header.appendChild(a);
  }

  function fetchWeather() {
    return fetch("https://api.bigdatacloud.net/data/reverse-geocode-client?localityLanguage=en")
      .then(function (r) { return r.json(); })
      .then(function (g) {
        if (!g || typeof g.latitude !== "number") throw new Error("no place");
        var place = g.city || g.locality || g.principalSubdivision || "Here";
        var url = "https://api.open-meteo.com/v1/forecast?latitude=" + g.latitude.toFixed(4) +
          "&longitude=" + g.longitude.toFixed(4) +
          "&current=temperature_2m,weather_code,is_day&timezone=auto";
        return fetch(url).then(function (r) { return r.json(); }).then(function (w) {
          var cur = w && w.current;
          if (!cur || typeof cur.temperature_2m !== "number") throw new Error("no weather");
          return {
            at: Date.now(),
            place: place,
            temp: Math.round(cur.temperature_2m),
            sky: SKY[cur.weather_code] || "Weather",
            code: cur.weather_code,
            day: cur.is_day === 1
          };
        });
      });
  }

  function start() {
    setInterval(paintClock, 1000);
    var cached = readCache();
    if (cached) { paint(cached); return; }
    fetchWeather().then(function (v) {
      writeCache(v);
      paint(v);
    }).catch(function () {
      /* Never leave a hole in the header: an unfilled chip still leads
       * to the weather strip, where a place can be typed. */
      paint({ at: Date.now(), place: "Weather", temp: null, sky: "Tap for a place", code: 3, day: true });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
