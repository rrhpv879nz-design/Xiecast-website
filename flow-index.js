(function () {
  var STALE_MINUTES = 150;
  var el = function (id) { return document.getElementById(id); };
  var money = function (value) {
    if (typeof value !== "number" || !isFinite(value)) return "—";
    if (value >= 1e9) return "$" + (value / 1e9).toFixed(2) + "bn";
    if (value >= 1e6) return "$" + (value / 1e6).toFixed(2) + "m";
    if (value >= 1e3) return "$" + (value / 1e3).toFixed(1) + "k";
    return "$" + value.toFixed(0);
  };
  var num = function (value) {
    return typeof value === "number" ? value.toLocaleString("en-GB") : "—";
  };
  var setStatus = function (state, text) {
    var dot = el("status-dot");
    dot.className = "dot" + (state === "live" ? "" : state === "stale" ? " stale" : " off");
    el("status-text").textContent = text;
  };
  var ago = function (iso) {
    var then = Date.parse(iso || "");
    if (isNaN(then)) return null;
    return Math.round((Date.now() - then) / 60000);
  };


  function loadWeek() {
    fetch("data/crypto/settling-week.json", { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(renderWeek)
      .catch(function () { renderWeek(null); });
  }

  function loadTrends() {
    fetch("data/crypto/flow-trends.json", { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(renderTrends)
      .catch(function () { renderTrends(null); });
  }

  function renderTrends(data) {
    var body = el("trend-rows");
    var note = el("trend-note");
    if (!body) return;
    body.innerHTML = "";
    if (!data || !data.findings || !data.findings.length) {
      var empty = document.createElement("tr");
      var cell = document.createElement("td");
      cell.colSpan = 4;
      cell.className = "skeleton";
      cell.textContent = "The record is too thin to say anything yet.";
      empty.appendChild(cell);
      body.appendChild(empty);
      if (note) note.textContent = "";
      return;
    }
    data.findings.filter(function (finding) { return finding.n !== 0; }).forEach(function (finding) {
      var row = document.createElement("tr");
      var name = document.createElement("td");
      name.textContent = finding.claim;
      var evidence = document.createElement("td");
      evidence.textContent = finding.evidence + (finding.caveat ? " " + finding.caveat : "");
      var hours = document.createElement("td");
      hours.className = "num";
      hours.textContent = finding.n ? String(finding.n) : "\u2014";
      var state = document.createElement("td");
      state.textContent = finding.verdict;
      state.className = "verdict-" + String(finding.verdict).replace(/ /g, "-");
      row.appendChild(name);
      row.appendChild(evidence);
      row.appendChild(hours);
      row.appendChild(state);
      body.appendChild(row);
    });
    var range = el("card-machine-range");
    if (range && data.character && data.character.hourly_range) {
      range.textContent = "Across the record this reading runs " +
        data.character.hourly_range[0] + "% to " + data.character.hourly_range[1] +
        "% hour to hour (" + data.character.hours +
        " hours), so the figure above is one hour, not a level the market holds.";
    }
    if (note) {
      note.textContent = "Built from " + data.hours_in_store + " hours, " +
        (data.range && data.range.first ? data.range.first.slice(0, 16).replace("T", " ") + " UTC" : "") +
        " to " + (data.range && data.range.last ? data.range.last.slice(0, 16).replace("T", " ") + " UTC" : "") +
        ". " + (data.rule || "");
    }
  }

  function loadRecurrence() {
    fetch("data/crypto/flow-recurrence.json", { cache: "no-store" })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(renderRecurrence)
      .catch(function () { renderRecurrence(null); });
  }

  function renderRecurrence(data) {
    var body = el("repeat-rows");
    var note = el("repeat-note");
    if (!body) return;
    body.innerHTML = "";
    if (!data || !data.results || !data.results.length) {
      var empty = document.createElement("tr");
      var cell = document.createElement("td");
      cell.colSpan = 6;
      cell.className = "skeleton";
      cell.textContent = "Not tested yet.";
      empty.appendChild(cell);
      body.appendChild(empty);
      return;
    }
    data.results.forEach(function (row) {
      var tr = document.createElement("tr");
      var name = document.createElement("td");
      name.textContent = row.kind.replace(/_/g, " ");
      var seen = document.createElement("td");
      seen.className = "num";
      seen.textContent = String(row.times_seen);
      var base = document.createElement("td");
      base.className = "num";
      base.textContent = row.base_rate_pct.toFixed(1) + "%";
      var repeat = document.createElement("td");
      repeat.className = "num";
      repeat.textContent = row.repeat_rate_pct.toFixed(1) + "%";
      var test = document.createElement("td");
      test.textContent = row.verdict + (row.shuffled_p_value != null ? " (p " + row.shuffled_p_value + ")" : "");
      var after = document.createElement("td");
      after.textContent = row.next_hour_note;
      tr.appendChild(name); tr.appendChild(seen); tr.appendChild(base);
      tr.appendChild(repeat); tr.appendChild(test); tr.appendChild(after);
      body.appendChild(tr);
    });
    if (note) {
      note.textContent = "Tested on " + data.hours + " hours of " + data.chain + ", " + data.shuffles +
        " shuffles. " + (data.confounds ? data.confounds.join("; ") + "." : "");
    }
  }

  function renderWeek(data) {
    var body = el("week-rows");
    var note = el("week-note");
    if (!body) return;
    body.innerHTML = "";
    if (!data || data.state !== "measured" || !(data.addresses || []).length) {
      var empty = document.createElement("tr");
      var cell = document.createElement("td");
      cell.colSpan = 6;
      cell.className = "skeleton";
      cell.textContent =
        "No weekly reading yet. It is built from the hours that already name their largest recipients, so it fills in as those hours accumulate.";
      empty.appendChild(cell);
      body.appendChild(empty);
      if (note) note.textContent = "";
      return;
    }
    data.addresses.forEach(function (row, index) {
      var tr = document.createElement("tr");
      var rank = document.createElement("td");
      rank.className = "num";
      rank.textContent = index + 1;
      var address = document.createElement("td");
      var link = document.createElement("a");
      link.href = "https://etherscan.io/address/" + row.address;
      link.rel = "noopener nofollow";
      link.textContent = row.address.slice(0, 10) + "\u2026" + row.address.slice(-6);
      link.style.fontFamily = "ui-monospace, monospace";
      address.appendChild(link);
      var kind = document.createElement("td");
      if (row.label) {
        kind.textContent = row.label;
        if (row.label_source) {
          var src = document.createElement("a");
          src.href = row.label_source;
          src.rel = "noopener nofollow";
          src.textContent = " \u2197";
          src.title = "The project publishes this address here";
          kind.appendChild(src);
        }
      } else if (row.self_state === "names_itself" && (row.self_name || row.self_symbol)) {
        kind.textContent = "calls itself " + (row.self_name || row.self_symbol);
        kind.title = "Read from the contract's own name() or symbol(). This is not an owner.";
      } else if (row.machine === false) {
        kind.textContent = "no code";
      } else if (row.self_state === "does_not_name_itself") {
        kind.textContent = "contract, unnamed";
        kind.title = "The contract holds code and does not answer name() or symbol(). No project has published it.";
      } else {
        kind.textContent = "holds code";
      }
      var received = document.createElement("td");
      received.className = "num";
      received.textContent = money(row.usd);
      var hours = document.createElement("td");
      hours.className = "num";
      hours.textContent = row.hours_present + " of " + data.hours_used;
      var share = document.createElement("td");
      share.className = "num";
      share.textContent = row.share_pct == null ? "\u2014" : row.share_pct.toFixed(1) + "%";
      [rank, address, kind, received, hours, share].forEach(function (td) { tr.appendChild(td); });
      body.appendChild(tr);
    });
    if (note) {
      var named = data.named_by_source == null ? 0 : data.named_by_source;
      note.textContent = (named ? named + " of the " + data.addresses.length +
        " addresses here is named by the project's own published documentation; the rest are described only " +
        "by what the chain answers. " : "") + data.hours_used + " hours, " + (data.first_hour || "").replace("T", " ").replace("Z", " UTC") +
        " to " + (data.last_hour || "").replace("T", " ").replace("Z", " UTC") + ". " + (data.note || "");
    }
  }

  function renderSplit(payload) {
    var line = el("settlement-split");
    if (!line) return;
    var split = payload.settlement_split;
    if (!split || split.between_parties_pct == null) {
      line.textContent = "";
      return;
    }
    line.innerHTML = "Of that hour, <b>" + split.between_parties_pct.toFixed(1) +
      "% of the value moved between two parties</b>. " +
      money(split.minted_usd) + " was minted and " + money(split.burned_usd) +
      " was burned &mdash; both are shown apart from settlement, because creating or destroying a " +
      "balance is not one party paying another." +
      (split.largest_transfer_usd
        ? " The largest single transfer was " + money(split.largest_transfer_usd) + " (" +
          split.largest_share_pct.toFixed(1) + "% of the hour) and the ten largest were " +
          split.top10_share_pct.toFixed(1) +
          "%: this total is gross, so a dollar moved three times is counted three times and an hour of " +
          "round trips reads high."
        : "");
  }

  function renderSettling(payload) {
    var body = el("settling-rows");
    var note = el("settling-note");
    if (!body) return;
    var settling = payload.settling || {};
    var recipients = settling.recipients || [];
    body.innerHTML = "";
    if (!recipients.length) {
      var empty = document.createElement("tr");
      var cell = document.createElement("td");
      cell.colSpan = 5;
      cell.className = "skeleton";
      cell.textContent =
        "No recipient list for this hour yet. The character reader names recipients from the next hour it measures, so this fills in without anything being invented for the hours already past.";
      empty.appendChild(cell);
      body.appendChild(empty);
      if (note) note.textContent = "";
      return;
    }
    recipients.forEach(function (row) {
      var tr = document.createElement("tr");
      var rank = document.createElement("td");
      rank.className = "num";
      rank.textContent = row.rank;
      var address = document.createElement("td");
      var link = document.createElement("a");
      link.href = "https://etherscan.io/address/" + row.address;
      link.rel = "noopener nofollow";
      link.textContent = row.address.slice(0, 10) + "\u2026" + row.address.slice(-6);
      link.style.fontFamily = "ui-monospace, monospace";
      address.appendChild(link);
      var kind = document.createElement("td");
      kind.textContent = row.machine === true ? "contract" :
                         row.machine === false ? "no code" : "not answered";
      var value = document.createElement("td");
      value.className = "num";
      value.textContent = money(row.usd);
      var share = document.createElement("td");
      share.className = "num";
      share.textContent = (row.share_pct == null ? "\u2014" : row.share_pct.toFixed(1) + "%");
      [rank, address, kind, value, share].forEach(function (td) { tr.appendChild(td); });
      body.appendChild(tr);
    });
    renderSplit(payload);
    if (note) {
      note.textContent = "Hour " + (settling.hour || "").replace("T", " ").replace("Z", " UTC") +
        ". " + (settling.note || "");
    }
  }

  function render(payload) {
    if (!payload || !payload.state) {
      setStatus("off", "index unavailable");
      el("pace-line").textContent = "The index file could not be read, so nothing is shown rather than an older number.";
      return;
    }

    el("m-hour").textContent = (payload.hour || "—").replace("T", " ").replace("Z", " UTC");
    el("m-hours").textContent = num(payload.history_hours) + " h";
    el("m-character").textContent = (payload.character_hour || "none yet")
      .replace("T", " ").replace("Z", " UTC");
    el("m-method").textContent = payload.method_version || "—";
    el("m-built").textContent = (payload.built_at || "—").replace("T", " ").replace("Z", " UTC");

    if (payload.state === "measured") {
      el("headline-number").innerHTML = money(payload.usd_per_minute) +
        ' <span class="unit">per minute</span>';
      var delta = payload.vs_trailing_pct;
      var direction = delta >= 0 ? "above" : "below";
      var cls = delta >= 0 ? "delta-up" : "delta-down";
      el("pace-line").innerHTML = '<b class="' + cls + '">' + Math.abs(delta).toFixed(1) + "% " +
        direction + "</b> its " + num(payload.pace_basis_hours) + "-hour median (" +
        money(payload.trailing_median_usd_per_minute) + " per minute).";
      el("card-moved").textContent = money(payload.usd_per_minute) + " per minute";
      el("card-pace").textContent = (delta >= 0 ? "+" : "") + delta.toFixed(1) + "% vs median";
    } else {
      el("headline-number").innerHTML = '— <span class="unit">no pace yet</span>';
      el("pace-line").textContent = payload.reason ||
        "Not enough measured history to state a pace. Nothing is estimated in its place.";
      el("card-moved").textContent = "not stated";
      el("card-pace").textContent = "not enough history";
    }

    var machine = payload.machine_share || {};
    if (machine.state === "measured") {
      el("card-machine").textContent = machine.machine_share_pct.toFixed(1) + "% on machines";
      var covered = (payload.chains || []).filter(function (c) {
        return typeof c.character_coverage_pct === "number";
      }).map(function (c) { return c.character_coverage_pct; });
      var coverText = covered.length
        ? " It classified " + Math.min.apply(null, covered).toFixed(1) + "% of the hour's value."
        : "";
      el("card-machine-why").textContent =
        "Share of classified value landing on contracts rather than wallets. A contract is a " +
        "machine by the only definition a ledger supports: it is code." + coverText;
    } else {
      el("card-machine").textContent = "not measured yet";
      el("card-machine-why").textContent = machine.reason ||
        "No hour holds a character reading that covers enough of its value.";
    }

    var rows = el("chain-rows");
    rows.innerHTML = "";
    (payload.chains || []).forEach(function (chain) {
      var tr = document.createElement("tr");

      var tdName = document.createElement("td");
      tdName.className = "chain";
      tdName.textContent = chain.chain;
      tr.appendChild(tdName);

      var tdState = document.createElement("td");
      var tag = document.createElement("span");
      if (chain.state === "measured") { tag.className = "tag ok"; tag.textContent = "measured"; }
      else { tag.className = "tag warn"; tag.textContent = "unmeasured"; }
      tdState.appendChild(tag);
      tr.appendChild(tdState);

      var tdNow = document.createElement("td");
      tdNow.className = "num";
      tdNow.textContent = chain.state === "measured" ? money(chain.usd_per_minute) : "—";
      tr.appendChild(tdNow);

      var tdDelta = document.createElement("td");
      tdDelta.className = "num";
      if (typeof chain.vs_trailing_pct === "number") {
        tdDelta.textContent = (chain.vs_trailing_pct >= 0 ? "+" : "") + chain.vs_trailing_pct.toFixed(1) + "%";
        tdDelta.style.color = chain.vs_trailing_pct >= 0 ? "var(--up)" : "var(--down)";
      } else {
        tdDelta.textContent = "—";
      }
      tr.appendChild(tdDelta);

      var tdBar = document.createElement("td");
      var bar = document.createElement("div");
      bar.className = "bar";
      var fill = document.createElement("i");
      var width = typeof chain.vs_trailing_pct === "number"
        ? Math.max(4, Math.min(100, 50 + chain.vs_trailing_pct / 2)) : 4;
      fill.style.width = width + "%";
      bar.appendChild(fill);
      tdBar.appendChild(bar);
      tr.appendChild(tdBar);

      var tdShare = document.createElement("td");
      tdShare.className = "num";
      if (typeof chain.contract_share_pct === "number") {
        tdShare.textContent = chain.contract_share_pct.toFixed(1) + "%";
        if (typeof chain.character_coverage_pct === "number") {
          tdShare.title = "covering " + chain.character_coverage_pct + "% of the hour's value";
        }
      } else {
        tdShare.textContent = "—";
      }
      tr.appendChild(tdShare);

      var tdCount = document.createElement("td");
      tdCount.className = "num";
      tdCount.textContent = num(chain.transfers);
      tr.appendChild(tdCount);

      rows.appendChild(tr);
    });

    if (!(payload.chains || []).length) {
      var tr = document.createElement("tr");
      var td = document.createElement("td");
      td.colSpan = 7;
      td.className = "skeleton";
      td.textContent = "No chain has been measured yet. The collector banks a row every hour.";
      tr.appendChild(td);
      rows.appendChild(tr);
    }

    renderSettling(payload);
    loadWeek();
  loadTrends();
  loadRecurrence();

    el("foot-method").textContent = payload.method_version || "flow-index-v1";

    var age = ago(payload.built_at);
    if (age === null) setStatus("stale", "built time unknown");
    else if (age <= STALE_MINUTES) setStatus("live", "measured this hour");
    else setStatus("stale", "last built " + Math.floor(age / 60) + " h ago");
  }

  fetch("data/crypto/flow-index.json", { cache: "no-store" })
    .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
    .then(render)
    .catch(function () {
      setStatus("off", "index not reachable");
      el("pace-line").textContent =
        "The index file could not be loaded. Nothing is shown rather than an older number presented as current.";
    });
})();
