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
