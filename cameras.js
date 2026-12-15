// Camera watch — the registry counts, and the latest measured sample.
(function () {
  "use strict";

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function fmt(iso) {
    var d = new Date(iso);
    return isNaN(d) ? iso : d.toISOString().slice(11, 16) + " UTC";
  }

  function renderRegistry(reg) {
    var host = document.getElementById("cw-networks");
    if (!host) return;
    host.innerHTML = "";
    (reg.networks || []).forEach(function (net) {
      var card = el("div", "cw-net");
      card.appendChild(el("p", "cw-net-count", net.count.toLocaleString()));
      card.appendChild(el("p", "cw-net-name", net.name));
      card.appendChild(el("p", "hz-meta cellbox", net.place));
      card.appendChild(el("p", "cellbox", net.note));
      var terms = el("a", "hz-link", "terms");
      terms.href = net.terms;
      terms.rel = "noopener";
      card.appendChild(terms);
      host.appendChild(card);
    });
    var total = document.getElementById("cw-total");
    if (total) {
      total.textContent = reg.total_cameras.toLocaleString() + " cameras in " +
        (reg.networks || []).length + " networks, registry built " + fmt(reg.generated_utc) + ".";
    }
    renderLiveCameras(reg);
  }

  function renderLiveCameras(reg) {
    var host = document.getElementById("cw-live");
    if (!host) {
      host = document.createElement("section");
      host.id = "cw-live";
      var anchor = document.getElementById("cw-sample");
      if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(host, anchor);
      else document.body.appendChild(host);
    }
    var net = (reg.networks || []).filter(function (n) { return n.key === "tfl"; })[0] ||
      (reg.networks || [])[0];
    if (!net || !net.cameras || !net.cameras.length) return;
    var cameras = net.cameras.slice(0, 8);
    host.innerHTML = '<h2 style="margin-top:1.5rem">Live camera stills</h2>' +
      '<p class="cellbox">' + net.name + ' — ' + net.note +
      ' Images below are loaded from the publisher and refreshed every 60 seconds.</p>' +
      '<div id="cw-live-grid" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:.6rem"></div>';
    var grid = document.getElementById("cw-live-grid");
    var imgs = [];
    cameras.forEach(function (cam) {
      var fig = document.createElement("figure");
      fig.style.margin = "0";
      var img = document.createElement("img");
      img.alt = cam.name + " live camera still";
      img.style.width = "100%";
      img.style.borderRadius = "10px";
      img.style.display = "block";
      img.src = cam.image_url + (cam.image_url.indexOf("?") >= 0 ? "&" : "?") + "t=" + Date.now();
      fig.appendChild(img);
      var cap = document.createElement("figcaption");
      cap.className = "cellbox";
      cap.style.fontSize = ".72rem";
      cap.textContent = cam.name;
      fig.appendChild(cap);
      grid.appendChild(fig);
      imgs.push(img);
    });
    setInterval(function () {
      imgs.forEach(function (img) {
        var base = img.src.split("?t=")[0];
        img.src = base + (base.indexOf("?") >= 0 ? "&" : "?") + "t=" + Date.now();
      });
    }, 60000);
  }

  function renderSample(obs) {
    var host = document.getElementById("cw-sample");
    if (!host) return;
    host.innerHTML = "";
    var bands = obs.bands || {};
    var summary = Object.keys(bands).sort(function (a, b) { return bands[b] - bands[a]; })
      .map(function (b) { return bands[b] + " " + b; }).join(" · ");
    var head = document.getElementById("cw-sample-status");
    if (head) {
      head.textContent = "Last run " + fmt(obs.generated_utc) + " · " + obs.sampled +
        " of " + obs.registry_total.toLocaleString() + " cameras read · " + summary;
    }
    (obs.cameras || []).forEach(function (cam) {
      if (cam.state !== "ok") return;
      var card = el("figure", "cw-cam");
      var img = document.createElement("img");
      img.src = cam.image_url;
      img.alt = cam.name + " — camera still";
      img.loading = "lazy";
      card.appendChild(img);
      var cap = el("figcaption", "cw-cap");
      cap.appendChild(el("span", "cw-band", cam.band));
      cap.appendChild(el("span", "hz-meta cellbox", cam.name));
      cap.appendChild(el("span", "hz-meta cellbox", cam.place));
      var m = cam.measured || {};
      cap.appendChild(el("span", "hz-meta cellbox",
        "Brightness " + m.brightness + "/255 · contrast " + m.contrast +
        " · edge detail " + m.edge_detail + " · colour " + m.colour));
      card.appendChild(cap);
      host.appendChild(card);
    });
  }

  function load(url, ok, fail) {
    fetch(url, { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(ok).catch(fail);
  }

  load("data/cameras.json", renderRegistry, function (e) {
    var t = document.getElementById("cw-total");
    if (t) t.textContent = "The registry did not load (" + e.message + ").";
  });

  load("data/camera-observations.json", renderSample, function (e) {
    var s = document.getElementById("cw-sample-status");
    if (s) s.textContent = "The last reading did not load (" + e.message + ").";
  });
})();
