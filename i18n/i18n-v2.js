/* Language on arrival: the page speaks the visitor's language before they ask.
   Order of preference: a choice they made here, a ?lang= link, where their
   connection comes from, then the language their browser already speaks. */
(function () {
  var STORE = "xie.lang";
  var COUNTRY_SEEN = null;
  var COUNTRY = { ES: "es", MX: "es", AR: "es", CO: "es", CL: "es", PE: "es", UY: "es", VE: "es",
    BR: "pt", PT: "pt", FR: "fr", BE: "fr", CH: "fr", CN: "zh", HK: "zh", TW: "zh", SG: "zh",
    JP: "ja", AE: "ar", SA: "ar", QA: "ar", EG: "ar", DE: "de", AT: "de", TR: "tr", IN: "hi", TH: "th",
    IT: "it", RU: "ru" };
  var NAV = { "models.html": "nav_models", "tracks.html": "nav_tracks", "racing.html": "nav_racing",
    "greyhounds.html": "nav_dogs", "join.html": "nav_join" };

  function chosen() {
    try {
      if (localStorage.getItem("xie.lang.en_fix_v1")) {
        localStorage.removeItem("xie.lang");
        localStorage.removeItem("xie.lang.en_fix_v1");
      }
    } catch (e) {}
    var m = location.search.match(/[?&]lang=([a-z]{2})/);
    if (m) return m[1];
    try { var v = localStorage.getItem(STORE); if (v) return v; } catch (e) {}
    return null;
  }
  function browser() {
    var list = navigator.languages || [navigator.language || "en"];
    for (var i = 0; i < list.length; i++) { var c = String(list[i]).slice(0, 2).toLowerCase(); if (c !== "en") return c; }
    return null;
  }
  function byConnection(done) {
    var finished = false, timer = setTimeout(function () { if (!finished) { finished = true; done(null); } }, 1500);
    fetch("https://ipwho.is/?fields=country_code").then(function (r) { return r.json(); })
      .then(function (d) { if (finished) return; finished = true; clearTimeout(timer); COUNTRY_SEEN = d && d.country_code; done(COUNTRY[COUNTRY_SEEN] || null); })
      .catch(function () { if (!finished) { finished = true; clearTimeout(timer); done(null); } });
  }
  function paint(code, strings, register) {
    document.documentElement.lang = code;
    var entry = register.filter(function (l) { return l.code === code; })[0];
    document.documentElement.dir = (entry && entry.dir) || "ltr";
    var nodes = document.querySelectorAll("[data-i18n]");
    for (var i = 0; i < nodes.length; i++) {
      var key = nodes[i].getAttribute("data-i18n");
      if (strings[key]) nodes[i].textContent = strings[key];
    }
    var links = document.querySelectorAll("nav a[href], header a[href]");
    for (var j = 0; j < links.length; j++) {
      var file = links[j].getAttribute("href").split("/").pop().split("?")[0];
      var navKey = NAV[file];
      if (navKey && strings[navKey]) links[j].textContent = strings[navKey];
    }
    var place = document.querySelector("input[type=email]");
    if (place && strings.email_placeholder) place.setAttribute("placeholder", strings.email_placeholder);
    var brand = document.querySelector("[data-i18n-brand]");
    if (brand && strings.tagline) brand.textContent = strings.tagline;
    market();
    document.dispatchEvent(new CustomEvent("xie:language", { detail: { code: code } }));
  }
  function market() {
    var product = document.body.getAttribute("data-product") || "membership";
    fetch("i18n/markets.json").then(function (r) { return r.json(); }).then(function (m) {
      var paid = allowed(m, product, COUNTRY_SEEN);
      document.body.setAttribute("data-market", COUNTRY_SEEN || "unknown");
      applyGate(paid);
    }).catch(function () {
      /* Fail closed: if the market file cannot be read, sell nothing. */
      applyGate(false);
    });
  }
  function allowed(m, product, code) {
    if (!code) return false;
    var products = m.products || {};
    var entry = products[product] || products[m.default_product || "membership"];
    if (!entry) return false;
    if ((entry.paid || []).indexOf(code) !== -1) return true;
    if ((entry.vat_pending || []).indexOf(code) !== -1) {
      return !!(m.merchant_of_record && m.merchant_of_record.live);
    }
    return false;
  }
  function applyGate(paid) {
    document.body.setAttribute("data-paid", paid ? "yes" : "no");
    var gates = document.querySelectorAll("[data-paid]:not(body)");
    for (var i = 0; i < gates.length; i++) gates[i].style.display = paid ? "" : "none";
    var frees = document.querySelectorAll("[data-free-only]");
    for (var j = 0; j < frees.length; j++) frees[j].style.display = paid ? "none" : "block";
  }
  function switcher(register, current) {
    var ready = register.filter(function (l) { return l.ready; });
    if (ready.length < 2) return;
    var box = document.createElement("select");
    box.id = "xie-language-select";
    box.setAttribute("aria-label", "Language");
    var header = document.querySelector(".site-header");
    if (document.body.classList.contains("weather-page") && header) {
      box.style.cssText = "position:static;margin-left:.25rem;padding:.22rem .3rem;border-radius:8px;border:1px solid rgba(125,211,252,.28);background:rgba(8,20,34,.94);color:#dfe7f5;font:.72rem system-ui";
      header.appendChild(box);
    } else {
      box.style.cssText = "position:fixed;right:14px;bottom:14px;z-index:9999;padding:6px 8px;border-radius:8px;border:1px solid #2a3550;background:#0b1220;color:#dfe7f5;font:13px system-ui";
      document.body.appendChild(box);
    }
    ready.forEach(function (l) {
      var o = document.createElement("option");
      o.value = l.code; o.textContent = l.name; if (l.code === current) o.selected = true;
      box.appendChild(o);
    });
    box.addEventListener("change", function () {
      try { localStorage.setItem(STORE, box.value); } catch (e) {}
      location.search = "?lang=" + box.value;
    });
  }
  function googleFallback(code) {
    if (code === "en") return;
    if (!document.getElementById("xie-google-hide")) {
      var st = document.createElement("style");
      st.id = "xie-google-hide";
      st.textContent = ".goog-te-banner-frame{display:none!important}body{top:0!important}" +
        ".goog-te-gadget{display:none!important}#google_translate_element{display:none!important}";
      document.head.appendChild(st);
    }
    if (document.querySelectorAll("[data-i18n]").length) return;
    var id = "google_translate_element";
    var box = document.getElementById(id);
    if (!box) {
      box = document.createElement("div");
      box.id = id;
      box.style.cssText = "position:absolute;left:-9999px;top:0;width:1px;height:1px;overflow:hidden";
      document.body.appendChild(box);
    }
    var tries = 0;
    function apply() {
      var combo = document.querySelector(".goog-te-combo");
      if (!combo) {
        tries += 1;
        if (tries < 30) setTimeout(apply, 400);
        return;
      }
      combo.value = code;
      combo.dispatchEvent(new Event("change"));
    }
    window.googleTranslateElementInit = function () {
      try {
        new google.translate.TranslateElement({
          pageLanguage: "en",
          includedLanguages: "ar,de,es,fr,hi,it,ja,pt,ru,th,tr,zh",
          autoDisplay: false
        }, id);
      } catch (e) { return; }
      setTimeout(apply, 700);
    };
    if (!window.google || !google.translate) {
      var s = document.createElement("script");
      s.src = "https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit";
      s.async = true;
      s.onerror = function () {
        var retry = document.createElement("script");
        retry.src = "https://translate.google.com/translate_a/element.js?cb=googleTranslateElementInit&retry=1";
        retry.async = true;
        document.body.appendChild(retry);
      };
      document.body.appendChild(s);
    } else {
      window.googleTranslateElementInit();
    }
  }

  function load(code) {
    try { localStorage.setItem(STORE, code); } catch (e) {}
    Promise.all([
      fetch("i18n/" + code + ".json").then(function (r) { return r.ok ? r.json() : fetch("i18n/en.json").then(function (x) { return x.json(); }); }),
      fetch("i18n/languages.json").then(function (r) { return r.json(); })
    ]).then(function (out) {
      paint(code, out[0], out[1].languages);
      switcher(out[1].languages, code);
      googleFallback(code);
    }).catch(function () { /* English stays; the page is readable either way */ });
  }
  function start() {
    var picked = chosen();
    if (picked) return load(picked);
    byConnection(function (guess) { load(guess || browser() || "en"); });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start);
  else start();
})();
