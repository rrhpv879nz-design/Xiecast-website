/* Four-stage smoke pipeline from data/smoke-live.json. */
(function () {
  "use strict";

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function stamp(iso) {
    if (!iso) return "\u2014";
    var d = new Date(iso);
    return isNaN(d) ? iso : d.toLocaleString("en-GB",
      { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit", timeZone: "UTC" }) + " UTC";
  }

  function ageMinutes(iso) {
    if (!iso) return null;
    var d = new Date(iso);
    return isNaN(d) ? null : Math.max(0, Math.round((Date.now() - d.getTime()) / 60000));
  }

  function setText(id, text) {
    var node = document.getElementById(id);
    if (node) node.textContent = text;
  }

  function satelliteCell(value) {
    var td = el("td");
    if (!value) {
      td.appendChild(el("span", "muted", "No NASA wildfire within 750 km, or no coordinates."));
      return td;
    }
    var a = el("a", null, value.title || "NASA wildfire event");
    a.href = value.url || "https://eonet.gsfc.nasa.gov/";
    a.target = "_blank";
    a.rel = "noopener";
    td.appendChild(a);
    td.appendChild(el("div", "muted", value.distance_km + " km away · context only"));
    return td;
  }

  function modelCell(model) {
    var td = el("td");
    td.appendChild(el("strong", null, model && model.status ? model.status : "not scored"));
    if (model && model.reason) td.appendChild(el("div", "muted", model.reason));
    if (model && model.score != null) td.appendChild(el("div", "muted", "score " + model.score + " · candidate only"));
    return td;
  }

  function officialCell(official) {
    var td = el("td");
    if (official && official.confirmed) {
      var a = el("a", null, official.agency || "Official report");
      a.href = official.url;
      a.target = "_blank";
      a.rel = "noopener";
      td.appendChild(a);
      td.appendChild(el("div", "muted", "official confirmation"));
      return td;
    }
    td.appendChild(el("strong", null, "None"));
    td.appendChild(el("div", "muted", "No fire is confirmed by a camera cue or model score."));
    return td;
  }

  function renderJob(job) {
    var body = document.getElementById("smoke-job-list");
    if (!body) return;
    if (!job || !job.id) {
      body.innerHTML = "";
      body.appendChild(el("p", "muted", "No job entry is available."));
      return;
    }
    var table = el("table", "data-table");
    var thead = el("thead");
    var head = el("tr");
    ["Job", "Concept", "Workload", "Refresh", "Status"].forEach(function (h) {
      head.appendChild(el("th", null, h));
    });
    thead.appendChild(head);
    table.appendChild(thead);
    var tbody = el("tbody");
    var tr = el("tr");
    tr.appendChild(el("td", null, job.id));
    tr.appendChild(el("td", null, job.concept || ""));
    tr.appendChild(el("td", null, job.workload || ""));
    tr.appendChild(el("td", "mono", (job.refresh_seconds || "?") + " seconds"));
    tr.appendChild(el("td", null, job.status || ""));
    tbody.appendChild(tr);
    table.appendChild(tbody);
    body.innerHTML = "";
    body.appendChild(table);
  }

  function render(d) {
    var worker = d.worker || {};
    var model = d.model || {};
    var cameras = d.cameras || [];
    var age = ageMinutes(worker.heartbeat_utc);
    var connected = age != null && age <= 3;

    setText("stage-live", connected
      ? "Worker heartbeat " + age + " minute" + (age === 1 ? "" : "s") + " ago. Live view is connected."
      : "Worker not connected, or the last heartbeat is older than 3 minutes. Showing the last file only.");
    var job = d.job || {};
    setText("stage-worker", "Every " + (worker.interval_seconds || 60) + " seconds · cycle " +
      (worker.cycles || 0) + " · host " + (worker.host || "unknown") + " · job " +
      (job.id || "not listed") + " · refresh " + (job.refresh_seconds || worker.interval_seconds || 60) +
      " s · started " + stamp(worker.started_utc));
    var dv = model.dataset_validation || model.validation || {};
    var cv = model.camera_validation || {};
    setText("stage-model", (model.name || "smoke-candidate") + " " + (model.version || "") + " · " +
      (model.status || "not validated") + " · trained: " + (model.trained ? "yes" : "no") +
      " · dataset test: recall " + (dv.smoke_recall != null ? dv.smoke_recall : "not measured") +
      ", neutral FPR " + (dv.neutral_false_positive_rate != null ? dv.neutral_false_positive_rate : "not measured") +
      " on " + (dv.labelled_frames || 0) + " frames · camera validation: " +
      (cv.labelled_frames || 0) + " frames, FPR " +
      (cv.false_positive_rate != null ? cv.false_positive_rate : "not measured") +
      ". " + (model.decision || "No score is published."));
    var confirmed = cameras.filter(function (c) { return c.official && c.official.confirmed; }).length;
    setText("stage-official", confirmed
      ? confirmed + " official confirmation" + (confirmed === 1 ? "" : "s") + " linked."
      : "No official fire confirmation is linked. A camera cue or model score cannot create one.");

    renderJob(job);

    var status = document.getElementById("smoke-live-status");
    if (status) {
      status.textContent = cameras.length + " cameras · " + (d.answered || 0) + " answered · " +
        (d.states && d.states["possible smoke"] ? d.states["possible smoke"] : 0) + " possible smoke · " +
        "checked " + stamp(d.generated_utc) + " · no alert sent.";
    }

    var body = document.getElementById("smoke-live-body");
    if (!body) return;
    if (!cameras.length) {
      body.innerHTML = "";
      body.appendChild(el("p", "muted", "No live rows are available. The worker may not have run yet."));
      return;
    }
    var table = el("table", "data-table");
    var thead = el("thead");
    var head = el("tr");
    ["Camera", "Live screening", "Model gate", "NASA wildfire context", "Official confirmation", "Checked"].forEach(function (h) {
      head.appendChild(el("th", null, h));
    });
    thead.appendChild(head);
    table.appendChild(thead);
    var tbody = el("tbody");
    cameras.forEach(function (c) {
      var tr = el("tr");
      var name = el("td");
      name.appendChild(el("strong", null, c.name || c.id));
      name.appendChild(el("div", "muted", c.network || ""));
      tr.appendChild(name);
      var screen = el("td");
      screen.appendChild(el("strong", null, c.state || "unknown"));
      screen.appendChild(el("div", null, c.text || ""));
      if (c.cue) screen.appendChild(el("div", "muted", c.cue));
      tr.appendChild(screen);
      tr.appendChild(modelCell(c.model));
      tr.appendChild(satelliteCell(c.satellite));
      tr.appendChild(officialCell(c.official));
      tr.appendChild(el("td", "mono", stamp(c.checked_utc)));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    body.innerHTML = "";
    body.appendChild(table);
  }

  function load() {
    fetch("data/smoke-live.json", { cache: "no-cache" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(render)
      .catch(function (err) {
        setText("stage-live", "The live worker file could not be read (" + err.message + ").");
        var status = document.getElementById("smoke-live-status");
        if (status) status.textContent = "No live file. The page is not showing a feed.";
      });
  }

  load();
  setInterval(load, 60000);
})();
