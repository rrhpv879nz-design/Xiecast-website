/* Shared city helpers for the focused weather boards. */
(function () {
  "use strict";
  var API = {};

  API.param = function (name) {
    try { return new URLSearchParams(location.search).get(name) || ""; } catch (e) { return ""; }
  };

  API.esc = function (value) {
    return String(value == null ? "" : value).replace(/[&<>"']/g, function (ch) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[ch];
    });
  };

  API.load = function () {
    return fetch("data/weather/city-refresh.json", { cache: "no-store" }).then(function (response) {
      if (!response.ok) throw new Error("HTTP " + response.status);
      return response.json();
    }).then(function (data) {
      return { meta: data, cities: (data.cities || []).filter(function (city) { return city && city.name; }) };
    });
  };

  API.find = function (cities, wanted) {
    if (!wanted) return null;
    var key = String(wanted).toLowerCase();
    return cities.find(function (city) {
      return city.id === key || city.name.toLowerCase() === key ||
        (city.name + ", " + city.country).toLowerCase() === key;
    }) || null;
  };

  API.fillSelect = function (select, cities, selected) {
    select.innerHTML = cities.map(function (city) {
      var value = city.name + ", " + city.country;
      return '<option value="' + API.esc(city.id) + '"' + (selected && selected.id === city.id ? " selected" : "") + ">" + API.esc(value) + "</option>";
    }).join("");
  };

  API.go = function (page, city) {
    location.href = page + "?city=" + encodeURIComponent(city.id);
  };

  API.time = function (value) {
    if (!value) return "—";
    var date = new Date(value);
    if (isNaN(date.getTime())) return String(value);
    return date.toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "UTC", timeZoneName: "short" });
  };

  window.XIE_CITY = API;
})();
