(function () {
  var CACHE_KEY = "xiecast.weatherchip.v1";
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

  function paint(v) {
    var header = document.querySelector(".site-header");
    if (!header || header.querySelector(".wc")) return;
    var a = document.createElement("a");
    a.className = "wc";
    a.href = "index.html#local-weather";
    a.title = "Weather where you are";
    a.innerHTML =
      '<span class="wc-temp">' + v.temp + "°</span>" +
      '<span class="wc-meta"><span class="wc-place"></span><span class="wc-sky"></span></span>';
    a.querySelector(".wc-place").textContent = v.place;
    a.querySelector(".wc-sky").textContent = v.sky;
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
          "&current=temperature_2m,weather_code&timezone=auto";
        return fetch(url).then(function (r) { return r.json(); }).then(function (w) {
          var cur = w && w.current;
          if (!cur || typeof cur.temperature_2m !== "number") throw new Error("no weather");
          return {
            at: Date.now(),
            place: place,
            temp: Math.round(cur.temperature_2m),
            sky: SKY[cur.weather_code] || "Weather"
          };
        });
      });
  }

  function start() {
    var cached = readCache();
    if (cached) { paint(cached); return; }
    fetchWeather().then(function (v) {
      writeCache(v);
      paint(v);
    }).catch(function () { /* the chip is optional; stay quiet */ });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
