/* XieCast front-end.
 *
 * Renders the forecast cards and scored-week results from data/forecast.json.
 * Two data states are supported:
 *
 *   Pre-launch: { "status": "awaiting_first_issue",
 *                 "first_issue_utc": "2026-12-14T06:00:00Z",
 *                 "sites": [{ "site_id", "name", "hub_served" }] }
 *   Issued:     { "status": "issued", "issue_date", "week_start", "week_end",
 *                 "sites": [{ "site_id", "name", "probability",
 *                             "baseline_probability",
 *                             "reasons": ["...", "..."] }],
 *                 "scores": [ ... ]            // optional
 *               }
 *
 * A site's "reasons" array is optional: up to three short plain-English
 * strings explaining the number ("why this number"). When present they are
 * rendered under the card; when absent, nothing extra is rendered.
 *
 * No numbers are ever invented here: in the pre-launch state the cards show
 * the first-issue date and nothing else.
 */
(function () {
  "use strict";

  var FIRST_ISSUE_TEXT = "Monday 14 December, 06:00 UTC";


  function explainBubble(key) {
    var b = document.createElement("button");
    b.type = "button";
    b.className = "ex-bubble";
    b.setAttribute("data-explain", key);
    b.setAttribute("aria-label", "What this means");
    b.textContent = "?";
    if (window.XieExplain && window.XieExplain.attach) window.XieExplain.attach(b, key);
    return b;
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function pct(x) {
    return Math.round(x * 100) + "%";
  }

  function fmtDate(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString("en-GB", {
      day: "numeric", month: "long", year: "numeric", timeZone: "UTC"
    });
  }

  function fmtDay(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString("en-GB", {
      day: "numeric", month: "long", timeZone: "UTC"
    });
  }

  /* ---------------- Forecast cards ---------------- */

  function buildCard(site, issued) {
    var card = el("article", "card");
    card.setAttribute("data-search-text",
      ((site.name || "") + " " + (site.hub_served || "")).toLowerCase());
    card.appendChild(el("h3", null, site.name));
    if (site.hub_served) {
      card.appendChild(el("p", "card-hub", "Serves " + site.hub_served));
    }

    if (issued && typeof site.probability === "number") {
      card.appendChild(el("p", "card-prob", pct(site.probability)));
      card.appendChild(el("p", "card-prob-label",
        "chance of a \u226510 mm rain day this week"));

      var bar = el("div", "bar");
      var fill = el("div", "bar-fill");
      fill.style.width = Math.max(0, Math.min(100, site.probability * 100)) + "%";
      bar.appendChild(fill);
      if (typeof site.baseline_probability === "number") {
        var marker = el("div", "bar-base");
        marker.style.left =
          Math.max(0, Math.min(100, site.baseline_probability * 100)) + "%";
        marker.title = "Climatology baseline";
        bar.appendChild(marker);
      }
      card.appendChild(bar);

      if (typeof site.baseline_probability === "number") {
        var base = el("p", "card-base");
        base.appendChild(document.createTextNode("Climatology baseline: "));
        base.appendChild(el("strong", null, pct(site.baseline_probability)));
        card.appendChild(base);
      }

      if (Array.isArray(site.reasons)) {
        var reasons = site.reasons.filter(function (r) {
          return typeof r === "string" && r.trim() !== "";
        }).slice(0, 3);
        if (reasons.length) {
          var box = el("div", "card-reasons");
          box.appendChild(el("p", "reasons-title", "Why this number"));
          var list = el("ul", "reasons-list");
          reasons.forEach(function (r) {
            list.appendChild(el("li", null, r));
          });
          box.appendChild(list);
          card.appendChild(box);
        }
      }
    } else {
      card.appendChild(el("p", "card-pending",
        "First forecast: " + FIRST_ISSUE_TEXT));
    }
    return card;
  }

  function renderForecast(data) {
    var status = document.getElementById("forecast-status");
    var cards = document.getElementById("cards");
    var issued = data.status === "issued";
    forecastIssued = issued;
    cards.innerHTML = "";

    if (issued) {
      var line = "Issued " + fmtDate(data.issue_date);
      if (data.week_start && data.week_end) {
        line += " \u00b7 Week of " + fmtDay(data.week_start) +
                " \u2013 " + fmtDate(data.week_end);
      }
      status.textContent = line;
      status.classList.remove("error");
    } else {
      status.textContent = "The first forecast will be issued on " +
        FIRST_ISSUE_TEXT + ". Until then, no probabilities are published \u2014 " +
        "we would rather show you nothing than show you a made-up number.";
      status.classList.remove("error");
    }

    (data.sites || []).forEach(function (site) {
      cards.appendChild(buildCard(site, issued));
    });

    applySearch();
  }

  /* ---------------- Scored weeks / proof ---------------- */

  function renderScores(data) {
    var scores = Array.isArray(data.scores) ? data.scores : [];
    var proofStatus = document.getElementById("proof-status");
    var area = document.getElementById("scores-area");

    var weeks = scores.length;
    if (weeks >= 12) {
      proofStatus.textContent = "12 weekly cycles scored \u2014 proof complete. " +
        "See the results below.";
    } else {
      proofStatus.textContent = "Week " + weeks + " of 12 \u2014 proof in progress";
    }

    if (!scores.length) {
      area.innerHTML = "";
      area.appendChild(el("p", "status-line", "No scored weeks yet."));
      return;
    }

    area.innerHTML = "";
    scores.forEach(function (s) {
      var row = el("div", "score-row");
      var label = s.week_start ? "Week of " + fmtDay(s.week_start) : "Scored week";
      row.appendChild(el("span", "score-week", label));
      if (typeof s.brier_score === "number") {
        var m1 = el("span", "score-metric");
        m1.appendChild(document.createTextNode("Brier score "));
        m1.appendChild(el("strong", null, s.brier_score.toFixed(3)));
        row.appendChild(m1);
      }
      if (typeof s.bss === "number") {
        var m2 = el("span", "score-metric");
        m2.appendChild(document.createTextNode("BSS "));
        m2.appendChild(el("strong", null, s.bss.toFixed(2)));
        row.appendChild(m2);
      }
      if (typeof s.forecasts === "number") {
        row.appendChild(el("span", "score-metric",
          s.forecasts + " forecasts scored"));
      }
      area.appendChild(row);
    });
  }

  /* ---------------- Site search ----------------
   *
   * Filters the already-rendered cards client-side as the visitor types.
   * Matching is a case-insensitive substring test against each card's
   * "data-search-text" (site name + hub served, set in buildCard), so
   * "Birmingham" finds Wellesbourne. The data contract is unchanged.
   */

  var forecastIssued = false;

  function applySearch() {
    var input = document.getElementById("site-search-input");
    var empty = document.getElementById("search-empty");
    var cards = document.getElementById("cards");
    if (!input || !cards) return;
    var query = input.value.trim().toLowerCase();
    var visible = 0;
    Array.prototype.forEach.call(cards.children, function (card) {
      var haystack = card.getAttribute("data-search-text") || "";
      var show = query === "" || haystack.indexOf(query) !== -1;
      card.style.display = show ? "" : "none";
      if (show) visible++;
    });
    if (empty) {
      if (query !== "" && visible === 0) {
        empty.textContent = "No forecast point matches \u201c" +
          input.value.trim() + "\u201d yet \u2014 we\u2019re starting " +
          "with 10 UK sites and expanding." +
          (forecastIssued ? "" :
            " The first forecasts arrive on " + FIRST_ISSUE_TEXT + ".");
        empty.hidden = false;
      } else {
        empty.hidden = true;
      }
    }
  }

  function initSearch() {
    var input = document.getElementById("site-search-input");
    if (!input) return;
    input.addEventListener("input", applySearch);
  }

  /* ---------------- Climate Trackers ----------------
   *
   * Renders data/trackers.json (the Global Vital Signs panel). A
   * deliberately different register from the forecast cards: measured
   * values, stated baselines, data-through dates and attribution
   * lines — never probabilities. An entry whose status is
   * "unavailable" renders its reason, never a placeholder value.
   */

  function fmtMonth(ym) {
    var m = /^(\d{4})-(\d{2})$/.exec(ym || "");
    if (!m) return String(ym);
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, 1));
    return d.toLocaleDateString("en-GB", {
      month: "long", year: "numeric", timeZone: "UTC"
    });
  }

  function buildTrackerCard(entry) {
    var card = el("article", "tracker-card");
    card.appendChild(el("h3", null, entry.title));

    if (entry.status !== "ok") {
      card.appendChild(el("p", "tracker-unavailable", "Not yet published"));
      if (entry.reason) {
        card.appendChild(el("p", "tracker-reason", entry.reason));
      }
    } else {
      card.appendChild(el("p", "tracker-value", entry.value_label));
      if (entry.weekly) {
        card.appendChild(el("p", "tracker-weekly",
          "Latest week, ending " + fmtDate(entry.weekly.week_ending) +
          ": " + entry.weekly.value_label));
      }
      if (entry.trend) {
        var trend = el("p", "tracker-trend");
        trend.appendChild(el("span", "tracker-trend-label",
          entry.trend.label + ": "));
        trend.appendChild(el("strong", null, entry.trend.value_label));
        card.appendChild(trend);
      }
      if (entry.method) {
        card.appendChild(el("p", "tracker-method", entry.method));
      }
    }

    var foot = el("div", "tracker-foot");
    if (entry.source) {
      var src = el("p", "tracker-source");
      src.appendChild(document.createTextNode("Source: "));
      src.appendChild(el("strong", null, entry.source));
      foot.appendChild(src);
    }
    if (entry.data_through) {
      foot.appendChild(el("p", "tracker-through",
        "Data through: " + fmtMonth(entry.data_through)));
    }
    if (entry.attribution) {
      foot.appendChild(el("p", "tracker-attribution", entry.attribution));
    }
    card.appendChild(foot);
    return card;
  }

  function renderTrackers(data) {
    var status = document.getElementById("climate-status");
    var area = document.getElementById("trackers");
    if (!area) return;
    area.innerHTML = "";
    var order = ["co2", "temperature", "sea_ice", "sea_level"];
    var shown = 0;
    order.forEach(function (key) {
      var entry = data.entries && data.entries[key];
      if (entry) {
        area.appendChild(buildTrackerCard(entry));
        shown++;
      }
    });
    if (status) {
      status.textContent = shown
        ? "The planet's headline measurements, from the public record. " +
          "Updated monthly."
        : "Tracker data could not be loaded.";
      status.classList.toggle("error", !shown);
    }
  }

  function loadTrackers() {
    var status = document.getElementById("climate-status");
    if (!document.getElementById("trackers")) return;
    fetch("data/trackers.json", { cache: "no-cache" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (data) {
        renderTrackers(data);
        if (window.XieCastLive) {
          window.XieCastLive.registerArtefact({
            id: "trackers", lane: "slow",
            url: "data/trackers.json", render: renderTrackers,
            data: data
          });
        }
      })
      .catch(function () {
        if (status) {
          status.textContent = "Tracker data could not be loaded. " +
            "The measurements are published monthly from the public record.";
          status.classList.add("error");
        }
      });
  }

  /* ---------------- Local Climate Trackers ----------------
   *
   * Renders data/local-trackers.json: per-site measured trackers for
   * the ten pilot sites, in the same audit register as the Vital
   * Signs (source / baseline / data through / attribution footer on
   * every card). A site whose status is "unavailable" renders its
   * reason and no figures at all — a gap is shown as a gap, never
   * filled with an estimate. A signal whose own status is
   * "unavailable" likewise renders its reason in place of a value.
   */

  var LOCAL_SIGNAL_ORDER = [
    "temperature_12m", "rainfall_12m", "frost_season", "heat_season",
    "snow_season"
  ];

  function buildLocalCard(site) {
    var card = el("article", "tracker-card local-card");
    card.appendChild(el("h3", null, site.name));
    if (site.hub_served) {
      card.appendChild(el("p", "local-hub", "Serves " + site.hub_served));
    }

    if (site.status !== "ok") {
      card.appendChild(el("p", "tracker-unavailable", "Not yet published"));
      if (site.reason) {
        card.appendChild(el("p", "tracker-reason", site.reason));
      }
    } else {
      LOCAL_SIGNAL_ORDER.forEach(function (key) {
        var sig = site.signals && site.signals[key];
        if (!sig) return;
        var block = el("div", "local-signal");
        block.appendChild(el("p", "local-signal-title", sig.title));
        if (sig.status !== "ok") {
          block.appendChild(el("p", "tracker-reason",
            "Not available: " + (sig.reason || "insufficient record.")));
        } else {
          block.appendChild(el("p", "local-signal-value", sig.value_label));
          if (sig.detail) {
            block.appendChild(el("p", "tracker-method", sig.detail));
          }
          if (sig.caveat) {
            block.appendChild(el("p", "tracker-method", sig.caveat));
          }
        }
        card.appendChild(block);
      });
    }

    var foot = el("div", "tracker-foot");
    if (site.source) {
      var src = el("p", "tracker-source");
      src.appendChild(document.createTextNode("Source: "));
      src.appendChild(el("strong", null, site.source));
      foot.appendChild(src);
    }
    if (site.baseline) {
      foot.appendChild(el("p", "tracker-through",
        "Baseline: " + site.baseline));
    }
    if (site.data_through) {
      foot.appendChild(el("p", "tracker-through",
        "Data through: " + fmtDate(site.data_through)));
    }
    if (site.attribution) {
      foot.appendChild(el("p", "tracker-attribution", site.attribution));
    }
    card.appendChild(foot);
    return card;
  }

  function renderLocalTrackers(data) {
    var status = document.getElementById("local-climate-status");
    var area = document.getElementById("local-trackers");
    if (!area) return;
    area.innerHTML = "";
    var sites = (data && data.sites) || [];
    sites.forEach(function (site) {
      area.appendChild(buildLocalCard(site));
    });
    if (status) {
      var ok = sites.filter(function (s) { return s.status === "ok"; }).length;
      status.textContent = sites.length
        ? (ok
            ? "How each pilot site's last twelve months compare with " +
              "its own 1991\u20132020 climate. Updated monthly."
            : "The local series are not published yet \u2014 each card " +
              "below states why, in full.")
        : "Local tracker data could not be loaded.";
      status.classList.toggle("error", !sites.length);
    }
  }

  function loadLocalTrackers() {
    var status = document.getElementById("local-climate-status");
    if (!document.getElementById("local-trackers")) return;
    fetch("data/local-trackers.json", { cache: "no-cache" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (data) {
        renderLocalTrackers(data);
        if (window.XieCastLive) {
          window.XieCastLive.registerArtefact({
            id: "local-trackers", lane: "slow",
            url: "data/local-trackers.json",
            render: renderLocalTrackers, data: data
          });
        }
      })
      .catch(function () {
        if (status) {
          status.textContent = "Local tracker data could not be loaded. " +
            "The measurements are published monthly from the public record.";
          status.classList.add("error");
        }
      });
  }

  /* ---------------- Load ---------------- */

  /* ---------------- ENSO Board ----------------
   *
   * Renders data/enso.json: the measured state of El Niño / La Niña
   * from CPC's published tables, in the same audit register as the
   * Vital Signs. XieCast issues no ENSO forecast — the one forecast
   * card carries CPC's outlook, quoted and dated, and the board's
   * standing promise that it will be graded when the seasons close.
   * A block whose status is not "ok" renders its reason, never a
   * placeholder value.
   */

  function ensoFoot(entry) {
    var foot = el("div", "tracker-foot");
    if (entry.source) {
      var src = el("p", "tracker-source");
      src.appendChild(document.createTextNode("Source: "));
      src.appendChild(el("strong", null, entry.source));
      foot.appendChild(src);
    }
    if (entry.attribution) {
      foot.appendChild(el("p", "tracker-attribution", entry.attribution));
    }
    return foot;
  }

  function ensoUnavailable(title, block) {
    var card = el("article", "tracker-card");
    card.appendChild(el("h3", null, title));
    card.appendChild(el("p", "tracker-unavailable", "Not yet published"));
    if (block && block.reason) {
      card.appendChild(el("p", "tracker-reason", block.reason));
    }
    return card;
  }

  function ordinal(n) {
    var s = ["th", "st", "nd", "rd"], v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
  }

  function buildEnsoStateCard(st) {
    if (!st || st.status !== "ok") return ensoUnavailable("State of the Pacific", st);
    var card = el("article", "tracker-card");
    card.appendChild(el("h3", null, "State of the Pacific"));
    card.appendChild(el("p", "tracker-value", st.oni.value_label));
    card.appendChild(el("p", "tracker-method",
      "ONI (Niño-3.4, 3-month mean) for " + st.latest_season + " — " +
      st.oni.phase + ", " + st.oni.band + "." +
      (st.oni.is_series_record
        ? " The highest ONI season in the table, which begins in 1950."
        : "")));
    card.appendChild(el("p", "tracker-method",
      "RONI (the background-adjusted index CPC now headlines): " +
      st.roni.value_label + " — " + st.roni.phase + ", " + st.roni.band +
      ", the " + ordinal(st.roni.rank_all_seasons) + "-highest single " +
      "season in the RONI table. The two indices disagreeing about " +
      "“strongest ever” is itself the measurement: ONI counts the " +
      "warming ocean, RONI subtracts it."));
    if (st.current_event && st.current_event.is_event) {
      card.appendChild(el("p", "tracker-method",
        "The current " + st.current_event.phase + " event has run for " +
        st.current_event.seasons + " consecutive seasons since " +
        st.current_event.start_season + ", peaking so far at " +
        st.current_event.peak_label + " (" + st.current_event.peak_season +
        ") — and it is still running."));
    }
    card.appendChild(el("p", "tracker-method",
      "CPC alert status (CPC's words): “" + st.alert_status + "” — " +
      "ENSO Diagnostic Discussion, " + st.discussion_issued + "."));
    card.appendChild(ensoFoot(st));
    return card;
  }

  function buildEnsoRegionsCard(rg) {
    if (!rg || rg.status !== "ok") return ensoUnavailable("The coastal index — Niño-1+2", rg);
    var card = el("article", "tracker-card");
    card.appendChild(el("h3", null, "The coastal index — Niño-1+2"));
    var m = rg.monthly.latest, w = rg.weekly.latest;
    card.appendChild(el("p", "tracker-value", m.nino12_label));
    card.appendChild(el("p", "tracker-method",
      "Monthly Niño-1+2 anomaly for " + fmtMonth(m.ym) + " (CPC's OISST " +
      "table). The freshest weekly reading, for the week centred " +
      fmtDate(w.week_centred) + ", is " + w.nino12_label + "."));
    if (rg.monthly && rg.monthly.latest) {
      card.appendChild(el("p", "tracker-method",
        "Same month, the whole Pacific (monthly anomalies): Niño-3 " +
        signed(m.nino3) + ", Niño-3.4 " + signed(m.nino34) +
        ", Niño-4 " + signed(m.nino4) + " — the heat is piled against " +
        "the South American coast, which is what makes this a coastal " +
        "event as well as a basin one."));
    }
    card.appendChild(el("p", "tracker-method", rg.method));
    card.appendChild(ensoFoot(rg));
    return card;
  }

  function signed(v) {
    return (v > 0 ? "+" : "") + Number(v).toFixed(2) + " °C";
  }

  function buildEnsoHistoryCard(h) {
    if (!h || h.status !== "ok") return ensoUnavailable("The record since 1950", h);
    var card = el("article", "tracker-card");
    card.appendChild(el("h3", null, "The record since 1950"));
    card.appendChild(el("p", "tracker-method",
      "By CPC's own event definition (five consecutive seasons beyond " +
      "±0.5 °C on the ONI), the record holds " + h.counts.warm +
      " El Niño events and " + h.counts.cold + " La Niña events."));
    if (h.strongest_completed_warm) {
      card.appendChild(el("p", "tracker-method",
        "Strongest completed El Niño: peak " +
        h.strongest_completed_warm.peak_label + " (" +
        h.strongest_completed_warm.peak_season + "). Strongest " +
        "La Niña: " + h.strongest_cold.peak_label + " (" +
        h.strongest_cold.peak_season + "). The event now running has " +
        "already peaked above every completed El Niño on the ONI — " +
        "on CPC's adjusted RONI its peak so far does not yet touch " +
        "the standing record of " + h.roni_context.max.value_label +
        " (" + h.roni_context.max.season + ")."));
    }
    var strip = el("p", "enso-strip");
    h.warm_events.forEach(function (e) {
      strip.appendChild(el("span", "enso-chip warm",
        e.peak_season + " " + e.peak_label + (e.in_progress ? " •" : "")));
    });
    h.cold_events.forEach(function (e) {
      strip.appendChild(el("span", "enso-chip cold",
        e.peak_season + " " + e.peak_label + (e.in_progress ? " •" : "")));
    });
    card.appendChild(strip);
    card.appendChild(el("p", "tracker-method",
      "Every event's peak season, warm then cold (• = still running)."));
    card.appendChild(el("p", "tracker-method", h.method));
    card.appendChild(ensoFoot(h));
    return card;
  }

  function buildEnsoForecastCard(f) {
    if (!f || f.status !== "ok") return ensoUnavailable("CPC's forecast — quoted", f);
    var card = el("article", "tracker-card");
    card.appendChild(el("h3", null, "CPC's forecast — quoted, and graded later"));
    card.appendChild(el("p", "tracker-method",
      "CPC's synopsis, verbatim (" + f.discussion_issued + "): “" +
      f.synopsis_verbatim + "”"));
    if (f.historic_line_verbatim) {
      card.appendChild(el("p", "tracker-method",
        "Also CPC's, from the same discussion: “" +
        f.historic_line_verbatim + "” Last month the same chance was " +
        "put at roughly 60%. Both issuances are in our archive, hashed " +
        "— that is what the archive is for."));
    }
    var table = el("table", "enso-table");
    var thead = el("thead", null);
    var hrow = el("tr", null);
    ["Season", "La Niña", "Neutral", "El Niño"].forEach(function (h) {
      hrow.appendChild(el("th", null, h));
    });
    thead.appendChild(hrow);
    table.appendChild(thead);
    var tbody = el("tbody", null);
    f.probabilities.rows.forEach(function (r) {
      var tr = el("tr", null);
      tr.appendChild(el("td", null, r.season.split(" ")[0]));
      tr.appendChild(el("td", null, r.la_nina + "%"));
      tr.appendChild(el("td", null, r.neutral + "%"));
      tr.appendChild(el("td", null, r.el_nino + "%"));
      tbody.appendChild(tr);
    });
    table.appendChild(tbody);
    card.appendChild(table);
    var s0 = f.strengths.rows[0], s1 = f.strengths.rows[1];
    if (s0 && s1) {
      card.appendChild(el("p", "tracker-method",
        "CPC's strength probabilities: for " + s0.season.split(" ")[0] +
        ", a " + s0.bins_pct[8] + "% chance the season's RONI reaches " +
        "the very-strong band (+2.0 °C or more); for " +
        s1.season.split(" ")[0] + ", " + s1.bins_pct[8] + "%." +
        (f.next_discussion
          ? " Next discussion: " + f.next_discussion + "." : "")));
    }
    card.appendChild(el("p", "tracker-method", f.scorecard_note));
    card.appendChild(ensoFoot(f));
    return card;
  }

  function renderEnso(data) {
    var status = document.getElementById("enso-status");
    var area = document.getElementById("enso-board");
    if (!area) return;
    area.innerHTML = "";
    area.appendChild(buildEnsoStateCard(data.state));
    area.appendChild(buildEnsoRegionsCard(data.regions));
    area.appendChild(buildEnsoHistoryCard(data.history));
    area.appendChild(buildEnsoForecastCard(data.forecast_cpc));
    if (status) {
      var ok = data.state && data.state.status === "ok";
      status.textContent = ok
        ? "The Pacific's measured state, from NOAA's published record — " +
          "and CPC's forecast, quoted with its date."
        : "ENSO board data could not be loaded.";
      status.classList.toggle("error", !ok);
    }
  }

  function loadEnso() {
    var status = document.getElementById("enso-status");
    if (!document.getElementById("enso-board")) return;
    fetch("data/enso.json", { cache: "no-cache" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (data) {
        renderEnso(data);
        if (window.XieCastLive) {
          window.XieCastLive.registerArtefact({
            id: "enso", lane: "slow",
            url: "data/enso.json", render: renderEnso, data: data
          });
        }
      })
      .catch(function () {
        if (status) {
          status.textContent = "ENSO board data could not be loaded. " +
            "The board is rebuilt monthly from NOAA's published record.";
          status.classList.add("error");
        }
      });
  }

  function load() {
    var status = document.getElementById("forecast-status");
    fetch("data/forecast.json", { cache: "no-cache" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (data) {
        renderForecast(data);
        renderScores(data);
        if (window.XieCastLive) {
          window.XieCastLive.registerArtefact({
            id: "forecast", lane: "slow",
            url: "data/forecast.json",
            render: function (fresh) {
              renderForecast(fresh);
              renderScores(fresh);
            },
            data: data
          });
        }
      })
      .catch(function () {
        status.textContent = "Forecast data could not be loaded. " +
          "The first forecast will be issued on " + FIRST_ISSUE_TEXT + ".";
        status.classList.add("error");
      });
  }

  /* ---------------- Signup (handled by email while we build) ----------------
   *
   * There is no backend and nothing is stored by this page. Submitting the
   * form opens the visitor's own email app with a message pre-addressed to
   * hello@xiecast.com, subject "Join XieCast", asking for their name and
   * the sections that interest them. Nothing is sent until the visitor
   * presses send in their own app.
   */

  var SIGNUP_ADDRESS = "hello@xiecast.com";

  function initSignup() {
    var form = document.getElementById("signup-form");
    var message = document.getElementById("signup-message");
    if (!form) return;
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      var input = document.getElementById("signup-email");
      var email = input ? input.value.trim() : "";
      var body = [
        "Hi XieCast,",
        "",
        "Please add me to the XieCast list.",
        "",
        "Founders token: please lock Level 1 at \u00a329 a month for life " +
          "(the list is capped at " +
          (window.XieCastFounders ? window.XieCastFounders.cap : 100) + " names), " +
          "and send me the free founders NFT.",
        "",
        "Name: ",
        "Sections I'm interested in (keep the ones you want): " +
          "Weather / Racing / Football / Darts / Markets",
        email ? "My email: " + email
              : "My email: (I'm sending from this address)",
        ""
      ].join("\n");
      var url = "mailto:" + SIGNUP_ADDRESS +
        "?subject=" + encodeURIComponent("Join XieCast") +
        "&body=" + encodeURIComponent(body);
      message.textContent = "Opening your email app\u2026 If nothing opens, " +
        "write to us at " + SIGNUP_ADDRESS + " with the subject " +
        "\u201cJoin XieCast\u201d.";
      window.location.href = url;
    });
  }

  document.addEventListener("DOMContentLoaded", function () {
    load();
    loadTrackers();
    loadLocalTrackers();
    loadEnso();
    initSearch();
    initSignup();
  });
})();

/* ---------------- PWA shell (Stage 0) ----------------
 *
 * Registers the service worker (offline shell) and runs the install
 * prompts for the Alerts section. Stage 0 collects NO push
 * subscription and requests NO notification permission — that arrives
 * with Stage 1 of the alerts design, on the canonical origin only.
 */
(function () {
  "use strict";

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js").catch(function () {
        /* The site works without the shell; installing is an upgrade. */
      });
    });
  }

  var deferredInstallPrompt = null;

  window.addEventListener("beforeinstallprompt", function (event) {
    event.preventDefault();
    deferredInstallPrompt = event;
    var button = document.getElementById("install-button");
    if (button) button.hidden = false;
  });

  window.addEventListener("appinstalled", function () {
    deferredInstallPrompt = null;
    var box = document.getElementById("install-box");
    var done = document.getElementById("install-done");
    var button = document.getElementById("install-button");
    if (button) button.hidden = true;
    if (done) done.hidden = false;
    if (box) box.setAttribute("data-installed", "true");
  });

  document.addEventListener("DOMContentLoaded", function () {
    var button = document.getElementById("install-button");
    if (button) {
      button.addEventListener("click", function () {
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        deferredInstallPrompt.userChoice.then(function () {
          deferredInstallPrompt = null;
          button.hidden = true;
        });
      });
    }

    var isStandalone =
      (window.matchMedia &&
        window.matchMedia("(display-mode: standalone)").matches) ||
      window.navigator.standalone === true;
    var isIOS = /iphone|ipad|ipod/i.test(window.navigator.userAgent || "");

    if (isStandalone) {
      var done = document.getElementById("install-done");
      if (done) done.hidden = false;
    } else if (isIOS) {
      /* iOS has no install prompt: teach Share -> Add to Home Screen. */
      var help = document.getElementById("ios-install-help");
      if (help) help.hidden = false;
    }
  });
})();

/* ---------------- Live refresh — the page keeps itself current ----------------
 *
 * Two ways a page goes stale, two answers. A visitor who
 * RETURNS is the service worker's side of the bargain (sw.js:
 * network-first navigations, stale-while-revalidate shell, so
 * a published change always arrives). A page left OPEN is this
 * coordinator's: it polls the boards' data artefacts and
 * re-renders a board in place when — and only when — its
 * artefact has actually changed. No reload, and no flicker
 * over numbers that did not move.
 *
 * Each board registers after its first successful render,
 * handing over a probe and a refresh. The probe returns a
 * change token taken from the artefact itself (its
 * generated_utc / fetched_utc stamp, or a hash of the text
 * when it carries neither); a changed token runs the refresh,
 * which re-renders from fresh data — every board prints its
 * artefact's own fetch time, so what is on screen always
 * carries its timestamp. A failed probe or refresh changes
 * nothing: the last good numbers stay, with their timestamp,
 * and no panel is ever blanked by a refresh. Polling runs on
 * two lanes — fast (30 s: the crypto board's manifest, the
 * DEX flow file, the weather run index) and slow (120 s: the
 * other boards) — pauses while the tab is hidden, and catches
 * up the moment it is seen again.
 *
 * Most boards use registerArtefact (one JSON file, one render
 * function; the refresh renders the very copy the probe
 * fetched). The weather block, the crypto board and the Sun &
 * night-sky board register their own probe/refresh pairs
 * through register(), because their artefacts are sharded or
 * paired: their probes watch a small index or manifest, and
 * their refreshes reload the pieces.
 */
(function () {
  "use strict";

  var FAST_MS = 30000;
  var SLOW_MS = 120000;
  var regs = [];
  var started = false;

  function hashText(text) {
    var h = 0x811c9dc5;
    for (var i = 0; i < text.length; i++) {
      h ^= text.charCodeAt(i);
      h = (h * 0x01000193) >>> 0;
    }
    return h.toString(16);
  }

  function stampToken(data) {
    if (data && data.generated_utc) return "G:" + data.generated_utc;
    if (data && data.fetched_utc) return "F:" + data.fetched_utc;
    return null;
  }

  function tokenFor(text, data) {
    return stampToken(data) || ("T:" + text.length + ":" + hashText(text));
  }

  function fetchText(url) {
    return fetch(url, { cache: "no-store" }).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.text();
    });
  }

  function fetchJson(url) {
    return fetch(url, { cache: "no-store" }).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    });
  }

  function runReg(reg) {
    if (reg.busy) return;
    reg.busy = true;
    reg.probe()
      .then(function (token) {
        if (token === null || token === undefined) return null;
        if (reg.token === null || reg.token === undefined) {
          /* First successful probe: take the baseline from
           * what is live now, so an unchanged board is never
           * re-rendered just for having registered. */
          reg.token = token;
          return null;
        }
        if (token === reg.token) return null;
        return reg.refresh().then(function () { reg.token = token; });
      })
      .catch(function () {
        /* A failed probe or refresh keeps the last good
         * numbers on screen; the next tick tries again. */
      })
      .then(function () { reg.busy = false; },
        function () { reg.busy = false; });
  }

  function tick(lane) {
    if (typeof document !== "undefined" && document.hidden) return;
    regs.forEach(function (reg) {
      if (reg.lane === lane) runReg(reg);
    });
  }

  function start() {
    if (started) return;
    started = true;
    setInterval(function () { tick("fast"); }, FAST_MS);
    setInterval(function () { tick("slow"); }, SLOW_MS);
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) { tick("fast"); tick("slow"); }
    });
  }

  function register(reg) {
    for (var i = 0; i < regs.length; i++) {
      if (regs[i].id === reg.id) { regs.splice(i, 1); break; }
    }
    regs.push({
      id: reg.id, lane: reg.lane || "slow",
      token: (reg.token === undefined ? null : reg.token),
      probe: reg.probe, refresh: reg.refresh, busy: false
    });
    start();
  }

  /* The common case: one JSON artefact, one render function.
   * `data` is the artefact the board has just rendered, when
   * it has one, so the first probe can recognise "unchanged"
   * exactly; without a stamp on it, the first probe simply
   * sets the baseline. */
  function registerArtefact(opts) {
    var pending = null;
    register({
      id: opts.id,
      lane: opts.lane,
      token: stampToken(opts.data),
      probe: function () {
        return fetchText(opts.url).then(function (text) {
          var data = null;
          try { data = JSON.parse(text); } catch (e) { data = null; }
          pending = data;
          return tokenFor(text, data);
        });
      },
      refresh: function () {
        var data = pending;
        pending = null;
        if (data !== null && data !== undefined) opts.render(data);
        return Promise.resolve();
      }
    });
  }

  window.XieCastLive = {
    register: register,
    registerArtefact: registerArtefact,
    fetchJson: fetchJson,
    stampToken: stampToken,
    tickNow: function () { tick("fast"); tick("slow"); },
    registrations: function () {
      return regs.map(function (r) { return r.id; });
    },
    FAST_MS: FAST_MS,
    SLOW_MS: SLOW_MS
  };
})();

/* ---------------- Weather where you are ----------------
 *
 * Renders data/local-weather.json: a build-side DISPLAY snapshot
 * (ECMWF Open Data, CC BY 4.0) of the next five days at a list of
 * named places. The page makes no weather API calls and holds no
 * keys. The visitor's approximate position comes from
 * BigDataCloud's free client-side service — called with no
 * coordinates, so it estimates from the connection's IP address;
 * its published terms expressly allow commercial client-side use —
 * and is matched HERE, in the browser, to the nearest snapshot
 * place. The coordinates are never sent to us and nothing is
 * stored. At load the estimate runs first; then, if the
 * visitor has ALREADY granted this site permission for the
 * device position (checked through the Permissions API — the
 * page never prompts at load, and where that API does not
 * exist the device leg does not run at load), the device
 * position refines the estimate, because it is the more
 * precise of the two. The town/city search, the place list and
 * "Use my location" (the browser's own Geolocation API) are
 * explicit choices and override both automatic routes. If the
 * device position is refused or unavailable,
 * "Use my location" falls back to a fresh connection estimate
 * and says which it used; if neither works it says so plainly,
 * and whenever the place on screen is only the default place
 * the line labels it "(default)" rather than letting it pass
 * as a found location. UV and PM2.5 come from the Copernicus
 * Atmosphere Monitoring Service (CAMS) legs of the snapshot:
 * while those legs are not live they arrive as null and render
 * as "not yet available" — never as a substitute number; when
 * they are live the values are CAMS forecasts from the run the
 * snapshot's own method note names. This snapshot is not a scored product: it
 * carries no probabilities and no track record.
 */
(function () {
  "use strict";

  var GEO_URL = "https://api.bigdatacloud.net/data/reverse-geocode-client" +
    "?localityLanguage=en";

  // Appended to the status line whenever the browser refused the
  // device position (Geolocation error code 1): says plainly that
  // location is blocked for this site and how to allow it.
  var LW_LOCATION_BLOCKED_HINT =
    "Your browser is blocking location for this site \u2014 you can " +
    "allow it in your browser\u2019s site settings.";

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function haversineKm(lat1, lon1, lat2, lon2) {
    var p1 = lat1 * Math.PI / 180, p2 = lat2 * Math.PI / 180;
    var dphi = (lat2 - lat1) * Math.PI / 180;
    var dlmb = (lon2 - lon1) * Math.PI / 180;
    var a = Math.sin(dphi / 2) * Math.sin(dphi / 2) +
      Math.cos(p1) * Math.cos(p2) * Math.sin(dlmb / 2) * Math.sin(dlmb / 2);
    return 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(a)));
  }

  function nearestPlace(lat, lon, places) {
    var best = null, bestD = Infinity;
    places.forEach(function (p) {
      var d = haversineKm(lat, lon, p.lat, p.lon);
      if (d < bestD) { bestD = d; best = p; }
    });
    return { place: best, distanceKm: bestD };
  }

  function mph(ms) { return Math.round(ms * 2.23694); }

  function fmtDateTime(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString("en-GB", {
      day: "numeric", month: "long", timeZone: "UTC"
    }) + ", " + d.toLocaleTimeString("en-GB", {
      hour: "2-digit", minute: "2-digit", timeZone: "UTC"
    }) + " UTC";
  }

  function fmtDow(isoDate) {
    var d = new Date(isoDate + "T00:00:00Z");
    if (isNaN(d.getTime())) return isoDate;
    return d.toLocaleDateString("en-GB", { weekday: "short", timeZone: "UTC" });
  }

  function fmtDayShort(isoDate) {
    var d = new Date(isoDate + "T00:00:00Z");
    if (isNaN(d.getTime())) return isoDate;
    return d.toLocaleDateString("en-GB", {
      day: "numeric", month: "short", timeZone: "UTC"
    });
  }

  function fmtClock(minutes) {
    if (typeof minutes !== "number") return "\u2014";
    var m = ((Math.round(minutes) % 1440) + 1440) % 1440;
    var hh = Math.floor(m / 60), mm = m % 60;
    return (hh < 10 ? "0" : "") + hh + ":" + (mm < 10 ? "0" : "") + mm;
  }

  function fmtDaylight(minutes) {
    if (typeof minutes !== "number") return "\u2014";
    var h = Math.floor(minutes / 60), m = Math.round(minutes % 60);
    return h + " h " + (m < 10 ? "0" : "") + m + " min";
  }

  /* LW-PURE-BEGIN — pure string/geometry helpers: no DOM access,
   * no state. The pipeline's test suite extracts this block and
   * runs it under node (tests/test_localweather.py in
   * xie-local-weather). Keep it DOM-free. */

  // The gauge's five zones, brand palette: electric blues rising
  // to amber; the strongest colour is reserved for Extreme.
  var LW_STEP_COLOURS = ["#2f7fc4", "#3aa7ff", "#6fd2ff", "#ffb224", "#ff4040"];
  var LW_STEP_WORDS = ["Quiet", "Noticeable", "Rough", "Severe", "Extreme"];

  function lwPolar(cx, cy, r, angleDeg) {
    var a = angleDeg * Math.PI / 180;
    return [cx + r * Math.cos(a), cy - r * Math.sin(a)];
  }

  function lwArcPath(cx, cy, r, a0, a1) {
    // Arc over the top from angle a0 down to a1 (a0 > a1, degrees).
    var p0 = lwPolar(cx, cy, r, a0), p1 = lwPolar(cx, cy, r, a1);
    var large = a0 - a1 > 180 ? 1 : 0;
    return "M " + p0[0].toFixed(2) + " " + p0[1].toFixed(2) +
      " A " + r + " " + r + " 0 " + large + " 1 " +
      p1[0].toFixed(2) + " " + p1[1].toFixed(2);
  }

  // Needle angle for a step: the centre of its zone (degrees).
  function lwGaugeAngle(step) {
    return 180 - (step - 0.5) * 36;
  }

  // 0-based band index of a value against ascending edges — the
  // same edges the snapshot's dial publishes.
  function lwBandIndex(value, edges) {
    var i = 0;
    while (i < edges.length && value >= edges[i]) i += 1;
    return i;
  }

  // The petrol gauge: one smooth semicircular arc of five
  // contiguous coloured zones with their words along the arc, and
  // a needle into the current step's zone. No segmented blocks.
  function lwGaugeSVG(step) {
    var cx = 118, cy = 112, r = 80, i, a0, a1, lp, tp, bp;
    var zones = "", labels = "";
    for (i = 1; i <= 5; i += 1) {
      a0 = 180 - (i - 1) * 36; a1 = 180 - i * 36;
      zones += '<path class="lw-zone" data-step="' + i + '" d="' +
        lwArcPath(cx, cy, r, a0, a1) + '" fill="none" stroke="' +
        LW_STEP_COLOURS[i - 1] + '" stroke-width="17" opacity="' +
        (i === step ? "1" : "0.35") + '"/>';
      lp = lwPolar(cx, cy, 99, lwGaugeAngle(i));
      labels += '<text class="lw-zone-word" x="' + lp[0].toFixed(1) +
        '" y="' + (lp[1] - 2).toFixed(1) +
        '" text-anchor="middle" font-size="9.5" fill="' +
        (i === step ? "#e9f2fd" : "#5f7392") + '">' +
        LW_STEP_WORDS[i - 1] + "</text>";
    }
    tp = lwPolar(cx, cy, 58, lwGaugeAngle(step));
    bp = lwPolar(cx, cy, -13, lwGaugeAngle(step));
    return '<svg viewBox="0 0 236 128" role="img" aria-label="Severity gauge: ' +
      LW_STEP_WORDS[step - 1] + '">' + zones + labels +
      '<line x1="' + bp[0].toFixed(1) + '" y1="' + bp[1].toFixed(1) +
      '" x2="' + tp[0].toFixed(1) + '" y2="' + tp[1].toFixed(1) +
      '" stroke="#e9f2fd" stroke-width="3.5" stroke-linecap="round"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="7" fill="#0d1628" stroke="#e9f2fd" stroke-width="2.5"/>' +
      "</svg>";
  }

  // The main gauge in miniature, for the day cards: the same five
  // zones in the same colours and order, all shown, the day's own
  // zone lit at full strength and the rest dimmed, with a small
  // needle into the lit zone. Self-explanatory to anyone who has
  // seen the big gauge — it replaces the old lone coloured dot,
  // which meant nothing on its own.
  function lwMiniScaleSVG(step) {
    var cx = 40, cy = 38, r = 27, i, a0, a1, zones = "";
    for (i = 1; i <= 5; i += 1) {
      a0 = 180 - (i - 1) * 36; a1 = 180 - i * 36;
      zones += '<path class="lw-minizone" data-step="' + i + '" d="' +
        lwArcPath(cx, cy, r, a0, a1) + '" fill="none" stroke="' +
        LW_STEP_COLOURS[i - 1] + '" stroke-width="10" opacity="' +
        (i === step ? "1" : "0.3") + '"/>';
    }
    var tp = lwPolar(cx, cy, 17, lwGaugeAngle(step));
    var bp = lwPolar(cx, cy, -5, lwGaugeAngle(step));
    return '<svg viewBox="0 0 80 46" role="img" aria-label="Severity scale: ' +
      LW_STEP_WORDS[step - 1] + '">' + zones +
      '<line x1="' + bp[0].toFixed(1) + '" y1="' + bp[1].toFixed(1) +
      '" x2="' + tp[0].toFixed(1) + '" y2="' + tp[1].toFixed(1) +
      '" stroke="#e9f2fd" stroke-width="2.5" stroke-linecap="round"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="3.5" fill="#0d1628" stroke="#e9f2fd" stroke-width="1.8"/>' +
      "</svg>";
  }

  // Small semicircular gauge for the instrument windows: a track
  // arc and a filled fraction of it.
  function lwMiniArc(frac, colour) {
    var f = Math.max(0, Math.min(1, frac)), value = "";
    if (f > 0.004) {
      value = '<path d="' + lwArcPath(36, 38, 29, 180, 180 - f * 180) +
        '" fill="none" stroke="' + colour +
        '" stroke-width="7" stroke-linecap="round"/>';
    }
    return '<svg viewBox="0 0 72 44"><path d="' +
      lwArcPath(36, 38, 29, 180, 0) +
      '" fill="none" stroke="#1c2c4a" stroke-width="7" stroke-linecap="round"/>' +
      value + "</svg>";
  }

  // Small horizontal bar for the instrument windows.
  function lwMiniBar(frac, colour) {
    var f = Math.max(0, Math.min(1, frac));
    return '<svg viewBox="0 0 72 12"><rect x="1" y="2" width="70" height="8" rx="4" fill="#1c2c4a"/>' +
      (f > 0.004
        ? '<rect x="1" y="2" width="' + (70 * f).toFixed(1) +
          '" height="8" rx="4" fill="' + colour + '"/>'
        : "") + "</svg>";
  }

  // The sun window's arc: the sun's path, sun at its peak.
  function lwSunArc() {
    return '<svg viewBox="0 0 72 44"><path d="' +
      lwArcPath(36, 38, 29, 180, 0) +
      '" fill="none" stroke="#ffb224" stroke-width="2.5" stroke-dasharray="3 3.5" opacity="0.75"/>' +
      '<line x1="2" y1="38" x2="70" y2="38" stroke="#1c2c4a" stroke-width="2"/>' +
      '<circle cx="36" cy="9" r="5" fill="#ffb224"/></svg>';
  }

  // The moon drawn at its illumination: a dark disc plus the lit
  // part — the classic outer-limb + terminator-ellipse shape.
  // Waxing moons are lit on the right (northern view); southern
  // places see the mirror image.
  function lwMoonSVG(illum, waxing, southern) {
    var k = Math.max(0, Math.min(1, illum));
    var rx = Math.max(0.01, 17 * Math.abs(2 * k - 1));
    var sweep = k > 0.5 ? 1 : 0;
    var lit = '<path d="M 24 7 A 17 17 0 0 1 24 41 A ' + rx.toFixed(2) +
      " 17 0 0 " + sweep + ' 24 7 Z" fill="#ffe9a8"/>';
    var mirror = waxing === southern;
    return '<svg viewBox="0 0 48 48"><circle cx="24" cy="24" r="17" fill="#101a2e" stroke="#3a4f74" stroke-width="1.5"/>' +
      (mirror
        ? '<g transform="translate(48 0) scale(-1 1)">' + lit + "</g>"
        : lit) + "</svg>";
  }

  var LW_CLOUD =
    '<path d="M13.5 35a7.5 7.5 0 0 1 .7-14.95 9.8 9.8 0 0 1 18.9-1.3A7 7 0 0 1 34.5 35Z" fill="#0e1930" stroke="#9fc3e8" stroke-width="2.4" stroke-linejoin="round"/>';

  function lwSunRays(cx, cy, r0, r1) {
    var s = "", i, p0, p1;
    for (i = 0; i < 8; i += 1) {
      p0 = lwPolar(cx, cy, r0, i * 45);
      p1 = lwPolar(cx, cy, r1, i * 45);
      s += '<line x1="' + p0[0].toFixed(1) + '" y1="' + p0[1].toFixed(1) +
        '" x2="' + p1[0].toFixed(1) + '" y2="' + p1[1].toFixed(1) + '"/>';
    }
    return '<g stroke="#ffb224" stroke-width="2.6" stroke-linecap="round">' + s + "</g>";
  }

  function lwDrops(slant, long) {
    var s = "";
    [17.5, 24, 30.5].forEach(function (x) {
      s += '<line x1="' + x + '" y1="39" x2="' + (x - slant) +
        '" y2="' + (long ? 45.5 : 43.5) + '"/>';
    });
    return '<g stroke="#3aa7ff" stroke-width="2.6" stroke-linecap="round">' + s + "</g>";
  }

  var LW_FLAKES = [18, 25, 32].map(function (x, i) {
    var y = i === 1 ? 43 : 41.5;
    return '<g stroke="#cfe8ff" stroke-width="1.7" stroke-linecap="round">' +
      '<line x1="' + (x - 3) + '" y1="' + y + '" x2="' + (x + 3) + '" y2="' + y + '"/>' +
      '<line x1="' + x + '" y1="' + (y - 3) + '" x2="' + x + '" y2="' + (y + 3) + '"/>' +
      '<line x1="' + (x - 2.1) + '" y1="' + (y - 2.1) + '" x2="' + (x + 2.1) + '" y2="' + (y + 2.1) + '"/>' +
      '<line x1="' + (x - 2.1) + '" y1="' + (y + 2.1) + '" x2="' + (x + 2.1) + '" y2="' + (y - 2.1) + '"/></g>';
  }).join("");

  // The classic weather pictograms, drawn in the site's style.
  function lwGlyph(key) {
    var open = '<svg viewBox="0 0 48 48" aria-hidden="true">';
    switch (key) {
      case "sunny":
        return open + '<circle cx="24" cy="24" r="7" fill="#ffb224"/>' +
          lwSunRays(24, 24, 11, 15.5) + "</svg>";
      case "partly-cloudy":
        return open + '<circle cx="17.5" cy="16.5" r="5" fill="#ffb224"/>' +
          lwSunRays(17.5, 16.5, 8, 11) +
          '<g transform="translate(7 8)">' + LW_CLOUD + "</g></svg>";
      case "cloudy":
        return open + '<g transform="translate(3 3) scale(0.94)">' +
          LW_CLOUD + "</g></svg>";
      case "overcast":
        return open +
          '<g transform="translate(-6 -7) scale(0.88)" opacity="0.55">' + LW_CLOUD + "</g>" +
          '<g transform="translate(8 6) scale(0.94)">' + LW_CLOUD + "</g></svg>";
      case "showers":
        return open + '<g transform="translate(3 -2) scale(0.94)">' +
          LW_CLOUD + "</g>" + lwDrops(0, false) + "</svg>";
      case "rain":
        return open + '<g transform="translate(3 -2) scale(0.94)">' +
          LW_CLOUD + "</g>" + lwDrops(2, true) + "</svg>";
      case "heavy-rain":
        return open + '<g transform="translate(3 -3) scale(0.94)">' +
          LW_CLOUD + "</g>" + lwDrops(2.5, true) +
          '<g stroke="#3aa7ff" stroke-width="2.6" stroke-linecap="round">' +
          '<line x1="11" y1="39" x2="9" y2="45.5"/><line x1="37" y1="39" x2="35" y2="45.5"/></g></svg>';
      case "snow":
        return open + '<g transform="translate(3 -3) scale(0.94)">' +
          LW_CLOUD + "</g>" + LW_FLAKES + "</svg>";
      case "thunder":
        return open + '<g transform="translate(3 -3) scale(0.94)">' +
          LW_CLOUD + "</g>" +
          '<polygon points="26,32 19.5,43 24,43 21.8,47.5 31.5,36.5 26.8,36.5 29.5,32" fill="#ffb224"/></svg>';
      case "wind":
        return open +
          '<g fill="none" stroke="#6fd2ff" stroke-width="2.8" stroke-linecap="round">' +
          '<path d="M6 18h21a5 5 0 1 0-5-5"/>' +
          '<path d="M4 26.5h28.5a5 5 0 1 1-5 5"/>' +
          '<path d="M9 35h14"/></g></svg>';
      default:
        throw new Error("unknown condition glyph: " + key);
    }
  }

  // Search folding: lowercase + accent strip — the mirror of the
  // pipeline's fold_name (NFKD, drop combining marks), so a typed
  // query and a search-index key fold the same way ("Zürich" ->
  // "zurich", "São Paulo" -> "sao paulo"). DOM-free, like
  // everything between the LW-PURE markers.
  function lwFoldName(text) {
    return String(text).normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  }

  /* LW-PURE-END */

  /* ---- Sharded data flow (the great place expansion) ----
   *
   * The block no longer loads one monolithic snapshot. It loads:
   *   data/weather/index.json  — the run manifest (run id, the
   *     shard table, the default place);
   *   data/weather/mini.json   — the compact mini-gazetteer of
   *     every published place (10,000+), used for nearest-place
   *     matching and search-result lines;
   *   data/weather/<shard>.json — one country (or region) forecast
   *     shard at a time, fetched only when a place in it is shown;
   *   data/search/manifest.json — the search routing manifest
   *     (which prefixes have their own shard; which packed tail
   *     bucket holds which first characters);
   *   data/search/<xx>.json    — a hot prefix shard (Latin
   *     two-letter prefixes with real traffic shape);
   *   data/search/tail-*.json  — packed per-script buckets
   *     holding the native-script long tail.
   * Place names and locations: GeoNames (CC BY). */

  var MANIFEST_URL = "data/weather/index.json";
  var MINI_URL = "data/weather/mini.json";
  var WEATHER_DIR = "data/weather/";
  var SEARCH_DIR = "data/search/";
  var SEARCH_MANIFEST_URL = "data/search/manifest.json";

  var manifest = null;
  var miniRows = [];
  var miniById = {};
  var shardDocs = {};    // shard key -> Promise<doc>
  var shardPlaces = {};  // shard key -> [place]
  var byId = {};         // place id -> place (loaded shards only)
  var currentId = null;
  var currentShard = null;
  var currentLabel = null;
  var detectedId = null;
  var explicitId = null;
  var searchId = null;

  function miniRow(r) {
    return {
      id: r[0], name: r[1], region: r[2], country: r[3],
      country_code: r[4], lat: r[5], lon: r[6], pop: r[7],
      shard: r[8]
    };
  }

  // "Name, Region, Country" — the same line the search results
  // use. A name that already carries its region ("Heathrow,
  // London") does not get a second one appended.
  function placeTitle(place) {
    var title = place.name;
    if (place.region && place.name.indexOf(",") === -1) {
      title += ", " + place.region;
    }
    return title + ", " + place.country;
  }

  function defaultId() {
    return manifest ? manifest.default_place.id : null;
  }

  function loadShard(key) {
    if (!shardDocs[key]) {
      var file = manifest.shards[key].file;
      shardDocs[key] = fetch(WEATHER_DIR + file, { cache: "no-cache" })
        .then(function (res) {
          if (!res.ok) throw new Error("HTTP " + res.status);
          return res.json();
        })
        .then(function (doc) {
          shardPlaces[key] = doc.places;
          doc.places.forEach(function (p) { byId[p.id] = p; });
          // The UV/air method note travels with the snapshot
          // itself: while the CAMS legs are live it names the
          // CAMS run and carries the Copernicus attribution;
          // while they are not, it says so. The static text in
          // the page is the fallback if a shard predates it.
          var uvNote = document.getElementById("lw-uv-note");
          if (uvNote && doc.uv_pm25 && doc.uv_pm25.note) {
            uvNote.textContent = doc.uv_pm25.note;
          }
          return doc;
        });
    }
    return shardDocs[key];
  }

  function ensurePlace(id) {
    if (byId[id]) return Promise.resolve(byId[id]);
    var row = miniById[id];
    if (!row) return Promise.reject(new Error("unknown place " + id));
    return loadShard(row.shard).then(function () { return byId[id]; });
  }

  function fillSelect(shardKey) {
    var select = document.getElementById("lw-place-select");
    if (!select) return;
    select.innerHTML = "";
    (shardPlaces[shardKey] || []).forEach(function (p) {
      var opt = document.createElement("option");
      opt.value = p.id;
      opt.textContent = placeTitle(p);
      select.appendChild(opt);
    });
    currentShard = shardKey;
    if (currentId && byId[currentId] &&
        miniById[currentId] && miniById[currentId].shard === shardKey) {
      select.value = currentId;
    }
  }

  function dialMeaning(day) {
    var drivers = (day.dial.drivers || []).join(" ");
    if (drivers.indexOf("heat") >= 0) {
      return "Heat this strong makes outdoor work harder.";
    }
    if (drivers.indexOf("wind") >= 0) {
      return "Strong wind could disrupt outdoor work.";
    }
    if (drivers.indexOf("rain") >= 0) {
      return "Heavy rain could disrupt outdoor work.";
    }
    if (drivers.indexOf("cold") >= 0) {
      return "Cold this sharp makes outdoor work harder.";
    }
    return LW_DIAL_MEANING[day.dial.reading] || "";
  }

  var LW_DIAL_MEANING = {
    "Quiet": "Nothing unusual in the forecast.",
    "Noticeable": "Wind or rain worth planning around.",
    "Rough": "Strong wind or heavy rain could disrupt outdoor work.",
    "Severe": "Conditions likely to stop outdoor work.",
    "Extreme": "Dangerous conditions forecast."
  };

  function uvBand(value) {
    if (value >= 8) return "Very high";
    if (value >= 6) return "High";
    if (value >= 3) return "Moderate";
    return "Low";
  }

  function uvColour(value) {
    if (value >= 8) return "#c2553f";
    if (value >= 6) return "#d08a2c";
    if (value >= 3) return "#c8b23a";
    return "#3f9d6b";
  }

  function pmColour(value) {
    if (value >= 35) return "#c2553f";
    if (value >= 20) return "#d08a2c";
    if (value >= 10) return "#c8b23a";
    return "#3f9d6b";
  }

  function render(place, sourceLabel) {
    var nameEl = document.getElementById("lw-place-name");
    var subEl = document.getElementById("lw-place-sub");
    var runEl = document.getElementById("lw-run");
    var today = place.days[0];

    nameEl.textContent = placeTitle(place);
    subEl.textContent = sourceLabel;
    currentLabel = sourceLabel;
    runEl.textContent = "From our latest forecast run \u2014 ECMWF, " +
      fmtDateTime(manifest.run_base_utc) + ".";
    document.getElementById("lw-grid-note").textContent =
      "Forecast for the grid point nearest to " + place.name +
      " \u2014 the grid is spaced about 25 km (0.25\u00b0), so places " +
      "close together can share a grid point and show the same values.";

    var hero = document.getElementById("lw-hero");
    if (hero) {
      hero.innerHTML =
        '<div class="lw-hero-glyph">' + lwGlyph(today.condition.key) + '</div>' +
        '<div class="lw-hero-text">' +
          '<p class="lw-hero-temp">' + Math.round(today.tmax_c) +
            '\u00b0</p>' +
          '<p class="lw-hero-min">Low ' + Math.round(today.tmin_c) +
            '\u00b0 \u00b7 ' + today.condition.label + '</p>' +
        '</div>';
    }

    // The petrol gauge + its word and drivers.
    var gauge = document.getElementById("lw-gauge");
    gauge.innerHTML = lwGaugeSVG(today.dial.step);
    gauge.setAttribute("aria-label",
      "Today's severity gauge: " + today.dial.label);
    var labelEl = document.getElementById("lw-dial-label");
    var driverText = today.dial.drivers.join(" ");
    var iconKey = driverText.indexOf("wind") >= 0 ? "wind"
      : (driverText.indexOf("rain") >= 0 ? "rain"
      : (driverText.indexOf("heat") >= 0 ? "sunny" : "cloudy"));
    labelEl.innerHTML = '<span class="lw-dial-icon">' +
      lwGlyph(iconKey) + '</span>' + today.dial.reading;
    var meaning = document.getElementById("lw-dial-meaning");
    if (meaning) {
      meaning.textContent = dialMeaning(today);
    }
    document.getElementById("lw-dial-drivers").textContent =
      "What moved it: " + today.dial.drivers.join(", ") + ".";

    // The instrument panel: small gauges first, numbers beneath.
    var panel = document.getElementById("lw-panel");
    panel.innerHTML = "";
    function win(label, vizSVG, lines, extraClass) {
      var w = el("div", "lw-win" + (extraClass ? " " + extraClass : ""));
      var viz = el("div", "lw-win-viz");
      viz.innerHTML = vizSVG;
      w.appendChild(viz);
      lines.forEach(function (line, i) {
        w.appendChild(el("p",
          (i === 0 ? "lw-win-value" : "lw-win-sub") + " cellbox", line));
      });
      w.appendChild(el("p", "lw-win-label cellbox", label));
      panel.appendChild(w);
    }
    var gustColour = LW_STEP_COLOURS[lwBandIndex(today.gust_ms, [11, 17, 25, 33])];
    win("Wind gust",
      lwMiniArc(today.gust_ms / 40, gustColour),
      [mph(today.gust_ms) + " mph", today.gust_word + " \u00b7 " +
        today.gust_ms.toFixed(1) + " m/s"]);
    win("Rain today",
      lwMiniBar(today.rain_mm / 50, "#3aa7ff"),
      [today.rain_mm.toFixed(1) + " mm", "total today"]);
    win("Feels like",
      lwMiniArc((today.feels_like_c + 10) / 50, "#6fd2ff"),
      [today.feels_like_c.toFixed(1) + " \u00b0C", "at today's warmest point"]);
    win("Humidity",
      lwMiniBar(today.humidity_pct / 100, "#6fd2ff"),
      [today.humidity_pct + "%", "day's mean"]);
    win("Pressure",
      lwMiniArc((today.pressure_hpa - 970) / 80, "#3aa7ff"),
      [Math.round(today.pressure_hpa) + " hPa",
       place.pressure_trend.direction + " over the 5 days"]);
    var sun = place.astro && place.astro.sun;
    if (sun && typeof sun.sunrise_min === "number") {
      var change = typeof sun.daylight_change_min === "number"
        ? (sun.daylight_change_min > 0 ? "+" : "") +
          sun.daylight_change_min + " min vs yesterday"
        : "day length steady";
      win("Sun", lwSunArc(),
        [fmtClock(sun.sunrise_min) + "\u2013" + fmtClock(sun.sunset_min),
         "Daylight " + fmtDaylight(sun.daylight_min),
         change + " \u00b7 dusk " + fmtClock(sun.civil_dusk_min)]);
    } else {
      win("Sun", lwSunArc(), ["\u2014", "No sunrise on this date"], "off");
    }
    var moon = place.astro && place.astro.moon;
    if (moon) {
      win("Moon",
        lwMoonSVG(moon.illumination_pct / 100, moon.waxing, moon.southern),
        [moon.illumination_pct + "% lit", moon.name], "moonwin");
    }
    win("UV", lwMiniArc(typeof today.uv === "number" ? today.uv / 11 : 0,
        typeof today.uv === "number" ? uvColour(today.uv) : "#5f7392"),
      typeof today.uv === "number"
        ? [String(today.uv), uvBand(today.uv) + " today"]
        : ["\u2014", "Awaiting CAMS"],
      typeof today.uv !== "number" ? "off" : "");
    var pm25 = typeof today.pm25_ugm3 === "number" ? today.pm25_ugm3 : null;
    var pm10 = typeof today.pm10_ugm3 === "number" ? today.pm10_ugm3 : null;
    win("Air", lwMiniBar(pm25 === null ? 0 : Math.min(1, pm25 / 50),
        pm25 === null ? "#5f7392" : pmColour(pm25)),
      pm25 === null ? ["\u2014", "Awaiting CAMS"]
        : [pm25.toFixed(0) + (pm10 !== null ? " / " + pm10.toFixed(0) : "") +
           " \u00b5g/m\u00b3",
           pm10 !== null ? "PM2.5 \u00b7 PM10" : (today.pm25_band || "PM2.5")],
      pm25 === null ? "off" : "");
    var sea = today.sea;
    win("Sea", lwMiniArc(sea ? Math.min(1, sea.wave_m / 4) : 0,
        sea ? "#3aa7ff" : "#5f7392"),
      sea
        ? [sea.wave_m.toFixed(1) + " m",
           (sea.period_s ? sea.period_s.toFixed(1) + " s \u00b7 " : "") +
           (sea.dir_word || "waves")]
        : ["\u2014", today.sea_checked ? "Inland or no sea"
             : "Not in snapshot"],
      sea ? "" : "off");
    var tide = today.tide;
    win("Tide", lwMiniBar(0, "#3aa7ff"),
      tide && tide.state
        ? [tide.state + (tide.time ? " " + tide.time : ""), "official feed"]
        : ["\u2014", "No official feed"],
      tide && tide.state ? "" : "off");

    // The five days as cards.
    var wettest = 0;
    place.days.forEach(function (d) {
      if (d.rain_mm > wettest) wettest = d.rain_mm;
    });
    var days = document.getElementById("lw-days");
    days.innerHTML = "";
    place.days.forEach(function (day) {
      var cell = el("div", "lw-day");
      var head = el("div", "lw-day-head");
      var glyph = el("span", "lw-glyph");
      glyph.innerHTML = lwGlyph(day.condition.key);
      head.appendChild(glyph);
      var headText = el("div", "lw-day-headtext");
      headText.appendChild(el("p", "lw-day-dow cellbox",
        fmtDow(day.date) + " " + fmtDayShort(day.date)));
      var condLine = day.condition.label;
      var cond = el("p", "lw-day-cond cellbox", condLine);
      if (day.condition.windy) {
        var windChip = el("span", "lw-windchip");
        windChip.innerHTML = lwGlyph("wind");
        cond.appendChild(windChip);
        cond.appendChild(document.createTextNode(" windy"));
      }
      headText.appendChild(cond);
      head.appendChild(headText);
      cell.appendChild(head);
      cell.appendChild(el("p", "lw-day-temps cellbox",
        day.tmax_c.toFixed(0) + "\u00b0 / " + day.tmin_c.toFixed(0) + "\u00b0"));
      if (typeof day.feels_like_c === "number") {
        cell.appendChild(el("p", "lw-day-feels cellbox",
          "Feels like " + day.feels_like_c.toFixed(0) + "\u00b0"));
      }
      var rainRow = el("div", "lw-day-rain cellbox");
      rainRow.appendChild(el("span", "lw-day-rainlabel",
        "Rain " + day.rain_mm.toFixed(1) + " mm"));
      var bar = el("span", "lw-rainbar");
      var fill = el("i", null);
      fill.style.width = wettest > 0
        ? Math.round(day.rain_mm / wettest * 100) + "%" : "0%";
      bar.appendChild(fill);
      rainRow.appendChild(bar);
      cell.appendChild(rainRow);
      cell.appendChild(el("p", "lw-day-detail cellbox",
        "Gusts " + mph(day.gust_ms) + " mph \u00b7 " + day.gust_word));
      var dialLine = el("p", "lw-day-dial cellbox");
      var scale = el("span", "lw-miniscale");
      scale.innerHTML = lwMiniScaleSVG(day.dial.step);
      dialLine.appendChild(scale);
      dialLine.appendChild(document.createTextNode(day.dial.label));
      cell.appendChild(dialLine);
      days.appendChild(cell);
    });

    // The place list follows the loaded shard: showing a place
    // from another country re-lists the dropdown with its shard.
    var row = miniById[place.id];
    if (row && row.shard !== currentShard && shardPlaces[row.shard]) {
      fillSelect(row.shard);
    }
    var select = document.getElementById("lw-place-select");
    if (select && select.value !== place.id) select.value = place.id;
    currentId = place.id;

    // Publish the place on show for other sections — the Sun &
    // night-sky board joins its per-place aurora panel to this
    // place (its coordinates and its astronomy). Additive only:
    // nothing in the weather block reads this back.
    var published = {
      id: place.id, title: placeTitle(place), name: place.name,
      lat: place.lat, lon: place.lon, tz: place.tz || null,
      astro: place.astro || null,
      isDefault: place.id === defaultId()
    };
    window.XieCastPlace = published;
    try {
      document.dispatchEvent(new CustomEvent("xiecast:place",
        { detail: published }));
    } catch (e) { /* older engines: the global still carries it */ }
  }

  function show(id, sourceLabel) {
    if (!id) return Promise.resolve();
    return ensurePlace(id).then(function (place) {
      if (place) render(place, sourceLabel);
    }).catch(function () { /* keep whatever is on screen */ });
  }

  /* ---- Search: the headline. The routing manifest (fetched
   * once, on first use) says where a query's keys live: a hot
   * prefix has its own shard file, exactly as before; any other
   * query is routed by its first character to a packed tail
   * bucket. Either way the fetched file's keys are filtered by
   * the full typed query, so results are identical under both
   * schemes — ranked by population, every line name + region +
   * country, coordinates appended when two lines would
   * otherwise be identical. ---- */

  var searchRoutePromise = null;  // -> {hot:Set, byChar:Map} | null
  var searchFiles = {};           // file name -> Promise<keys | null>

  function loadSearchRoute() {
    if (!searchRoutePromise) {
      searchRoutePromise = fetch(SEARCH_MANIFEST_URL, { cache: "no-cache" })
        .then(function (res) { return res.ok ? res.json() : null; })
        .then(function (doc) {
          if (!doc || !doc.hot || !doc.tail) return null;
          var byChar = new Map();
          Object.keys(doc.tail).forEach(function (file) {
            // Array.from iterates code points, so a non-BMP
            // first character routes as one character.
            Array.from(doc.tail[file]).forEach(function (ch) {
              byChar.set(ch, file);
            });
          });
          return { hot: new Set(doc.hot), byChar: byChar };
        })
        .catch(function () { return null; });
    }
    return searchRoutePromise;
  }

  function fetchSearchFile(file) {
    if (!searchFiles[file]) {
      searchFiles[file] = fetch(
        SEARCH_DIR + encodeURIComponent(file),
        { cache: "no-cache" })
        .then(function (res) { return res.ok ? res.json() : null; })
        .then(function (doc) { return doc ? doc.keys : null; })
        .catch(function () { return null; });
    }
    return searchFiles[file];
  }

  function fetchSearchKeys(q) {
    // First two code points — the same prefix the pipeline
    // shards by (q.slice(0, 2) would split a non-BMP character).
    var chars = Array.from(q);
    var prefix = chars.slice(0, 2).join("");
    return loadSearchRoute().then(function (route) {
      if (!route) {
        // No routing manifest (an older artefact set): the
        // per-prefix shard is the only scheme there is.
        return fetchSearchFile(prefix + ".json");
      }
      if (route.hot.has(prefix)) {
        return fetchSearchFile(prefix + ".json");
      }
      var file = route.byChar.get(chars[0]);
      return file ? fetchSearchFile(file) : null;
    });
  }

  function lwSearch(query) {
    var q = lwFoldName(query);
    if (q.length < 2) return Promise.resolve([]);
    return fetchSearchKeys(q).then(function (keys) {
      if (!keys) return [];
      var seen = {}, rows = [];
      Object.keys(keys).forEach(function (key) {
        if (key.indexOf(q) === 0) {
          keys[key].forEach(function (id) {
            if (!seen[id] && miniById[id]) {
              seen[id] = true;
              rows.push(miniById[id]);
            }
          });
        }
      });
      rows.sort(function (a, b) {
        return (b.pop - a.pop) || (a.name < b.name ? -1 : 1);
      });
      return rows.slice(0, 10);
    });
  }

  function fmtCoord(lat, lon) {
    return Math.abs(lat).toFixed(2) + "\u00b0" + (lat >= 0 ? "N" : "S") +
      " " + Math.abs(lon).toFixed(2) + "\u00b0" + (lon >= 0 ? "E" : "W");
  }

  function renderSearchResults(rows) {
    var list = document.getElementById("lw-search-results");
    if (!list) return;
    list.innerHTML = "";
    if (!rows.length) { list.hidden = true; return; }
    var lines = rows.map(function (row) { return placeTitle(row); });
    var counts = {};
    lines.forEach(function (line) { counts[line] = (counts[line] || 0) + 1; });
    rows.forEach(function (row, i) {
      var li = document.createElement("li");
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "lw-search-result";
      btn.textContent = counts[lines[i]] > 1
        ? lines[i] + " \u00b7 " + fmtCoord(row.lat, row.lon)
        : lines[i];
      btn.addEventListener("click", function () {
        list.hidden = true;
        searchId = row.id;
        show(row.id, "You searched for this place.");
      });
      li.appendChild(btn);
      list.appendChild(li);
    });
    list.hidden = false;
  }

  // One connection estimate: BigDataCloud's client-side lookup,
  // matched here to the nearest published place. Resolves with
  // the nearest-place hit and rejects on any failure, so callers
  // decide what a failure means. The lookup is given eight
  // seconds: a connection that never answers must end as a
  // failure the page can talk about, not as a wait that never
  // ends. Used at load time (detectFromConnection) and again —
  // fresh, never the cached load-time value — when "Use my
  // location" cannot get a device position.
  function estimateFromConnection() {
    var request;
    if (typeof AbortController !== "undefined") {
      var controller = new AbortController();
      var timer = setTimeout(function () { controller.abort(); }, 8000);
      request = fetch(GEO_URL,
        { cache: "no-store", signal: controller.signal })
        .then(function (res) { clearTimeout(timer); return res; },
          function (err) { clearTimeout(timer); throw err; });
    } else {
      request = fetch(GEO_URL, { cache: "no-store" });
    }
    return request
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (geo) {
        if (typeof geo.latitude !== "number" ||
            typeof geo.longitude !== "number") {
          throw new Error("no coordinates in response");
        }
        return nearestPlace(geo.latitude, geo.longitude, miniRows);
      });
  }

  function detectFromConnection() {
    return estimateFromConnection()
      .then(function (hit) {
        detectedId = hit.place.id;
        if (!explicitId && !searchId) {
          return show(detectedId,
            "Approximate \u2014 from your connection. " +
            "Nearest place, about " +
            Math.round(hit.distanceKm) + " km away.");
        }
        return null;
      })
      .catch(function () {
        if (!explicitId && !searchId && currentId === defaultId()) {
          return show(defaultId(), "We could not estimate your area " +
            "from your connection, so this is our home place " +
            "(default) \u2014 search below, pick a place, or use " +
            "your location.");
        }
        return null;
      });
  }

  // Load-time refinement from the device position — the second
  // automatic route, and the one that saves a visitor whose
  // connection estimate fails or never answers on their
  // network. It runs ONLY when the visitor has already granted
  // this site permission for the device position: the
  // Permissions API is asked first, and unless it answers
  // "granted" the device is never asked at load (no prompt
  // ever appears at load; where the Permissions API does not
  // exist, this leg does not run and the "Use my location"
  // button remains the way to grant it). A granted device
  // position is more precise than the connection estimate, so
  // it refines it — but an explicit choice (the list, a
  // search, or the button) always wins over both automatic
  // routes, whenever it was made.
  function refineFromDeviceIfGranted() {
    if (!navigator.geolocation || !navigator.permissions ||
        !navigator.permissions.query) return;
    var query;
    try {
      query = navigator.permissions.query({ name: "geolocation" });
    } catch (e) { return; }
    Promise.resolve(query)
      .then(function (status) {
        if (!status || status.state !== "granted") return;
        navigator.geolocation.getCurrentPosition(function (pos) {
          var hit = nearestPlace(
            pos.coords.latitude, pos.coords.longitude, miniRows);
          detectedId = hit.place.id;
          if (!explicitId && !searchId) {
            show(hit.place.id, "Showing " + placeTitle(hit.place) +
              " \u2014 from your device location.");
          }
        }, function () {
          /* The granted position did not arrive (a timeout, or
           * the device could not fix): keep whatever the
           * connection estimate or the default put on screen. */
        }, { timeout: 10000, maximumAge: 600000 });
      })
      .catch(function () {
        /* The Permissions API declined to answer: no device
         * leg at load. */
      });
  }

  // Live refresh for this block (registered with the page's
  // coordinator at load): the probe watches the run manifest —
  // a new forecast run is the only thing that changes this
  // block's data. The refresh reloads the manifest and the
  // mini-gazetteer, drops every cached shard, and re-renders
  // the place currently on screen under its existing status
  // line: the visitor's place never moves because the data
  // did, and a failed refresh leaves the current strip
  // untouched.
  function refreshWeatherData() {
    function okJson(res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    }
    return Promise.all([
      fetch(MANIFEST_URL, { cache: "no-store" }).then(okJson),
      fetch(MINI_URL, { cache: "no-store" }).then(okJson)
    ]).then(function (pair) {
      manifest = pair[0];
      miniRows = pair[1].places.map(miniRow);
      miniById = {};
      miniRows.forEach(function (row) { miniById[row.id] = row; });
      shardDocs = {};
      shardPlaces = {};
      byId = {};
      var id = currentId || defaultId();
      if (!id) return null;
      return ensurePlace(id).then(function (place) {
        if (place) {
          render(place, currentLabel ||
            ("Showing " + placeTitle(place) + "."));
        }
      });
    });
  }

  function initLocalWeather() {
    var nameEl = document.getElementById("lw-place-name");
    if (!nameEl) return;
    function okJson(res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    }
    Promise.all([
      fetch(MANIFEST_URL, { cache: "no-cache" }).then(okJson),
      fetch(MINI_URL, { cache: "no-cache" }).then(okJson)
    ])
      .then(function (pair) {
        manifest = pair[0];
        miniRows = pair[1].places.map(miniRow);
        miniRows.forEach(function (row) { miniById[row.id] = row; });
        var def = manifest.default_place;
        return loadShard(def.shard).then(function () {
          fillSelect(def.shard);
          render(byId[def.id], "Showing our home place (default) while " +
            "we estimate your approximate area\u2026");
          detectFromConnection().then(refineFromDeviceIfGranted);
          if (window.XieCastLive) {
            window.XieCastLive.register({
              id: "weather", lane: "fast",
              token: "R:" + (manifest && manifest.run_base_utc),
              probe: function () {
                return window.XieCastLive.fetchJson(MANIFEST_URL)
                  .then(function (fresh) {
                    return "R:" + (fresh && fresh.run_base_utc);
                  });
              },
              refresh: refreshWeatherData
            });
          }
        });
      })
      .catch(function () {
        nameEl.textContent = "Weather where you are";
        document.getElementById("lw-place-sub").textContent =
          "The local snapshot could not be loaded.";
      });

    var locate = document.getElementById("lw-locate");
    if (locate) {
      locate.addEventListener("click", function () {
        if (!manifest) return;
        locate.textContent = "Locating\u2026";
        var subEl = document.getElementById("lw-place-sub");
        function restore() { locate.textContent = "Use my location"; }
        // Both routes failed: the place on screen stays, and the
        // status line says so plainly — naming what is still on
        // screen, with the (default) tag when that is only the
        // default place, never presenting it as found.
        function couldNotLocate(denied) {
          restore();
          var here = byId[currentId];
          var text = "We could not find your location.";
          if (here) {
            text += " You are still seeing " + placeTitle(here) +
              (currentId === defaultId() ? " (default)" : "") + ".";
          }
          text += " Pick a place from the list or search for one " +
            "instead.";
          if (denied) text += " " + LW_LOCATION_BLOCKED_HINT;
          subEl.textContent = text;
        }
        // The device position failed (or there is no Geolocation
        // API): fall back to a FRESH connection estimate — the
        // lookup is re-run on the press, not reused from load.
        function fromConnection(denied) {
          estimateFromConnection()
            .then(function (hit) {
              restore();
              detectedId = hit.place.id;
              explicitId = hit.place.id;
              show(hit.place.id,
                "Showing " + placeTitle(hit.place) +
                " \u2014 from your connection (device location " +
                "unavailable)." +
                (denied ? " " + LW_LOCATION_BLOCKED_HINT : ""));
            })
            .catch(function () { couldNotLocate(denied); });
        }
        if (!navigator.geolocation) {
          fromConnection(false);
          return;
        }
        navigator.geolocation.getCurrentPosition(function (pos) {
          restore();
          var hit = nearestPlace(
            pos.coords.latitude, pos.coords.longitude, miniRows);
          explicitId = hit.place.id;
          show(explicitId, "Showing " + placeTitle(hit.place) +
            " \u2014 from your device location.");
        }, function (err) {
          // Error code 1 is PERMISSION_DENIED; 2 is position
          // unavailable and 3 is timeout. Every failure falls
          // back to the fresh connection estimate; only a denial
          // earns the how-to-allow sentence.
          fromConnection(!!err && err.code === 1);
        }, { timeout: 10000 });
      });
    }

    var selectEl = document.getElementById("lw-place-select");
    if (selectEl) {
      selectEl.addEventListener("change", function () {
        explicitId = selectEl.value;
        show(explicitId, "You picked this place.");
      });
    }

    var lwSearchInput = document.getElementById("lw-search-input");
    if (lwSearchInput) {
      lwSearchInput.addEventListener("input", function () {
        if (!manifest) return;
        if (lwFoldName(lwSearchInput.value).length < 2) {
          renderSearchResults([]);
          return;
        }
        lwSearch(lwSearchInput.value).then(renderSearchResults);
      });
    }

    /* The forecast section's town/city search overrides the
     * estimate whenever what is typed matches a place in the
     * gazetteer (same index as the block's own search box). */
    var search = document.getElementById("site-search-input");
    if (search) {
      search.addEventListener("input", function () {
        if (!manifest) return;
        var q = search.value.trim();
        if (lwFoldName(q).length >= 2) {
          lwSearch(q).then(function (rows) {
            if (!rows.length) return;
            var match = rows[0];
            if (match.id !== searchId) {
              searchId = match.id;
              if (!explicitId) show(searchId, "You searched for this place.");
            }
          });
          return;
        }
        if (searchId) {
          searchId = null;
          if (!explicitId) {
            show(detectedId || defaultId(), detectedId
              ? "Approximate \u2014 from your connection."
              : "Showing our home place (default).");
          }
        }
      });
    }
  }

  document.addEventListener("DOMContentLoaded", initLocalWeather);
})();

/* ---------------- GB Grid Board ----------------
 *
 * Renders data/grid.json: Great Britain's electricity carbon
 * intensity from NESO's Carbon Intensity API (CC BY 4.0, attributed
 * on the section). The gauge's band is NESO's OWN index for the half
 * hour, shown verbatim — the page never re-derives the band from the
 * number. The scorecard grades NESO's 48-hour forecasts, captured
 * at issue by the build pipeline, against NESO's settled actuals.
 * An "unavailable" artefact renders its reason and no figures.
 */
(function () {
  "use strict";

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function fmtPeriod(fromIso, toIso) {
    function hm(iso) {
      var d = new Date(iso);
      if (isNaN(d.getTime())) return String(iso);
      return d.toLocaleTimeString("en-GB", {
        hour: "2-digit", minute: "2-digit", timeZone: "UTC"
      });
    }
    return hm(fromIso) + "\u2013" + hm(toIso) + " UTC";
  }

  function fmtStamp(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString("en-GB", {
      day: "numeric", month: "long", timeZone: "UTC"
    }) + ", " + d.toLocaleTimeString("en-GB", {
      hour: "2-digit", minute: "2-digit", timeZone: "UTC"
    }) + " UTC";
  }

  /* GB-PURE-BEGIN — pure string/geometry helpers: no DOM access,
   * no state. The pipeline's test suite extracts this block and
   * runs it under node (tests/test_grid_board.py in xie-grid-board).
   * Keep it DOM-free. */

  // NESO's five index bands, in order, with the gauge colours: a
  // green-to-red ramp, the strongest colour reserved for Very High.
  var GB_BANDS = ["very low", "low", "moderate", "high", "very high"];
  var GB_BAND_WORDS = ["Very low", "Low", "Moderate", "High", "Very high"];
  var GB_BAND_COLOURS = ["#35c759", "#a6c838", "#ffb224", "#ff7a29", "#ff4040"];

  // The scorer's threshold table (see xie-grid-board/src/neso.py
  // for provenance). Gauge geometry and scorer use only — the
  // displayed band is always NESO's own returned index.
  var GB_BAND_EDGES = [24, 89, 169, 229];

  function gbBandForValue(value) {
    var i = 0;
    while (i < GB_BAND_EDGES.length && value > GB_BAND_EDGES[i]) i += 1;
    return GB_BANDS[i];
  }

  function gbBandIndex(indexWord) {
    return GB_BANDS.indexOf(indexWord);
  }

  function gbPolar(cx, cy, r, angleDeg) {
    var a = angleDeg * Math.PI / 180;
    return [cx + r * Math.cos(a), cy - r * Math.sin(a)];
  }

  function gbArcPath(cx, cy, r, a0, a1) {
    var p0 = gbPolar(cx, cy, r, a0), p1 = gbPolar(cx, cy, r, a1);
    var large = a0 - a1 > 180 ? 1 : 0;
    return "M " + p0[0].toFixed(2) + " " + p0[1].toFixed(2) +
      " A " + r + " " + r + " 0 " + large + " 1 " +
      p1[0].toFixed(2) + " " + p1[1].toFixed(2);
  }

  // Needle angle for a band: the centre of its zone (degrees).
  function gbGaugeAngle(bandIdx) {
    return 180 - (bandIdx + 0.5) * 36;
  }

  // The intensity gauge: one smooth semicircular arc of five
  // contiguous coloured zones with their words along the arc, and a
  // needle into the zone of NESO's own index for the half hour.
  function gbGaugeSVG(indexWord) {
    var band = gbBandIndex(indexWord);
    if (band < 0) return "";
    var cx = 118, cy = 112, r = 80, i, a0, a1, lp, tp, bp;
    var zones = "", labels = "";
    for (i = 0; i < 5; i += 1) {
      a0 = 180 - i * 36; a1 = 180 - (i + 1) * 36;
      zones += '<path class="gb-zone" data-band="' + GB_BANDS[i] + '" d="' +
        gbArcPath(cx, cy, r, a0, a1) + '" fill="none" stroke="' +
        GB_BAND_COLOURS[i] + '" stroke-width="17" opacity="' +
        (i === band ? "1" : "0.35") + '"/>';
      lp = gbPolar(cx, cy, 99, gbGaugeAngle(i));
      labels += '<text class="gb-zone-word" x="' + lp[0].toFixed(1) +
        '" y="' + (lp[1] - 2).toFixed(1) +
        '" text-anchor="middle" font-size="9.5" fill="' +
        (i === band ? "#e9f2fd" : "#5f7392") + '">' +
        GB_BAND_WORDS[i] + "</text>";
    }
    tp = gbPolar(cx, cy, 58, gbGaugeAngle(band));
    bp = gbPolar(cx, cy, -13, gbGaugeAngle(band));
    return '<svg viewBox="0 0 236 128" role="img" aria-label="Carbon intensity gauge: ' +
      GB_BAND_WORDS[band] + '">' + zones + labels +
      '<line x1="' + bp[0].toFixed(1) + '" y1="' + bp[1].toFixed(1) +
      '" x2="' + tp[0].toFixed(1) + '" y2="' + tp[1].toFixed(1) +
      '" stroke="#e9f2fd" stroke-width="3.5" stroke-linecap="round"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="7" fill="#0d1628" stroke="#e9f2fd" stroke-width="2.5"/>' +
      "</svg>";
  }

  var GB_FUEL_COLOURS = {
    wind: "#3aa7ff", solar: "#ffb224", hydro: "#6fd2ff",
    nuclear: "#b48cff", biomass: "#7bc47f", gas: "#ff9040",
    coal: "#9aa3ad", imports: "#5f7392", other: "#44597c"
  };

  function gbFuelColour(fuel) {
    return GB_FUEL_COLOURS[fuel] || "#44597c";
  }

  // The generation mix as one stacked horizontal bar; the numbers
  // are printed beneath it in the legend rows the renderer adds.
  function gbMixBarSVG(fuels) {
    var x = 0, segs = "";
    fuels.forEach(function (f) {
      var w = Math.max(0, Math.min(100 - x, f.perc));
      if (w > 0.05) {
        segs += '<rect x="' + x.toFixed(2) + '" y="0" width="' +
          w.toFixed(2) + '" height="14" fill="' + gbFuelColour(f.fuel) + '"/>';
      }
      x += f.perc;
    });
    return '<svg viewBox="0 0 100 14" preserveAspectRatio="none" ' +
      'class="gb-mixbar" role="img" aria-label="Generation mix bar">' +
      segs + "</svg>";
  }

  /* GB-PURE-END */

  function buildScorecard(sc) {
    var box = el("div", "gb-scorecard");
    box.appendChild(el("h3", "cellbox", "The scorecard \u2014 NESO\u2019s forecasts, graded"));
    if (sc.status === "scored" && sc.summary) {
      var s = sc.summary;
      var rows = [
        ["Half hours graded", String(s.n_half_hours)],
        ["Typical error (mean absolute)", s.mean_abs_error_gco2 + " gCO\u2082/kWh"],
        ["Bias (forecast \u2212 actual)", s.mean_error_gco2 + " gCO\u2082/kWh"],
        ["Root mean square error", s.rmse_gco2 + " gCO\u2082/kWh"],
        ["Same band as the actual", s.band_agreement_pct + "%"]
      ];
      var table = el("div", "gb-metrics");
      rows.forEach(function (row) {
        var r = el("p", "gb-metric cellbox");
        r.appendChild(el("span", "gb-metric-label", row[0] + ": "));
        r.appendChild(el("strong", null, row[1]));
        table.appendChild(r);
      });
      box.appendChild(table);
      box.appendChild(el("p", "gb-score-note cellbox",
        "Graded window: " + fmtPeriod(s.first_from, s.last_to) + ". " + sc.note));
    } else {
      box.appendChild(el("p", "gb-score-note cellbox", sc.note));
      if (sc.latest_capture_utc) {
        box.appendChild(el("p", "gb-score-note cellbox",
          "First capture: " + fmtStamp(sc.latest_capture_utc) +
          " \u00b7 forecasts frozen for " +
          fmtPeriod(sc.captured_window.first_from, sc.captured_window.last_to) +
          (sc.chain_verified ? " \u00b7 capture chain verified" : "") + "."));
      }
    }
    return box;
  }

  function renderGrid(data) {
    var status = document.getElementById("grid-status");
    var body = document.getElementById("grid-body");
    if (!body) return;
    body.innerHTML = "";

    if (data.status !== "ok") {
      body.appendChild(el("p", "gb-unavailable cellbox", "Not available right now"));
      if (data.reason) {
        body.appendChild(el("p", "gb-reason cellbox", data.reason));
      }
      if (status) {
        status.textContent = "The grid board could not be built from " +
          "the latest NESO data. Nothing stale is shown in its place.";
        status.classList.add("error");
      }
    } else {
      var c = data.current;
      var top = el("div", "gb-top");
      var gauge = el("div", "gb-gauge");
      gauge.innerHTML = gbGaugeSVG(c.index);
      top.appendChild(gauge);
      var gtext = el("div", "gb-gauge-text");
      var bandWord = GB_BAND_WORDS[gbBandIndex(c.index)] || c.index;
      gtext.appendChild(el("p", "gb-band-label cellbox", bandWord));
      gtext.appendChild(el("p", "gb-value cellbox", c.value_label));
      gtext.appendChild(el("p", "gb-kind cellbox",
        (c.value_kind === "actual"
          ? "NESO\u2019s settled actual for "
          : "NESO\u2019s forecast for ") +
        fmtPeriod(c.from, c.to) +
        (c.value_kind === "actual" ? "."
          : "; the actual settles later.")));
      if (data.latest_actual) {
        gtext.appendChild(el("p", "gb-kind cellbox",
          "Most recent settled actual: " + data.latest_actual.actual +
          " gCO\u2082/kWh (" +
          fmtPeriod(data.latest_actual.from, data.latest_actual.to) + ")."));
      }
      top.appendChild(gtext);
      body.appendChild(top);

      var mixBox = el("div", "gb-mix");
      mixBox.appendChild(el("h3", "cellbox",
        "Generation mix \u2014 " + fmtPeriod(data.mix.from, data.mix.to)));
      var bar = el("div", "gb-mixbar-wrap");
      bar.innerHTML = gbMixBarSVG(data.mix.fuels);
      mixBox.appendChild(bar);
      var legend = el("div", "gb-legend");
      data.mix.fuels.forEach(function (f) {
        var row = el("p", "gb-legend-row cellbox");
        var sw = el("span", "gb-swatch");
        sw.style.background = gbFuelColour(f.fuel);
        row.appendChild(sw);
        row.appendChild(el("span", "gb-fuel-name",
          f.fuel.charAt(0).toUpperCase() + f.fuel.slice(1)));
        row.appendChild(el("strong", "gb-fuel-perc", f.perc + "%"));
        legend.appendChild(row);
      });
      mixBox.appendChild(legend);
      body.appendChild(mixBox);

      body.appendChild(buildScorecard(data.scorecard));

      if (status) {
        status.textContent = "Updated " + fmtStamp(data.generated_utc) + ".";
        status.classList.remove("error");
      }
    }

    if (data.attribution) {
      body.appendChild(el("p", "gb-attribution cellbox", data.attribution));
    }
  }

  function loadGrid() {
    var status = document.getElementById("grid-status");
    if (!document.getElementById("grid-body")) return;
    fetch("data/grid.json", { cache: "no-cache" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (data) {
        renderGrid(data);
        if (window.XieCastLive) {
          window.XieCastLive.registerArtefact({
            id: "grid", lane: "slow",
            url: "data/grid.json", render: renderGrid, data: data
          });
        }
      })
      .catch(function () {
        if (status) {
          status.textContent = "Grid data could not be loaded.";
          status.classList.add("error");
        }
      });
  }

  document.addEventListener("DOMContentLoaded", loadGrid);
})();

/* ---------------- London Now ----------------
 *
 * Renders data/london.json: the capital's own instruments, relayed
 * as published — TfL JamCams, road status and disruptions, line
 * statuses, measured air from Defra's UK-AIR/AURN network, one
 * featured station's crowding, and cycle-hire counts. Nothing here
 * is a XieCast forecast (the design prints that separation on the
 * board itself, from the artefact's standing lines). The one
 * derived figure — the network gauge's share of lines at Good
 * Service — is our count of TfL's statuses, with its method
 * printed under the gauge. Every panel is independently
 * fail-closed: an unavailable panel renders its reason and no
 * figures.
 */
(function () {
  "use strict";

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function fmtStamp(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString("en-GB", {
      day: "numeric", month: "long", timeZone: "UTC"
    }) + ", " + d.toLocaleTimeString("en-GB", {
      hour: "2-digit", minute: "2-digit", timeZone: "UTC"
    }) + " UTC";
  }

  function fmtTime(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleTimeString("en-GB", {
      hour: "2-digit", minute: "2-digit", timeZone: "UTC"
    }) + " UTC";
  }

  /* LN-PURE-BEGIN — pure helpers: no DOM access, no state. The
   * pipeline's test suite extracts this block and runs it under
   * node (tests/test_london_board.py in xie-london-board). Keep it
   * DOM-free. */

  // Zone colours for the network gauge: fewest lines at Good
  // Service on the left (red) to nearly all on the right (green).
  var LN_ZONE_COLOURS = ["#ff4040", "#ff7a29", "#ffb224", "#a6c838", "#35c759"];

  // Defra's DAQI bands, in order, with their colours.
  var LN_AIR_BANDS = ["Low", "Moderate", "High", "Very High"];
  var LN_AIR_COLOURS = {
    "Low": "#35c759", "Moderate": "#ffb224",
    "High": "#ff7a29", "Very High": "#ff4040"
  };

  function lnZoneIndex(pct, edges) {
    var i = 0;
    while (i < edges.length && pct > edges[i]) i += 1;
    return i;
  }

  function lnPolar(cx, cy, r, angleDeg) {
    var a = angleDeg * Math.PI / 180;
    return [cx + r * Math.cos(a), cy - r * Math.sin(a)];
  }

  function lnArcPath(cx, cy, r, a0, a1) {
    var p0 = lnPolar(cx, cy, r, a0), p1 = lnPolar(cx, cy, r, a1);
    var large = a0 - a1 > 180 ? 1 : 0;
    return "M " + p0[0].toFixed(2) + " " + p0[1].toFixed(2) +
      " A " + r + " " + r + " 0 " + large + " 1 " +
      p1[0].toFixed(2) + " " + p1[1].toFixed(2);
  }

  // The network gauge: five zones from the artefact's brackets and
  // a continuous needle at the counted share — the share itself is
  // TfL-status arithmetic, printed beneath with its method.
  function lnGaugeSVG(pct, edges, words) {
    var cx = 118, cy = 112, r = 80, i, a0, a1, lp;
    var zone = lnZoneIndex(pct, edges);
    var zones = "", labels = "";
    for (i = 0; i < words.length; i += 1) {
      var lo = i === 0 ? 0 : edges[i - 1];
      var hi = i === words.length - 1 ? 100 : edges[i];
      a0 = 180 - lo * 1.8; a1 = 180 - hi * 1.8;
      zones += '<path class="ln-zone" data-zone="' + i + '" d="' +
        lnArcPath(cx, cy, r, a0, a1) + '" fill="none" stroke="' +
        LN_ZONE_COLOURS[i] + '" stroke-width="17" opacity="' +
        (i === zone ? "1" : "0.35") + '"/>';
      lp = lnPolar(cx, cy, 99, 180 - (lo + hi) / 2 * 1.8);
      labels += '<text class="ln-zone-word" x="' + lp[0].toFixed(1) +
        '" y="' + (lp[1] - 2).toFixed(1) +
        '" text-anchor="middle" font-size="9.5" fill="' +
        (i === zone ? "#e9f2fd" : "#5f7392") + '">' + words[i] + "</text>";
    }
    var angle = 180 - Math.max(0, Math.min(100, pct)) * 1.8;
    var tp = lnPolar(cx, cy, 58, angle), bp = lnPolar(cx, cy, -13, angle);
    return '<svg viewBox="0 0 236 128" role="img" aria-label="' +
      'Lines at Good Service gauge: ' + pct + '%">' + zones + labels +
      '<line x1="' + bp[0].toFixed(1) + '" y1="' + bp[1].toFixed(1) +
      '" x2="' + tp[0].toFixed(1) + '" y2="' + tp[1].toFixed(1) +
      '" stroke="#e9f2fd" stroke-width="3.5" stroke-linecap="round"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="7" fill="#0d1628" stroke="#e9f2fd" stroke-width="2.5"/>' +
      "</svg>";
  }

  // A four-segment scale for Defra's DAQI bands; the station's own
  // band is lit, the rest dimmed. The bands are the publisher's
  // scale, shown in the publisher's words.
  function lnAirScaleSVG(band) {
    var idx = LN_AIR_BANDS.indexOf(band);
    if (idx < 0) return "";
    var segs = "";
    for (var i = 0; i < 4; i += 1) {
      segs += '<rect x="' + (i * 25) + '" y="0" width="23" height="12" rx="2" fill="' +
        LN_AIR_COLOURS[LN_AIR_BANDS[i]] + '" opacity="' +
        (i === idx ? "1" : "0.3") + '"/>';
      segs += '<text x="' + (i * 25 + 11.5) + '" y="26" text-anchor="middle" ' +
        'font-size="7.5" fill="' + (i === idx ? "#e9f2fd" : "#5f7392") + '">' +
        LN_AIR_BANDS[i] + "</text>";
    }
    return '<svg viewBox="0 0 100 30" class="ln-airscale" role="img" ' +
      'aria-label="Air quality band scale: ' + band + '">' + segs + "</svg>";
  }

  function lnAgeWords(minutes) {
    if (minutes === null || minutes === undefined) return null;
    if (minutes < 1) return "under a minute old";
    if (minutes === 1) return "1 minute old";
    if (minutes < 60) return minutes + " minutes old";
    var h = Math.floor(minutes / 60), m = minutes % 60;
    return h + (h === 1 ? " hour" : " hours") +
      (m ? " " + m + " minutes" : "") + " old";
  }

  /* LN-PURE-END */

  function panelShell(title, panel) {
    var box = el("div", "ln-panel");
    box.appendChild(el("h3", "cellbox", title));
    if (panel.status !== "ok") {
      box.appendChild(el("p", "ln-unavailable cellbox", "Not available right now"));
      if (panel.reason) {
        box.appendChild(el("p", "ln-reason cellbox", panel.reason));
      }
      return box;
    }
    if (panel.updated_utc) {
      box.appendChild(el("p", "ln-source-line cellbox",
        "Fetched " + fmtStamp(panel.updated_utc) +
        " \u00b7 source: " + panel.source));
    }
    return box;
  }

  function attributionLine(panel) {
    if (panel && panel.attribution) {
      return el("p", "ln-attribution cellbox", panel.attribution);
    }
    return null;
  }

  function renderCameras(panel, body) {
    var box = panelShell("Cameras \u2014 the nearest traffic cameras", panel);
    if (panel.status === "ok") {
      var grid = el("div", "ln-cams");
      panel.cameras.forEach(function (cam) {
        var card = el("figure", "ln-cam");
        var img = document.createElement("img");
        img.src = cam.image_url;
        img.alt = cam.name + " \u2014 TfL traffic camera still";
        img.loading = "lazy";
        card.appendChild(img);
        var cap = el("figcaption", "ln-cam-cap");
        cap.appendChild(el("span", "cellbox", cam.name));
        var when = cam.image_last_modified_utc
          ? "Image from " + fmtTime(cam.image_last_modified_utc)
          : "Image time not reported";
        var age = lnAgeWords(cam.image_age_minutes_at_build);
        cap.appendChild(el("span", "cellbox",
          cam.distance_km + " km from Westminster \u00b7 " + when +
          (age ? " (" + age + " when this board was built)" : "")));
        card.appendChild(cap);
        observationLines(card, cam);
        grid.appendChild(card);
      });
      box.appendChild(grid);
      var obs = panel.observation || {};
      box.appendChild(el("p", "ln-note cellbox",
        "What the cameras see: " +
        (obs.status === "ok" && obs.text ? obs.text : (obs.reason ||
          "Machine observations are not published yet."))));
      var attr = attributionLine(panel);
      if (attr) box.appendChild(attr);
    }
    body.appendChild(box);
  }

  function renderRoads(panel, body) {
    var box = panelShell("Roads \u2014 TfL's corridors", panel);
    if (panel.status === "ok") {
      box.appendChild(el("p", "ln-count cellbox",
        panel.corridors_good + " of " + panel.corridors_total +
        " corridors at \u201cGood \u2014 No Exceptional Delays\u201d; " +
        panel.disruptions_total + " active disruptions published, " +
        panel.serious_disruptions.length + " at the serious end."));
      panel.corridors_not_good.forEach(function (c) {
        var row = el("p", "ln-row cellbox");
        row.appendChild(el("strong", null, c.name + ": "));
        row.appendChild(el("span", null, c.status_description || c.status));
        box.appendChild(row);
      });
      panel.serious_disruptions.forEach(function (d) {
        var card = el("div", "ln-disruption");
        var head = el("p", "ln-row cellbox");
        head.appendChild(el("strong", null,
          (d.severity || "") + " \u00b7 " + (d.category || "") + " \u00b7 "));
        head.appendChild(el("span", null, d.location || ""));
        card.appendChild(head);
        if (d.comments) {
          card.appendChild(el("p", "ln-note cellbox", d.comments));
        }
        if (d.current_update) {
          card.appendChild(el("p", "ln-note cellbox",
            "TfL's latest update: " + d.current_update));
        }
        box.appendChild(card);
      });
      box.appendChild(el("p", "ln-note cellbox", panel.count_note));
      var attr = attributionLine(panel);
      if (attr) box.appendChild(attr);
    }
    body.appendChild(box);
  }

  function renderNetwork(panel, brackets, body) {
    var box = panelShell("The network \u2014 TfL's line statuses", panel);
    if (panel.status === "ok") {
      var g = panel.gauge;
      var words = (brackets && brackets.zone_words) ||
        ["Very few", "Few", "About half", "Most", "Nearly all"];
      var edges = (brackets && brackets.edges) || [20, 40, 60, 80];
      var top = el("div", "ln-top");
      var gauge = el("div", "ln-gauge");
      gauge.innerHTML = lnGaugeSVG(g.share_good_pct, edges, words);
      top.appendChild(gauge);
      var gtext = el("div", "ln-gauge-text");
      gtext.appendChild(el("p", "ln-big cellbox",
        words[lnZoneIndex(g.share_good_pct, edges)]));
      gtext.appendChild(el("p", "ln-value cellbox",
        g.share_good_pct + "% of lines at Good Service \u2014 " +
        g.lines_good + " of " + g.lines_total + " lines"));
      gtext.appendChild(el("p", "ln-note cellbox", g.method));
      top.appendChild(gtext);
      box.appendChild(top);
      panel.lines.forEach(function (line) {
        var row = el("p", "ln-row cellbox");
        row.appendChild(el("strong", null, line.name + ": "));
        row.appendChild(el("span", null, line.statuses.join("; ")));
        box.appendChild(row);
        (line.reasons || []).forEach(function (reason) {
          box.appendChild(el("p", "ln-note cellbox",
            line.name + " \u2014 " + reason));
        });
      });
      var lifts = panel.lifts || {};
      if (lifts.status === "ok") {
        box.appendChild(el("p", "ln-count cellbox",
          lifts.count + " lift disruptions across " +
          lifts.stations_affected + " stations (TfL's lift feed)."));
        (lifts.messages || []).forEach(function (msg) {
          box.appendChild(el("p", "ln-note cellbox", msg));
        });
      } else {
        box.appendChild(el("p", "ln-note cellbox",
          "Lift disruptions: " + (lifts.reason || "not available.")));
      }
      var attr = attributionLine(panel);
      if (attr) box.appendChild(attr);
    }
    body.appendChild(box);
  }

  function renderAir(panel, body) {
    var box = panelShell("The air \u2014 measured, not forecast", panel);
    if (panel.status === "ok") {
      panel.stations.forEach(function (st) {
        var card = el("div", "ln-station");
        if (st.status !== "ok") {
          card.appendChild(el("p", "ln-row cellbox",
            (st.site_name || st.site_code) + ": not available"));
          if (st.reason) {
            card.appendChild(el("p", "ln-reason cellbox", st.reason));
          }
          box.appendChild(card);
          return;
        }
        var head = el("p", "ln-row cellbox");
        head.appendChild(el("strong", null, st.site_name + " "));
        head.appendChild(el("span", null,
          "(" + st.role + ") \u00b7 latest hour ending " +
          fmtTime(st.latest_hour_utc) +
          (st.provisional ? " \u00b7 provisional measurements" : "")));
        card.appendChild(head);
        var top = el("div", "ln-top");
        var scale = el("div", "ln-airscale-wrap");
        scale.innerHTML = lnAirScaleSVG(st.band);
        top.appendChild(scale);
        var gtext = el("div", "ln-gauge-text");
        gtext.appendChild(el("p", "ln-big cellbox", st.band));
        gtext.appendChild(el("p", "ln-value cellbox",
          "Daily Air Quality Index " + st.index + " of 10"));
        top.appendChild(gtext);
        card.appendChild(top);
        st.pollutants.forEach(function (p) {
          var row = el("p", "ln-row cellbox");
          row.appendChild(el("strong", null, p.name + ": "));
          row.appendChild(el("span", null,
            p.value + " " + p.unit + " \u00b7 " + p.basis.toLowerCase() +
            " \u00b7 index " + p.index + " (" + p.band + ")"));
          card.appendChild(row);
        });
        box.appendChild(card);
      });
      box.appendChild(el("p", "ln-note cellbox", panel.method));
      box.appendChild(el("p", "ln-note cellbox", panel.so2_note));
      var attr = attributionLine(panel);
      if (attr) box.appendChild(attr);
    }
    body.appendChild(box);
  }

  function renderStation(panel, body) {
    var box = panelShell("Featured station", panel);
    if (panel.status === "ok") {
      var head = el("p", "ln-row cellbox");
      head.appendChild(el("strong", null, panel.name + " "));
      head.appendChild(el("span", null,
        "\u00b7 Zone " + (panel.zone || "\u2014") + " \u00b7 lines: " +
        panel.lines.join(", ")));
      box.appendChild(head);
      var fac = panel.facilities || {};
      box.appendChild(el("p", "ln-note cellbox",
        "From TfL's station record: " +
        (fac.lifts !== null && fac.lifts !== undefined
          ? fac.lifts + " lifts" : "lift count not stated") + ", " +
        (fac.escalators !== null && fac.escalators !== undefined
          ? fac.escalators + " escalators" : "escalator count not stated") +
        "."));
      if (panel.step_free) {
        box.appendChild(el("p", "ln-note cellbox", panel.step_free.note));
      }
      var live = panel.crowding_live || {};
      if (live.status === "ok") {
        box.appendChild(el("p", "ln-value cellbox",
          "Live crowding: " + live.pct_of_usual +
          "% of the usual level for this time \u00b7 measured " +
          fmtTime(live.time_utc)));
      } else {
        box.appendChild(el("p", "ln-note cellbox",
          "Live crowding: " + (live.reason || "not available.")));
      }
      var typ = panel.crowding_typical || {};
      if (typ.status === "ok") {
        var t = "Typical crowding today (" + typ.day + "): ";
        if (typ.current_band) {
          t += "about " + typ.current_band.pct_of_baseline +
            "% of baseline in the " + typ.current_band.time_band +
            " band";
        }
        if (typ.am_peak || typ.pm_peak) {
          t += " \u00b7 usual peaks " +
            [typ.am_peak, typ.pm_peak].filter(Boolean).join(" and ");
        }
        box.appendChild(el("p", "ln-note cellbox", t + "."));
      } else {
        box.appendChild(el("p", "ln-note cellbox",
          "Typical crowding: " + (typ.reason || "not available.")));
      }
      box.appendChild(el("p", "ln-note cellbox",
        panel.crowding_distinction));
      var attr = attributionLine(panel);
      if (attr) box.appendChild(attr);
    }
    body.appendChild(box);
  }

  function renderBikes(panel, body) {
    var box = panelShell("Cycle hire \u2014 the docks", panel);
    if (panel.status === "ok") {
      box.appendChild(el("p", "ln-count cellbox",
        panel.bikes_available + " bikes available now across " +
        panel.stations + " docking stations" +
        (panel.spaces_free !== null && panel.spaces_free !== undefined
          ? "; " + panel.spaces_free + " docks free" : "") + "."));
      panel.nearest.forEach(function (b) {
        var row = el("p", "ln-row cellbox");
        row.appendChild(el("strong", null, b.name + ": "));
        row.appendChild(el("span", null,
          b.bikes + " bikes" +
          (b.spaces !== null && b.spaces !== undefined
            ? ", " + b.spaces + " docks free" : "") +
          " \u00b7 " + b.distance_km + " km from Westminster"));
        box.appendChild(row);
      });
      box.appendChild(el("p", "ln-note cellbox", panel.count_note));
      var attr = attributionLine(panel);
      if (attr) box.appendChild(attr);
    }
    body.appendChild(box);
  }

  function renderLondon(data) {
    var status = document.getElementById("london-status");
    var body = document.getElementById("london-body");
    if (!body) return;
    body.innerHTML = "";

    (data.standing_lines || []).forEach(function (line) {
      body.appendChild(el("p", "ln-standing cellbox", line));
    });

    var panels = data.panels || {};
    renderCameras(panels.cameras || {}, body);
    renderRoads(panels.roads || {}, body);
    renderNetwork(panels.network || {},
      (data.gauge_brackets || {}).network_share_good_pct, body);
    renderAir(panels.air || {}, body);
    renderStation(panels.station || {}, body);
    renderBikes(panels.bikes || {}, body);

    if (status) {
      if (data.status === "ok") {
        status.textContent = "Updated " + fmtStamp(data.generated_utc) + ".";
        status.classList.remove("error");
      } else if (data.status === "partial") {
        status.textContent = "Updated " + fmtStamp(data.generated_utc) +
          " \u2014 some panels could not be built; each one says why, " +
          "and nothing stale is shown in their place.";
        status.classList.remove("error");
      } else {
        status.textContent = "The London board could not be built " +
          "from the latest data. Nothing stale is shown in its place.";
        status.classList.add("error");
      }
    }
  }

  function loadLondon() {
    var status = document.getElementById("london-status");
    if (!document.getElementById("london-body")) return;
    fetch("data/london.json", { cache: "no-cache" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (data) {
        renderLondon(data);
        if (window.XieCastLive) {
          window.XieCastLive.registerArtefact({
            id: "london", lane: "slow",
            url: "data/london.json", render: renderLondon,
            data: data
          });
        }
      })
      .catch(function () {
        if (status) {
          status.textContent = "London data could not be loaded.";
          status.classList.add("error");
        }
      });
  }

  document.addEventListener("DOMContentLoaded", loadLondon);
})();

/* ---------------- Rivers & Groundwater ----------------
 *
 * Renders data/rivers.json: England's river flows and groundwater
 * levels from the Environment Agency Hydrology API (OGL v3.0,
 * attribution printed verbatim on the section). Each station's
 * latest reading is shown with the band the pipeline derived from
 * that station's OWN history at the same time of year — the page
 * never re-derives a band. The visual is the band itself: a
 * five-band scale (notably low → notably high) with the current
 * band lit, the value and the percentile in plain words beneath.
 * Groundwater readings are dips published in arrears, so the dip
 * date is printed as part of the reading, never hidden. An
 * "unavailable" artefact — or an unavailable station — renders
 * its reason and no figures.
 */
(function () {
  "use strict";

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  var RV_MONTHS = ["January", "February", "March", "April", "May",
    "June", "July", "August", "September", "October", "November",
    "December"];

  // "2026-12-10" → "10 December 2026" (parsed by hand so no
  // timezone can shift the day).
  function fmtDate(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso));
    if (!m) return String(iso);
    return Number(m[3]) + " " + RV_MONTHS[Number(m[2]) - 1] + " " + m[1];
  }

  function fmtStamp(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString("en-GB", {
      day: "numeric", month: "long", timeZone: "UTC"
    }) + ", " + d.toLocaleTimeString("en-GB", {
      hour: "2-digit", minute: "2-digit", timeZone: "UTC"
    }) + " UTC";
  }

  // The five percentile bands, in order, dry → wet: warm colours
  // for the dry end, the site's blues for the wet end, the deepest
  // blue reserved for Notably high.
  var RV_BANDS = ["notably low", "low", "normal", "high", "notably high"];
  var RV_BAND_WORDS = ["Notably low", "Low", "Normal", "High", "Notably high"];
  var RV_BAND_COLOURS = ["#ff7a29", "#ffb224", "#3aa7ff", "#6fd2ff", "#2f7fc4"];

  function rvPolar(cx, cy, r, angleDeg) {
    var a = angleDeg * Math.PI / 180;
    return [cx + r * Math.cos(a), cy - r * Math.sin(a)];
  }

  function rvArcPath(cx, cy, r, a0, a1) {
    var p0 = rvPolar(cx, cy, r, a0), p1 = rvPolar(cx, cy, r, a1);
    var large = a0 - a1 > 180 ? 1 : 0;
    return "M " + p0[0].toFixed(2) + " " + p0[1].toFixed(2) +
      " A " + r + " " + r + " 0 " + large + " 1 " +
      p1[0].toFixed(2) + " " + p1[1].toFixed(2);
  }

  // The band scale in miniature — the same shape as the weather
  // strip's day-card scale: all five bands shown in order, the
  // station's own band lit at full strength, the rest dimmed,
  // with a small needle into the lit band.
  function rvBandScaleSVG(bandWord) {
    var band = RV_BANDS.indexOf(bandWord);
    if (band < 0) return "";
    var cx = 40, cy = 38, r = 27, i, a0, a1, zones = "";
    for (i = 0; i < 5; i += 1) {
      a0 = 180 - i * 36; a1 = 180 - (i + 1) * 36;
      zones += '<path class="rv-bandzone" data-band="' + RV_BANDS[i] +
        '" d="' + rvArcPath(cx, cy, r, a0, a1) + '" fill="none" stroke="' +
        RV_BAND_COLOURS[i] + '" stroke-width="10" opacity="' +
        (i === band ? "1" : "0.3") + '"/>';
    }
    var angle = 180 - (band + 0.5) * 36;
    var tp = rvPolar(cx, cy, 17, angle);
    var bp = rvPolar(cx, cy, -5, angle);
    return '<svg viewBox="0 0 80 46" role="img" aria-label="Level scale: ' +
      RV_BAND_WORDS[band] + '">' + zones +
      '<line x1="' + bp[0].toFixed(1) + '" y1="' + bp[1].toFixed(1) +
      '" x2="' + tp[0].toFixed(1) + '" y2="' + tp[1].toFixed(1) +
      '" stroke="#e9f2fd" stroke-width="2.5" stroke-linecap="round"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="3.5" fill="#0d1628" stroke="#e9f2fd" stroke-width="1.8"/>' +
      "</svg>";
  }

  // The percentile in plain words: the latest reading against the
  // station's own past readings at this time of year.
  function rvPercentileWords(p) {
    var r = Math.round(p);
    if (r < 50) {
      return "Lower than about " + (100 - r) +
        "% of past years at this time of year.";
    }
    if (r > 50) {
      return "Higher than about " + r +
        "% of past years at this time of year.";
    }
    return "About in the middle of past years at this time of year.";
  }

  function stationCard(st, isGw) {
    var card = el("article", "rv-card");
    card.appendChild(el("p", "rv-name cellbox", st.station_label || st.name));
    card.appendChild(el("p", "rv-river cellbox",
      isGw ? st.aquifer : st.river));

    if (st.status !== "ok") {
      card.appendChild(el("p", "rv-unavailable cellbox",
        "Not available right now"));
      if (st.reason) {
        card.appendChild(el("p", "rv-reason cellbox", st.reason));
      }
      return card;
    }

    if (st.band) {
      var bandLine = el("p", "rv-bandline cellbox");
      var scale = el("span", "rv-miniscale");
      scale.innerHTML = rvBandScaleSVG(st.band);
      bandLine.appendChild(scale);
      bandLine.appendChild(el("span", "rv-bandword",
        RV_BAND_WORDS[RV_BANDS.indexOf(st.band)]));
      card.appendChild(bandLine);
    }

    var unitLabel = st.unit === "m3/s" ? "m\u00b3/s" : st.unit;
    card.appendChild(el("p", "rv-value cellbox",
      st.latest.value + " " + unitLabel));
    if (isGw) {
      // The dip date is part of the reading: its own prominent
      // cell, directly under the value, never hidden.
      card.appendChild(el("p", "rv-date cellbox",
        "Measured " + fmtDate(st.latest.date) +
        " \u2014 dipped readings are published in arrears; " +
        "this is the latest dip, shown with its own date."));
    } else {
      card.appendChild(el("p", "rv-date cellbox",
        "Daily mean flow, " + fmtDate(st.latest.date) + "."));
    }

    if (st.band) {
      card.appendChild(el("p", "rv-words cellbox",
        rvPercentileWords(st.percentile)));
    } else if (st.band_note) {
      card.appendChild(el("p", "rv-words cellbox", st.band_note));
    }

    if (isGw && st.record && st.record.first) {
      card.appendChild(el("p", "rv-record cellbox",
        "Measured since " + st.record.first.slice(0, 4) + "."));
    }

    if (st.method) {
      card.appendChild(el("p", "rv-method cellbox", st.method));
    }
    return card;
  }

  function renderRivers(data) {
    var status = document.getElementById("rivers-status");
    var body = document.getElementById("rivers-body");
    if (!body) return;
    body.innerHTML = "";

    if (data.status !== "ok") {
      body.appendChild(el("p", "rv-unavailable cellbox",
        "Not available right now"));
      if (data.reason) {
        body.appendChild(el("p", "rv-reason cellbox", data.reason));
      }
      if (status) {
        status.textContent = "The rivers board could not be built " +
          "from the latest Environment Agency data. Nothing stale " +
          "is shown in its place.";
        status.classList.add("error");
      }
    } else {
      body.appendChild(el("h3", "cellbox", "Rivers"));
      var riverCards = el("div", "rv-cards");
      (data.rivers || []).forEach(function (st) {
        riverCards.appendChild(stationCard(st, false));
      });
      body.appendChild(riverCards);

      body.appendChild(el("h3", "cellbox", "Groundwater"));
      var gwCards = el("div", "rv-cards");
      (data.groundwater || []).forEach(function (st) {
        gwCards.appendChild(stationCard(st, true));
      });
      body.appendChild(gwCards);

      if (data.method) {
        body.appendChild(el("p", "rv-method-note cellbox", data.method));
      }
      if (status) {
        status.textContent = "Updated " + fmtStamp(data.generated_utc) + ".";
        status.classList.remove("error");
      }
    }

    if (data.attribution) {
      body.appendChild(el("p", "rv-attribution cellbox", data.attribution));
    }
  }

  function loadRivers() {
    var status = document.getElementById("rivers-status");
    if (!document.getElementById("rivers-body")) return;
    fetch("data/rivers.json", { cache: "no-cache" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (data) {
        renderRivers(data);
        if (window.XieCastLive) {
          window.XieCastLive.registerArtefact({
            id: "rivers", lane: "slow",
            url: "data/rivers.json", render: renderRivers,
            data: data
          });
        }
      })
      .catch(function () {
        if (status) {
          status.textContent = "Rivers data could not be loaded.";
          status.classList.add("error");
        }
      });
  }

  document.addEventListener("DOMContentLoaded", loadRivers);
})();

/*
 * The Sun & the Night Sky — renders data/space-weather.json (the
 * Sun: SDO images, SWPC regions and flares) and data/aurora.json
 * (the pulse, the Kp gauge, tonight's timed blocks, and a
 * per-place aurora panel joined to the place on show in the
 * weather block). House rules, as everywhere on this page:
 * gauges first, numbers underneath, every piece of writing in
 * its own .cellbox; the page never re-derives a published figure
 * — Kp bands come from the artefact's own band for each block,
 * flare chances are SWPC's per-region percentages carried
 * verbatim and never combined, and the per-place latitude figure
 * is the artefact's rule of thumb, labelled as one. Every panel
 * fails closed on its own: an unavailable panel renders its
 * reason and no figures.
 */
(function () {
  "use strict";

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  var SS_MONTHS = ["January", "February", "March", "April", "May",
    "June", "July", "August", "September", "October", "November",
    "December"];

  function fmtStamp(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString("en-GB", {
      day: "numeric", month: "long", timeZone: "UTC"
    }) + ", " + d.toLocaleTimeString("en-GB", {
      hour: "2-digit", minute: "2-digit", timeZone: "UTC"
    }) + " UTC";
  }

  function fmtTime(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleTimeString("en-GB", {
      hour: "2-digit", minute: "2-digit", timeZone: "UTC"
    }) + " UTC";
  }

  // Minutes after local midnight → "15:53" (the weather block's
  // own clock format, for the place's astronomy).
  function fmtClockMin(minutes) {
    if (typeof minutes !== "number") return "\u2014";
    var h = Math.floor(minutes / 60), m = Math.round(minutes % 60);
    if (m === 60) { h += 1; m = 0; }
    return (h < 10 ? "0" : "") + h + ":" + (m < 10 ? "0" : "") + m;
  }

  function fmtKp(kp) {
    return typeof kp === "number" ? String(Math.round(kp * 100) / 100) : "\u2014";
  }

  /* AU-PURE-BEGIN — pure helpers: no DOM access, no state.
   * The Kp gauge geometry follows the weather gauge's shape;
   * the geomagnetic latitude is the standard centred-dipole
   * approximation from the IGRF dipole terms. */

  // The gauge's five zones: the three sub-storm bands, then
  // storms grouped G1–G2 and G3–G5. The artefact's own band and
  // G-scale words are always printed beneath the gauge; the
  // zones only place the needle.
  var AU_ZONE_WORDS = ["Quiet", "Unsettled", "Active", "Storm", "Major storm"];
  var AU_ZONE_COLOURS = ["#2f7fc4", "#3aa7ff", "#6fd2ff", "#ffb224", "#ff4040"];

  function auZoneIndex(band, gScale) {
    if (gScale && gScale !== "G0") {
      var n = Number(String(gScale).slice(1));
      return n >= 3 ? 4 : 3;
    }
    if (band === "Active") return 2;
    if (band === "Unsettled") return 1;
    return 0;
  }

  function auPolar(cx, cy, r, angleDeg) {
    var a = angleDeg * Math.PI / 180;
    return [cx + r * Math.cos(a), cy - r * Math.sin(a)];
  }

  function auArcPath(cx, cy, r, a0, a1) {
    var p0 = auPolar(cx, cy, r, a0), p1 = auPolar(cx, cy, r, a1);
    var large = a0 - a1 > 180 ? 1 : 0;
    return "M " + p0[0].toFixed(2) + " " + p0[1].toFixed(2) +
      " A " + r + " " + r + " 0 " + large + " 1 " +
      p1[0].toFixed(2) + " " + p1[1].toFixed(2);
  }

  function auGaugeSVG(band, gScale) {
    var zone = auZoneIndex(band, gScale);
    var cx = 118, cy = 112, r = 80, i, a0, a1, lp, tp, bp;
    var zones = "", labels = "";
    for (i = 0; i < 5; i += 1) {
      a0 = 180 - i * 36; a1 = 180 - (i + 1) * 36;
      zones += '<path class="au-zone" data-zone="' + i +
        '" data-word="' + AU_ZONE_WORDS[i] + '" d="' +
        auArcPath(cx, cy, r, a0, a1) + '" fill="none" stroke="' +
        AU_ZONE_COLOURS[i] + '" stroke-width="17" opacity="' +
        (i === zone ? "1" : "0.35") + '"/>';
      lp = auPolar(cx, cy, 99, 180 - (i + 0.5) * 36);
      labels += '<text class="au-zone-word" x="' + lp[0].toFixed(1) +
        '" y="' + (lp[1] - 2).toFixed(1) +
        '" text-anchor="middle" font-size="9.5" fill="' +
        (i === zone ? "#e9f2fd" : "#5f7392") + '">' +
        AU_ZONE_WORDS[i] + "</text>";
    }
    var angle = 180 - (zone + 0.5) * 36;
    tp = auPolar(cx, cy, 58, angle);
    bp = auPolar(cx, cy, -13, angle);
    return '<svg viewBox="0 0 236 128" role="img" aria-label="Geomagnetic activity gauge: ' +
      band + '">' + zones + labels +
      '<line x1="' + bp[0].toFixed(1) + '" y1="' + bp[1].toFixed(1) +
      '" x2="' + tp[0].toFixed(1) + '" y2="' + tp[1].toFixed(1) +
      '" stroke="#e9f2fd" stroke-width="3.5" stroke-linecap="round"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="7" fill="#0d1628" stroke="#e9f2fd" stroke-width="2.5"/>' +
      "</svg>";
  }

  // Geomagnetic latitude by the centred-dipole approximation:
  // the dipole axis from the IGRF-13 dipole terms for 2020.0
  // (g10, g11, h11 in nT). The north geomagnetic pole sits where
  // that axis meets the surface; a place's geomagnetic latitude
  // is its angular distance from the geomagnetic equator. It is
  // an approximation — the real field is lumpier — and the page
  // says so; it reproduces the published rule of thumb that
  // London sits at about 54° geomagnetic.
  var AU_DIPOLE = { g10: -29404.8, g11: -1450.9, h11: 4652.5 };

  function auGeomagneticLatitude(latDeg, lonDeg) {
    var norm = Math.sqrt(AU_DIPOLE.g10 * AU_DIPOLE.g10 +
      AU_DIPOLE.g11 * AU_DIPOLE.g11 + AU_DIPOLE.h11 * AU_DIPOLE.h11);
    var px = -AU_DIPOLE.g11 / norm, py = -AU_DIPOLE.h11 / norm,
      pz = -AU_DIPOLE.g10 / norm;
    var phi = latDeg * Math.PI / 180, lam = lonDeg * Math.PI / 180;
    var sinG = Math.cos(phi) * Math.cos(lam) * px +
      Math.cos(phi) * Math.sin(lam) * py + Math.sin(phi) * pz;
    return Math.asin(Math.max(-1, Math.min(1, sinG))) * 180 / Math.PI;
  }

  // The artefact's rule-of-thumb rows give the oval boundary's
  // geomagnetic latitude for Kp 3…9. The Kp a place needs is the
  // first row whose boundary has moved equatorward of the place;
  // poleward of the Kp 3 boundary, Kp 3 covers it; equatorward
  // of the Kp 9 boundary, nothing in the table reaches it.
  function auKpNeeded(absGlat, rows) {
    var sorted = rows.slice().sort(function (a, b) { return a.kp - b.kp; });
    var i;
    for (i = 0; i < sorted.length; i += 1) {
      if (sorted[i].approx_boundary_geomagnetic_lat_deg <= absGlat) {
        return { kp: sorted[i].kp, gScale: sorted[i].g_scale };
      }
    }
    return null;
  }
  /* AU-PURE-END */

  var auroraData = null, spaceData = null, placeDetail = null;

  function unavailableCells(parent, reason) {
    parent.appendChild(el("p", "ss-unavailable cellbox",
      "Not available right now"));
    if (reason) {
      parent.appendChild(el("p", "ss-reason cellbox", reason));
    }
  }

  // One solar picture card, on the Sun panel's pattern: the
  // image, then instrument, title, explainer, publication time
  // and the credit line, each in its own cell.
  function ssImageCard(img, altText) {
    var card = el("article", "ss-imgcard");
    var pic = el("img", "ss-sunimg");
    pic.src = img.canonical_url;
    pic.alt = altText;
    pic.loading = "lazy";
    card.appendChild(pic);
    card.appendChild(el("p", "ss-imginst cellbox", img.instrument));
    card.appendChild(el("p", "ss-imgtitle cellbox", img.title));
    card.appendChild(el("p", "ss-imgexp cellbox", img.explainer));
    if (img.published_utc) {
      card.appendChild(el("p", "ss-imgtime cellbox",
        "Latest published frame — " + fmtStamp(img.published_utc) + "."));
    }
    card.appendChild(el("p", "ss-credit cellbox", img.credit));
    return card;
  }

  /* ---------- The Sun now ---------- */

  var SS_IMAGE_KEYS = ["aia_193", "aia_304", "hmi_magnetogram"];

  function buildSunPanel(data) {
    var wrap = el("div", "ss-panel");
    wrap.appendChild(el("h3", "cellbox", "The Sun now"));
    var body = el("div", "ss-sun");
    wrap.appendChild(body);

    if (!data || data.status !== "ok") {
      unavailableCells(body, data && data.reason);
      return wrap;
    }
    var panels = data.panels || {};

    var sun = panels.sun_images;
    if (!sun || sun.status !== "ok") {
      unavailableCells(body, sun && sun.reason);
    } else {
      var grid = el("div", "ss-imgcards");
      SS_IMAGE_KEYS.forEach(function (key) {
        var img = null;
        (sun.images || []).forEach(function (candidate) {
          if (candidate.key === key) img = candidate;
        });
        if (!img) return;
        var card = el("article", "ss-imgcard");
        var pic = el("img", "ss-sunimg");
        pic.src = img.canonical_url;
        pic.alt = img.title + " — " + img.instrument +
          ", the latest frame published by NASA's Solar Dynamics Observatory";
        pic.loading = "lazy";
        card.appendChild(pic);
        card.appendChild(el("p", "ss-imginst cellbox", img.instrument));
        card.appendChild(el("p", "ss-imgtitle cellbox", img.title));
        card.appendChild(el("p", "ss-imgexp cellbox", img.explainer));
        if (img.published_utc) {
          card.appendChild(el("p", "ss-imgtime cellbox",
            "Latest published frame — " + fmtStamp(img.published_utc) + "."));
        }
        card.appendChild(el("p", "ss-credit cellbox", img.credit));
        grid.appendChild(card);
      });
      body.appendChild(grid);
      if (sun.credit) {
        body.appendChild(el("p", "ss-credit cellbox", sun.credit));
      }
    }

    var holes = panels.coronal_holes;
    if (holes && holes.status === "ok" && holes.note) {
      var holeBox = el("div", "ss-subpanel");
      holeBox.appendChild(el("p", "ss-subhead cellbox", "Coronal holes"));
      holeBox.appendChild(el("p", "ss-note cellbox", holes.note));
      body.appendChild(holeBox);
    }

    var cme = panels.cme_watch;
    var cmeBox = el("div", "ss-subpanel");
    cmeBox.appendChild(el("p", "ss-subhead cellbox",
      "CME watch — SOHO's coronagraphs"));
    if (!cme || cme.status !== "ok") {
      unavailableCells(cmeBox, cme && cme.reason);
    } else {
      var cmeGrid = el("div", "ss-imgcards");
      (cme.images || []).forEach(function (img) {
        cmeGrid.appendChild(ssImageCard(img,
          img.title + " — " + img.instrument +
          ", the latest frame published by the SOHO/LASCO coronagraphs"));
      });
      cmeBox.appendChild(cmeGrid);
      if (cme.note) {
        cmeBox.appendChild(el("p", "ss-note cellbox", cme.note));
      }
      if (cme.credit) {
        cmeBox.appendChild(el("p", "ss-credit cellbox", cme.credit));
      }
    }
    body.appendChild(cmeBox);

    var suvi = panels.suvi;
    var suviBox = el("div", "ss-subpanel");
    suviBox.appendChild(el("p", "ss-subhead cellbox",
      "A second eye — the GOES satellites' SUVI"));
    if (!suvi || suvi.status !== "ok") {
      unavailableCells(suviBox, suvi && suvi.reason);
    } else {
      var suviGrid = el("div", "ss-imgcards");
      (suvi.images || []).forEach(function (img) {
        suviGrid.appendChild(ssImageCard(img,
          img.title + " — " + img.instrument +
          ", the latest frame published by NOAA's GOES SUVI via SWPC"));
      });
      suviBox.appendChild(suviGrid);
      if (suvi.note) {
        suviBox.appendChild(el("p", "ss-note cellbox", suvi.note));
      }
      if (suvi.credit) {
        suviBox.appendChild(el("p", "ss-credit cellbox", suvi.credit));
      }
    }
    body.appendChild(suviBox);

    var strip = el("div", "ss-subpanel");
    strip.appendChild(el("p", "ss-subhead cellbox", "Sunspots & flares"));
    var regions = panels.regions;
    if (!regions || regions.status !== "ok") {
      unavailableCells(strip, regions && regions.reason);
    } else {
      strip.appendChild(el("p", "ss-value cellbox",
        regions.region_count + " numbered regions · " +
        regions.total_spots_counted + " spots counted"));
      strip.appendChild(el("p", "ss-line cellbox",
        "From SWPC's Solar Region Summary " + regions.srs_number +
        ", issued " + fmtStamp(regions.issued_utc) + "."));
      var watch = null;
      (regions.regions || []).forEach(function (r) {
        if (!r.flare_probability_percent) return;
        if (!watch) { watch = r; return; }
        var a = r.flare_probability_percent, b = watch.flare_probability_percent;
        if (a.m > b.m || (a.m === b.m && a.c > b.c) ||
            (a.m === b.m && a.c === b.c && a.x > b.x)) watch = r;
      });
      if (watch) {
        var p = watch.flare_probability_percent;
        strip.appendChild(el("p", "ss-line cellbox",
          "Region to watch — AR " + watch.number + " (" + watch.location +
          ", " + watch.magnetic_type + " magnetic type, " +
          watch.area_millionths + " millionths of the visible disc): " +
          "SWPC's chances of a flare from this region in the next " +
          "24 hours — C-class " + p.c + "% · M-class " + p.m +
          "% · X-class " + p.x + "%."));
      }
      if (regions.probabilities_note) {
        strip.appendChild(el("p", "ss-note cellbox",
          regions.probabilities_note));
      }
    }
    var flares = panels.flares;
    if (!flares || flares.status !== "ok") {
      unavailableCells(strip, flares && flares.reason);
    } else {
      if (flares.xray_flux && flares.xray_flux.current) {
        strip.appendChild(el("p", "ss-value cellbox",
          "X-ray flux now: " + flares.xray_flux.current.class));
        strip.appendChild(el("p", "ss-line cellbox",
          "GOES X-ray, measured " + fmtStamp(flares.xray_flux.current.time_tag) +
          ". Highest of the last 6 hours: " +
          flares.xray_flux.max_6h.class + "."));
      }
      var ev = flares.latest && flares.latest.latest_event;
      if (ev) {
        strip.appendChild(el("p", "ss-line cellbox",
          "Latest flare: peaked at " + ev.peak_class + " at " +
          fmtTime(ev.peak_time) + " (began " + fmtTime(ev.begin_time) +
          ", ended " + fmtTime(ev.end_time) + ")."));
      }
      var rb = flares.radio_blackout_probabilities;
      if (rb && rb.r1_r2_percent) {
        var days = Object.keys(rb.r1_r2_percent);
        var parts = days.map(function (d) {
          return d + " " + rb.r1_r2_percent[d] + "%";
        });
        var parts3 = days.map(function (d) {
          return d + " " + (rb.r3_or_greater_percent || {})[d] + "%";
        });
        strip.appendChild(el("p", "ss-line cellbox",
          "SWPC's issued radio-blackout chances — R1–R2: " +
          parts.join(" · ") + "; R3 or stronger: " +
          parts3.join(" · ") + "."));
        if (rb.note) {
          strip.appendChild(el("p", "ss-note cellbox", rb.note));
        }
      }
    }
    body.appendChild(strip);

    if (data.attribution && data.attribution.swpc) {
      body.appendChild(el("p", "ss-attribution cellbox",
        data.attribution.swpc));
    }
    if (data.standing_line) {
      body.appendChild(el("p", "ss-note cellbox", data.standing_line));
    }
    return wrap;
  }

  /* ---------- The pulse ---------- */

  function buildPulsePanel(data) {
    var wrap = el("div", "ss-panel");
    wrap.appendChild(el("h3", "cellbox",
      "The pulse — solar wind on its way in"));
    var body = el("div", "ss-pulse");
    wrap.appendChild(body);

    if (!data || data.status !== "ok") {
      unavailableCells(body, data && data.reason);
      return wrap;
    }
    var sw = data.solar_wind;
    if (!sw || sw.status !== "ok") {
      unavailableCells(body, sw && sw.reason);
      return wrap;
    }
    var cells = el("div", "ss-cells");
    cells.appendChild(el("p", "ss-value cellbox",
      sw.speed_km_s + " km/s — solar-wind speed"));
    var mf = sw.magnetic_field || {};
    if (typeof mf.bz_gsm_nt === "number") {
      cells.appendChild(el("p", "ss-value cellbox",
        "Bz " + mf.bz_gsm_nt + " nT — the north–south magnetic field (GSM)"));
    }
    if (typeof mf.bt_nt === "number") {
      cells.appendChild(el("p", "ss-line cellbox",
        "Total field Bt " + mf.bt_nt + " nT · density " +
        sw.density_per_cc + " particles per cm³"));
    }
    body.appendChild(cells);
    if (sw.label) {
      body.appendChild(el("p", "ss-line cellbox",
        sw.label + " Latest reading measured at the spacecraft at " +
        fmtTime(mf.measured_at || sw.measured_at) + "."));
    }
    if (sw.travel_time &&
        typeof sw.travel_time.estimate_minutes_at_current_speed === "number") {
      body.appendChild(el("p", "ss-line cellbox",
        "At the current speed, that trip takes roughly " +
        sw.travel_time.estimate_minutes_at_current_speed + " minutes."));
    }
    if (sw.travel_time && sw.travel_time.note) {
      body.appendChild(el("p", "ss-note cellbox", sw.travel_time.note));
    }
    if (mf.note) {
      body.appendChild(el("p", "ss-note cellbox", mf.note));
    }
    return wrap;
  }

  /* ---------- Tonight ---------- */

  function buildTonightPanel(data) {
    var wrap = el("div", "ss-panel");
    wrap.appendChild(el("h3", "cellbox",
      "Tonight — geomagnetic activity & the aurora"));
    var body = el("div", "ss-tonight");
    wrap.appendChild(body);

    if (!data || data.status !== "ok") {
      unavailableCells(body, data && data.reason);
      return wrap;
    }
    var latest = data.latest_kp || {};
    var top = el("div", "ss-top");
    var gauge = el("div", "ss-gauge");
    gauge.innerHTML = auGaugeSVG(latest.band, latest.g_scale);
    gauge.setAttribute("role", "img");
    gauge.setAttribute("aria-label",
      "Geomagnetic activity gauge: " + latest.band);
    top.appendChild(gauge);
    var gtext = el("div", "ss-gauge-text");
    gtext.appendChild(el("p", "ss-band-label cellbox",
      latest.band || "—"));
    gtext.appendChild(el("p", "ss-value cellbox",
      "Kp " + fmtKp(latest.kp) + " — SWPC's latest observed block, " +
      (latest.label || "") + ", " + (latest.day_label || "") + "."));
    gtext.appendChild(el("p", "ss-line cellbox",
      latest.g_scale_name
        ? latest.g_scale + " — " + latest.g_scale_name + " storm (NOAA's scale)."
        : "Below storm level on NOAA's scale (G0)."));
    var peak = data.observed_recent && data.observed_recent.peak_last_24h;
    if (peak) {
      gtext.appendChild(el("p", "ss-line cellbox",
        "Peak of the last 24 hours: Kp " + fmtKp(peak.kp) + " (" +
        peak.band + "), in the block from " + fmtTime(peak.start_utc) + "."));
    }
    top.appendChild(gtext);
    body.appendChild(top);

    var fc = data.forecast || {};
    var statusByStart = {};
    (fc.blocks || []).forEach(function (b) {
      statusByStart[b.start_utc] = b.status;
    });
    body.appendChild(el("p", "ss-subhead cellbox",
      "SWPC's forecast, in three-hour blocks — the times are the product"));
    (fc.days || []).forEach(function (day) {
      body.appendChild(el("p", "ss-dayhead cellbox", day.day_label +
        " — day peak Kp " + fmtKp(day.max_kp) + " (" + day.max_band + ")"));
      var grid = el("div", "ss-blocks");
      (day.blocks || []).forEach(function (b) {
        var isNow = statusByStart[b.start_utc] === "current";
        var cell = el("p", "ss-block cellbox" + (isNow ? " ss-now" : ""));
        cell.setAttribute("data-start", b.start_utc);
        cell.setAttribute("data-status",
          statusByStart[b.start_utc] || "");
        var head = el("span", "ss-block-time", b.label);
        cell.appendChild(head);
        cell.appendChild(el("span", "ss-block-line",
          "Kp " + fmtKp(b.kp) + " · " + b.band +
          (b.g_scale_name ? " · " + b.g_scale + " " + b.g_scale_name : "") +
          (isNow ? " · now" : "")));
        grid.appendChild(cell);
      });
      body.appendChild(grid);
    });
    if (fc.issued_utc) {
      body.appendChild(el("p", "ss-line cellbox",
        (fc.product || "SWPC 3-Day Geomagnetic Forecast") +
        ", issued " + fmtStamp(fc.issued_utc) + "."));
    }

    var ov = data.ovation;
    if (ov && ov.status === "ok") {
      var where = ov.max_at
        ? " (at " + Math.abs(ov.max_at.lat_deg) + "°" +
          (ov.max_at.lat_deg < 0 ? "S" : "N") + ", " +
          Math.abs(ov.max_at.lon_deg) + "°" +
          (ov.max_at.lon_deg < 0 ? "W" : "E") + ")"
        : "";
      body.appendChild(el("p", "ss-line cellbox",
        "SWPC's OVATION aurora model, forecast for " +
        fmtTime(ov.forecast_time) + ": the strongest chance anywhere " +
        "is " + ov.max_probability_percent + "%" + where + "; " +
        ov.points_ge_25_percent + " grid points at 25% or more, " +
        ov.points_ge_50_percent + " at 50% or more."));
      if (ov.note) {
        body.appendChild(el("p", "ss-note cellbox", ov.note));
      }
    } else if (ov) {
      unavailableCells(body, ov.reason);
    }

    var placeBox = el("div", "ss-place");
    placeBox.id = "sunsky-place";
    body.appendChild(el("p", "ss-subhead cellbox",
      "For the place in the weather block"));
    body.appendChild(placeBox);
    renderPlaceInto(placeBox);

    if (data.scorecard && data.scorecard.note) {
      body.appendChild(el("p", "ss-note cellbox", data.scorecard.note));
    }
    if (data.attribution) {
      body.appendChild(el("p", "ss-attribution cellbox", data.attribution));
    }
    return wrap;
  }

  /* ---------- The per-place join ---------- */

  function renderPlaceInto(box) {
    if (!box) box = document.getElementById("sunsky-place");
    if (!box) return;
    box.innerHTML = "";
    var data = auroraData;
    if (!placeDetail) {
      box.appendChild(el("p", "ss-line cellbox",
        "The place follows the weather block at the top of this " +
        "page — this panel fills in when a place is on show there."));
      return;
    }
    box.appendChild(el("p", "ss-place-name cellbox",
      placeDetail.title + (placeDetail.isDefault
        ? " — the weather block's default place (nothing chosen yet)"
        : " — the place on show in the weather block")));

    var sun = placeDetail.astro && placeDetail.astro.sun;
    if (sun && typeof sun.sunset_min === "number") {
      box.appendChild(el("p", "ss-line cellbox",
        "Darkness tonight: sunset " + fmtClockMin(sun.sunset_min) +
        ", properly dark from " + fmtClockMin(sun.civil_dusk_min) +
        " (end of twilight), sunrise " + fmtClockMin(sun.sunrise_min) +
        " — the place's own local time" +
        (placeDetail.tz ? " (" + placeDetail.tz + ")" : "") + "."));
    } else {
      box.appendChild(el("p", "ss-line cellbox",
        "The Sun does not rise or set in the ordinary way on this " +
        "date at this place, so there is no night window to show."));
    }

    if (typeof placeDetail.lat !== "number" ||
        typeof placeDetail.lon !== "number") {
      box.appendChild(el("p", "ss-line cellbox",
        "This place carries no coordinates, so its geomagnetic " +
        "latitude cannot be worked out."));
      return;
    }
    var glat = auGeomagneticLatitude(placeDetail.lat, placeDetail.lon);
    var absG = Math.abs(glat);
    box.appendChild(el("p", "ss-line cellbox",
      "Geomagnetic latitude ≈ " + Math.round(absG) + "°" +
      (glat < 0 ? "S" : "N") + " — worked out from the place's " +
      "position by the centred-dipole approximation. Geomagnetic " +
      "latitude is not map latitude, and it is the one the aurora " +
      "cares about."));

    if (!data || data.status !== "ok" || !data.latitude_guidance) return;
    var needed = auKpNeeded(absG, data.latitude_guidance.rows || []);
    if (needed) {
      box.appendChild(el("p", "ss-line cellbox",
        "Rule of thumb: the aurora reaches this latitude at about " +
        "Kp " + needed.kp + (needed.gScale && needed.gScale !== "G0"
          ? " (" + needed.gScale + ")" : "") + " or stronger."));
    } else {
      box.appendChild(el("p", "ss-line cellbox",
        "Rule of thumb: even at Kp 9 the oval's boundary stays " +
        "poleward of this place — only the most extreme storms " +
        "reach this far."));
    }
    var upcoming = (data.forecast.blocks || []).filter(function (b) {
      return b.status === "current" || b.status === "upcoming";
    }).slice(0, 8);
    if (upcoming.length) {
      var peakKp = Math.max.apply(null, upcoming.map(function (b) {
        return b.kp;
      }));
      var peakBlock = upcoming.filter(function (b) {
        return b.kp === peakKp;
      })[0];
      box.appendChild(el("p", "ss-line cellbox",
        "SWPC's forecast for the next 24 hours peaks at Kp " +
        fmtKp(peakKp) + " (" + peakBlock.band + ")."));
      if (needed) {
        box.appendChild(el("p", "ss-line cellbox",
          peakKp >= needed.kp
            ? "That reaches this place's rule-of-thumb level — if " +
              "it is dark and the sky is clear, there is a chance."
            : "That is below this place's rule-of-thumb level — " +
              "on the forecast, the aurora is unlikely to reach " +
              "this far in the next 24 hours."));
      }
    }
    if (data.latitude_guidance.caveat) {
      box.appendChild(el("p", "ss-note cellbox",
        data.latitude_guidance.caveat));
    }
    if (data.honesty_line) {
      box.appendChild(el("p", "ss-note cellbox", data.honesty_line));
    }
  }

  /* ---------- Load & render ---------- */

  function renderSunSky() {
    var body = document.getElementById("sunsky-body");
    var status = document.getElementById("sunsky-status");
    if (!body) return;
    body.innerHTML = "";
    body.appendChild(buildSunPanel(spaceData));
    body.appendChild(buildPulsePanel(auroraData));
    body.appendChild(buildTonightPanel(auroraData));
    if (status) {
      var bits = [];
      if (spaceData && spaceData.generated_utc) {
        bits.push("Sun updated " + fmtStamp(spaceData.generated_utc));
      }
      if (auroraData && auroraData.generated_utc) {
        bits.push("night sky updated " + fmtStamp(auroraData.generated_utc));
      }
      status.textContent = bits.length
        ? bits.join(" · ") + "."
        : "The Sun and night-sky boards could not be loaded.";
      if (!bits.length) status.classList.add("error");
      else status.classList.remove("error");
    }
  }

  function fetchJson(url) {
    return fetch(url, { cache: "no-cache" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .catch(function () { return null; });
  }

  function loadSunSky() {
    if (!document.getElementById("sunsky-body")) return;
    placeDetail = window.XieCastPlace || placeDetail;
    Promise.all([
      fetchJson("data/space-weather.json"),
      fetchJson("data/aurora.json")
    ]).then(function (pair) {
      spaceData = pair[0];
      auroraData = pair[1];
      renderSunSky();
      if (window.XieCastLive) {
        var pendingPair = null;
        var pairToken = function (sp, au) {
          if (!sp || !au) return null;
          return "G:" + (sp.generated_utc || "") + "|" +
            (au.generated_utc || "");
        };
        window.XieCastLive.register({
          id: "sunsky", lane: "slow",
          token: pairToken(spaceData, auroraData),
          probe: function () {
            return Promise.all([
              fetchJson("data/space-weather.json"),
              fetchJson("data/aurora.json")
            ]).then(function (fresh) {
              var token = pairToken(fresh[0], fresh[1]);
              if (token === null) {
                /* A leg that fails keeps the last good pair:
                 * the probe fails, nothing re-renders. */
                throw new Error("a Sun/sky leg did not load");
              }
              pendingPair = fresh;
              return token;
            });
          },
          refresh: function () {
            if (!pendingPair) return Promise.resolve();
            spaceData = pendingPair[0];
            auroraData = pendingPair[1];
            pendingPair = null;
            renderSunSky();
            return Promise.resolve();
          }
        });
      }
    });
  }

  document.addEventListener("xiecast:place", function (event) {
    placeDetail = event.detail || placeDetail;
    renderPlaceInto(null);
  });

  document.addEventListener("DOMContentLoaded", loadSunSky);
})();

/* ---------------- Asteroids passing by ----------------
 *
 * Renders data/asteroids.json: the next 30 days of Earth close
 * approaches from NASA/JPL's Center for Near-Earth Object Studies
 * (CNEOS), plus NASA's Sentry panel. Every figure is NASA/JPL's
 * published number, carried in the artefact; the page's only
 * work is presentation. The graspable number leads — the miss
 * distance in lunar distances (LD), large — with the checkable
 * number beneath it (the same distance in km). A size is shown
 * only where NASA publishes a measured diameter; where none is
 * published the row says so, and no size is ever estimated from
 * the magnitude. The artefact's honesty lines and the NASA/JPL
 * credit line are printed verbatim. An "unavailable" artefact
 * renders its reason and no figures.
 */
(function () {
  "use strict";

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  var AS_MONTHS = ["January", "February", "March", "April", "May",
    "June", "July", "August", "September", "October", "November",
    "December"];
  var AS_MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var AS_WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday",
    "Thursday", "Friday", "Saturday"];
  var AS_WEEKDAYS_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu",
    "Fri", "Sat"];

  // "2026-12-14T01:02:00Z" parsed by hand so no timezone can
  // shift the day; the weekday comes from the UTC calendar date.
  function parseIso(iso) {
    var m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(iso));
    if (!m) return null;
    return {
      year: Number(m[1]), month: Number(m[2]), day: Number(m[3]),
      hh: m[4], mm: m[5],
      weekday: new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1,
        Number(m[3]))).getUTCDay()
    };
  }

  // "Monday 14 December 2026, 01:02 UTC" — the headline form.
  function fmtWhenLong(iso) {
    var p = parseIso(iso);
    if (!p) return String(iso);
    return AS_WEEKDAYS[p.weekday] + " " + p.day + " " +
      AS_MONTHS[p.month - 1] + " " + p.year + ", " + p.hh + ":" +
      p.mm + " UTC";
  }

  // "Mon 14 Dec 2026, 01:02 UTC" — the table-row form.
  function fmtWhenShort(iso) {
    var p = parseIso(iso);
    if (!p) return String(iso);
    return AS_WEEKDAYS_SHORT[p.weekday] + " " + p.day + " " +
      AS_MONTHS_SHORT[p.month - 1] + " " + p.year + ", " + p.hh +
      ":" + p.mm + " UTC";
  }

  function fmtStamp(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString("en-GB", {
      day: "numeric", month: "long", timeZone: "UTC"
    }) + ", " + d.toLocaleTimeString("en-GB", {
      hour: "2-digit", minute: "2-digit", timeZone: "UTC"
    }) + " UTC";
  }

  function fmtKm(km) {
    return Number(km).toLocaleString("en-GB") + " km";
  }

  function fmtLd(ld) {
    return Number(ld).toFixed(2) + " LD";
  }

  function fmtVel(v) {
    return String(Math.round(Number(v) * 100) / 100) + " km/s";
  }

  function fmtCount(n) {
    return Number(n).toLocaleString("en-GB");
  }

  // A size only where NASA publishes a measured diameter: the
  // range where a ±sigma is published, the single measured value
  // otherwise, and the plain absence everywhere else.
  function sizeText(a) {
    if (a.diameter_range_m) {
      return "Measured size: about " + a.diameter_range_m[0] +
        "\u2013" + a.diameter_range_m[1] + " m across";
    }
    if (a.diameter_m !== null && a.diameter_m !== undefined) {
      return "Measured size: about " + a.diameter_m + " m across";
    }
    return "No measured size published";
  }

  function headlineCard(cw) {
    var card = el("article", "as-headline");
    card.appendChild(el("p", "as-head-label cellbox",
      "Closest approach this week"));
    var dist = el("p", "as-head-dist cellbox");
    dist.appendChild(el("span", "as-bigld", fmtLd(cw.miss_distance_ld)));
    card.appendChild(dist);
    card.appendChild(el("p", "as-head-name cellbox", cw.designation));
    card.appendChild(el("p", "as-head-when cellbox",
      fmtWhenLong(cw.approach_time_utc)));
    card.appendChild(el("p", "as-head-km cellbox",
      fmtKm(cw.miss_distance_km) + " from Earth at closest"));
    card.appendChild(el("p", "as-head-vel cellbox",
      "Passing at " + fmtVel(cw.relative_velocity_km_s)));
    card.appendChild(el("p", "as-head-size cellbox", sizeText(cw)));
    return card;
  }

  function approachRow(a) {
    var row = el("article", "as-row");
    row.appendChild(el("p", "as-desig cellbox", a.designation));
    row.appendChild(el("p", "as-when cellbox",
      fmtWhenShort(a.approach_time_utc)));
    var dist = el("p", "as-dist cellbox");
    dist.appendChild(el("span", "as-ld", fmtLd(a.miss_distance_ld)));
    dist.appendChild(el("span", "as-km", fmtKm(a.miss_distance_km)));
    row.appendChild(dist);
    row.appendChild(el("p", "as-vel cellbox",
      fmtVel(a.relative_velocity_km_s)));
    row.appendChild(el("p", "as-size cellbox", sizeText(a)));
    return row;
  }

  // NASA's Sentry panel, deliberately quieter than the table:
  // NASA's count, NASA's highest-listed object with NASA's own
  // figure, a link to NASA's pages, and the artefact's honesty
  // line verbatim. Never styled as an alert, never re-scored.
  function sentryPanel(sen) {
    var wrap = el("div", "as-sentry");
    wrap.appendChild(el("h3", "cellbox", "NASA\u2019s Sentry watch list"));
    if (!sen || sen.status !== "ok") {
      wrap.appendChild(el("p", "as-unavailable cellbox",
        "Not available right now"));
      if (sen && sen.reason) {
        wrap.appendChild(el("p", "as-reason cellbox", sen.reason));
      }
      return wrap;
    }
    wrap.appendChild(el("p", "as-sentry-count cellbox",
      "NASA\u2019s Sentry system is monitoring " +
      fmtCount(sen.objects_monitored) + " objects."));
    var top = sen.highest_palermo_cumulative;
    if (top) {
      var line = el("p", "as-sentry-top cellbox");
      line.appendChild(document.createTextNode(
        "The highest cumulative Palermo Scale value on NASA\u2019s " +
        "list belongs to " + top.fullname + ": " +
        String(top.palermo_cumulative) +
        " \u2014 NASA\u2019s figure, exactly as published, on "));
      var link = el("a", null, "NASA\u2019s Sentry pages");
      link.href = sen.source_site;
      link.target = "_blank";
      link.rel = "noopener";
      line.appendChild(link);
      line.appendChild(document.createTextNode("."));
      wrap.appendChild(line);
    }
    if (sen.honesty_line) {
      wrap.appendChild(el("p", "as-sentry-honesty cellbox",
        sen.honesty_line));
    }
    return wrap;
  }

  function renderAsteroids(data) {
    var status = document.getElementById("asteroids-status");
    var body = document.getElementById("asteroids-body");
    if (!body) return;
    body.innerHTML = "";

    if (data.status !== "ok") {
      body.appendChild(el("p", "as-unavailable cellbox",
        "Not available right now"));
      if (data.reason) {
        body.appendChild(el("p", "as-reason cellbox", data.reason));
      }
      if (status) {
        status.textContent = "The asteroid board could not be " +
          "built from the latest NASA/JPL data. Nothing stale is " +
          "shown in its place.";
        status.classList.add("error");
      }
    } else {
      var summary = data.summary || {};
      if (summary.closest_this_week) {
        body.appendChild(headlineCard(summary.closest_this_week));
      }

      var counts = el("div", "as-counts");
      counts.appendChild(el("p", "as-count cellbox",
        fmtCount(summary.total_approaches) +
        " close approaches in the next 30 days"));
      counts.appendChild(el("p", "as-count cellbox",
        fmtCount(summary.within_7_5_ld) +
        " of them inside 7.5 LD"));
      counts.appendChild(el("p", "as-count cellbox",
        fmtCount(summary.within_1_ld) +
        " inside 1 LD \u2014 inside the Moon\u2019s orbit"));
      body.appendChild(counts);

      body.appendChild(el("h3", "cellbox",
        "The next 30 days, soonest first"));
      var rows = el("div", "as-rows");
      (data.approaches || []).forEach(function (a) {
        rows.appendChild(approachRow(a));
      });
      body.appendChild(rows);

      body.appendChild(sentryPanel(data.sentry));

      if (data.time_note) {
        body.appendChild(el("p", "as-note cellbox", data.time_note));
      }
      (data.honesty_lines || []).forEach(function (line) {
        body.appendChild(el("p", "as-honesty cellbox", line));
      });

      if (status) {
        status.textContent = "Updated " +
          fmtStamp(data.generated_utc) + ".";
        status.classList.remove("error");
      }
    }

    if (data.credit) {
      body.appendChild(el("p", "as-credit cellbox", data.credit));
    }
  }

  function loadAsteroids() {
    var status = document.getElementById("asteroids-status");
    if (!document.getElementById("asteroids-body")) return;
    fetch("data/asteroids.json", { cache: "no-cache" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (data) {
        renderAsteroids(data);
        if (window.XieCastLive) {
          window.XieCastLive.registerArtefact({
            id: "asteroids", lane: "slow",
            url: "data/asteroids.json", render: renderAsteroids,
            data: data
          });
        }
      })
      .catch(function () {
        if (status) {
          status.textContent = "Asteroid data could not be loaded.";
          status.classList.add("error");
        }
      });
  }

  document.addEventListener("DOMContentLoaded", loadAsteroids);
})();

/* ---------------- Eyes on the deep sky ----------------
 *
 * Renders data/deep-sky.json: the latest release pictures from
 * the James Webb and Hubble space telescopes, each shown with
 * the observatory's own title, its own lead caption paragraph
 * verbatim, its release date and its own credit line verbatim —
 * the credit is a condition of the observatories' CC BY 4.0
 * licences, not a courtesy. The artefact's honest framing is
 * printed with the pictures: Webb points away from the Sun and
 * can never watch it; this panel is wonder and education, never
 * a forecast, never scored. No gauges, no bands, no levels —
 * pictures and words only. Each observatory's panel fails
 * closed on its own; an unavailable artefact renders its reason
 * and no pictures.
 */
(function () {
  "use strict";

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  var DS_MONTHS = ["January", "February", "March", "April", "May",
    "June", "July", "August", "September", "October", "November",
    "December"];

  function fmtStamp(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString("en-GB", {
      day: "numeric", month: "long", timeZone: "UTC"
    }) + ", " + d.toLocaleTimeString("en-GB", {
      hour: "2-digit", minute: "2-digit", timeZone: "UTC"
    }) + " UTC";
  }

  // Release dates print as dates — "3 December 2026" — from the
  // artefact's UTC timestamp.
  function fmtDate(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.getUTCDate() + " " + DS_MONTHS[d.getUTCMonth()] +
      " " + d.getUTCFullYear();
  }

  var DS_SOURCES = [
    { key: "jwst", name: "James Webb Space Telescope",
      licenceKey: "licence_webb" },
    { key: "hubble", name: "Hubble Space Telescope",
      licenceKey: "licence_hubble" }
  ];

  function imageCard(img, sourceName) {
    var card = el("article", "ds-imgcard");
    var pic = el("img", "ds-img");
    pic.src = img.image_url;
    pic.alt = img.title + " — a release image from the " +
      sourceName;
    pic.loading = "lazy";
    card.appendChild(pic);
    card.appendChild(el("p", "ds-imgtitle cellbox", img.title));
    card.appendChild(el("p", "ds-caption cellbox",
      img.lead_description));
    if (img.published_utc) {
      card.appendChild(el("p", "ds-date cellbox",
        "Released " + fmtDate(img.published_utc) + "."));
    }
    if (img.page_url) {
      var more = el("p", "ds-more cellbox");
      more.appendChild(document.createTextNode(
        "The observatory's lead paragraph above; "));
      var link = el("a", null,
        "the full caption is on the release page");
      link.href = img.page_url;
      link.target = "_blank";
      link.rel = "noopener";
      more.appendChild(link);
      more.appendChild(document.createTextNode("."));
      card.appendChild(more);
    }
    card.appendChild(el("p", "ds-credit cellbox", img.credit));
    return card;
  }

  function sourcePanel(data, src) {
    var wrap = el("div", "ds-source");
    wrap.appendChild(el("h3", "cellbox", src.name));
    var panel = data.panels && data.panels[src.key];
    if (!panel || panel.status !== "ok") {
      wrap.appendChild(el("p", "ds-unavailable cellbox",
        "Not available right now"));
      if (panel && panel.reason) {
        wrap.appendChild(el("p", "ds-reason cellbox", panel.reason));
      }
      return wrap;
    }
    var grid = el("div", "ds-imgcards");
    (panel.images || []).forEach(function (img) {
      grid.appendChild(imageCard(img, src.name));
    });
    wrap.appendChild(grid);
    var licence = data.attribution && data.attribution[src.licenceKey];
    if (licence) {
      wrap.appendChild(el("p", "ds-licence cellbox", licence));
    }
    return wrap;
  }

  function renderDeepSky(data) {
    var status = document.getElementById("deepsky-status");
    var body = document.getElementById("deepsky-body");
    if (!body) return;
    body.innerHTML = "";

    if (!data || data.status !== "ok") {
      body.appendChild(el("p", "ds-unavailable cellbox",
        "Not available right now"));
      if (data && data.reason) {
        body.appendChild(el("p", "ds-reason cellbox", data.reason));
      }
      if (status) {
        status.textContent = "The deep-sky panel could not be " +
          "built from the latest observatory releases. Nothing " +
          "stale is shown in its place.";
        status.classList.add("error");
      }
      return;
    }
    if (data.framing) {
      body.appendChild(el("p", "ds-framing cellbox", data.framing));
    }
    DS_SOURCES.forEach(function (src) {
      body.appendChild(sourcePanel(data, src));
    });
    if (data.standing_line) {
      body.appendChild(el("p", "ds-standing cellbox",
        data.standing_line));
    }
    if (status) {
      status.textContent = "Updated " +
        fmtStamp(data.generated_utc) + ".";
      status.classList.remove("error");
    }
  }

  function loadDeepSky() {
    var status = document.getElementById("deepsky-status");
    if (!document.getElementById("deepsky-body")) return;
    fetch("data/deep-sky.json", { cache: "no-cache" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (data) {
        renderDeepSky(data);
        if (window.XieCastLive) {
          window.XieCastLive.registerArtefact({
            id: "deep-sky", lane: "slow",
            url: "data/deep-sky.json", render: renderDeepSky,
            data: data
          });
        }
      })
      .catch(function () {
        if (status) {
          status.textContent = "Deep-sky data could not be loaded.";
          status.classList.add("error");
        }
      });
  }

  document.addEventListener("DOMContentLoaded", loadDeepSky);
})();

/* ---------------- City Now (generic) ----------------
 *
 * Renders data/<city>.json for the cities built on the
 * City Now kit (Amsterdam, Berlin, Toronto, Madrid, New York, Paris):
 * the same design language as London Now — gauges first, numbers
 * underneath, every piece of writing in its own .cellbox, each
 * panel independently fail-closed with its reason printed and no
 * figures. Nothing here is a XieCast forecast: statuses, messages
 * and measurements are the publishers', relayed as published; the
 * one derived figure per board (the network gauge's share of
 * clear lines) is our count of the publisher's alerts, with its
 * method printed under the gauge. Camera stills are referenced
 * by the publisher's own URLs, never re-hosted, shown large and
 * stacked for scrolling, each with its image time.
 */
(function () {
  "use strict";

  var CITIES = ["amsterdam", "berlin", "toronto", "madrid", "newyork", "paris", "sydney", "washington", "boston", "singapore", "hongkong", "sanfrancisco", "vienna", "barcelona"];

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function fmtStamp(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString("en-GB", {
      day: "numeric", month: "long", timeZone: "UTC"
    }) + ", " + d.toLocaleTimeString("en-GB", {
      hour: "2-digit", minute: "2-digit", timeZone: "UTC"
    }) + " UTC";
  }

  function fmtTime(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleTimeString("en-GB", {
      hour: "2-digit", minute: "2-digit", timeZone: "UTC"
    }) + " UTC";
  }

  /* CN-PURE-BEGIN — pure helpers: no DOM access, no state. The
   * city pipelines' test suites extract this block and run it
   * under node. Keep it DOM-free. */

  var CN_ZONE_COLOURS = ["#ff4040", "#ff7a29", "#ffb224", "#a6c838", "#35c759"];
  var CN_BAND_COLOURS = ["#35c759", "#a6c838", "#ffb224", "#ff7a29", "#ff4040"];

  function cnZoneIndex(pct, edges) {
    var i = 0;
    while (i < edges.length && pct > edges[i]) i += 1;
    return i;
  }

  function cnPolar(cx, cy, r, angleDeg) {
    var a = angleDeg * Math.PI / 180;
    return [cx + r * Math.cos(a), cy - r * Math.sin(a)];
  }

  function cnArcPath(cx, cy, r, a0, a1) {
    var p0 = cnPolar(cx, cy, r, a0), p1 = cnPolar(cx, cy, r, a1);
    var large = a0 - a1 > 180 ? 1 : 0;
    return "M " + p0[0].toFixed(2) + " " + p0[1].toFixed(2) +
      " A " + r + " " + r + " 0 " + large + " 1 " +
      p1[0].toFixed(2) + " " + p1[1].toFixed(2);
  }

  function cnGaugeSVG(pct, edges, words) {
    var cx = 118, cy = 112, r = 80, i, a0, a1, lp;
    var zone = cnZoneIndex(pct, edges);
    var zones = "", labels = "";
    for (i = 0; i < words.length; i += 1) {
      var lo = i === 0 ? 0 : edges[i - 1];
      var hi = i === words.length - 1 ? 100 : edges[i];
      a0 = 180 - lo * 1.8; a1 = 180 - hi * 1.8;
      zones += '<path class="cn-zone" data-zone="' + i + '" d="' +
        cnArcPath(cx, cy, r, a0, a1) + '" fill="none" stroke="' +
        CN_ZONE_COLOURS[i] + '" stroke-width="17" opacity="' +
        (i === zone ? "1" : "0.35") + '"/>';
      lp = cnPolar(cx, cy, 99, 180 - (lo + hi) / 2 * 1.8);
      labels += '<text class="cn-zone-word" x="' + lp[0].toFixed(1) +
        '" y="' + (lp[1] - 2).toFixed(1) +
        '" text-anchor="middle" font-size="9.5" fill="' +
        (i === zone ? "#e9f2fd" : "#5f7392") + '">' + words[i] + "</text>";
    }
    var angle = 180 - Math.max(0, Math.min(100, pct)) * 1.8;
    var tp = cnPolar(cx, cy, 58, angle), bp = cnPolar(cx, cy, -13, angle);
    return '<svg viewBox="0 0 236 128" role="img" aria-label="' +
      'Lines clear gauge: ' + pct + '%">' + zones + labels +
      '<line x1="' + bp[0].toFixed(1) + '" y1="' + bp[1].toFixed(1) +
      '" x2="' + tp[0].toFixed(1) + '" y2="' + tp[1].toFixed(1) +
      '" stroke="#e9f2fd" stroke-width="3.5" stroke-linecap="round"/>' +
      '<circle cx="' + cx + '" cy="' + cy + '" r="7" fill="#0d1628" stroke="#e9f2fd" stroke-width="2.5"/>' +
      "</svg>";
  }

  // A segmented scale for a publisher's air-quality classes; the
  // station's own class is lit, the rest dimmed. The class words
  // are the publisher's (in our rendering where the artefact says
  // so); the segments come from the artefact's band count.
  function cnBandScaleSVG(bandIndex, bandCount) {
    if (bandIndex === null || bandIndex === undefined || !bandCount) {
      return "";
    }
    var segs = "";
    var w = 100 / bandCount;
    for (var i = 0; i < bandCount; i += 1) {
      var ci = bandCount === 1 ? 0 :
        Math.round(i * (CN_BAND_COLOURS.length - 1) / (bandCount - 1));
      segs += '<rect x="' + (i * w).toFixed(1) + '" y="0" width="' +
        (w - 2).toFixed(1) + '" height="12" rx="2" fill="' +
        CN_BAND_COLOURS[ci] + '" opacity="' +
        (i === bandIndex ? "1" : "0.3") + '"/>';
    }
    return '<svg viewBox="0 0 100 14" class="cn-bandscale" role="img" ' +
      'aria-label="Air quality class scale">' + segs + "</svg>";
  }

  function cnAgeWords(minutes) {
    if (minutes === null || minutes === undefined) return null;
    if (minutes < 1) return "under a minute old";
    if (minutes === 1) return "1 minute old";
    if (minutes < 60) return minutes + " minutes old";
    var h = Math.floor(minutes / 60), m = minutes % 60;
    return h + (h === 1 ? " hour" : " hours") +
      (m ? " " + m + " minutes" : "") + " old";
  }

  /* CN-PURE-END */

  function panelShell(title, panel) {
    var box = el("div", "cn-panel");
    box.appendChild(el("h3", "cellbox", title));
    if (panel.status !== "ok") {
      box.appendChild(el("p", "cn-unavailable cellbox",
        "Not available right now"));
      if (panel.reason) {
        box.appendChild(el("p", "cn-reason cellbox", panel.reason));
      }
      return box;
    }
    if (panel.updated_utc) {
      box.appendChild(el("p", "cn-source-line cellbox",
        "Fetched " + fmtStamp(panel.updated_utc) +
        " \u00b7 source: " + panel.source));
    }
    return box;
  }

  function attributionLine(panel) {
    if (panel && panel.attribution) {
      return el("p", "cn-attribution cellbox", panel.attribution);
    }
    return null;
  }

  function observationLines(card, cam) {
    var obs = cam.observation;
    if (!obs) return;
    var line = el("p", "cn-note cellbox", "");
    if (obs.state !== "ok") {
      line.textContent = "Camera reading: " + obs.text;
      card.appendChild(line);
      return;
    }
    var m = obs.measured || {};
    line.textContent = "What the frame measures: " + obs.band + ". " + obs.text;
    card.appendChild(line);
    var nums = el("p", "cn-note cellbox", "");
    nums.textContent = "Brightness " + m.brightness + "/255, contrast " +
      m.contrast + ", edge detail " + m.edge_detail + ", colour " + m.colour +
      (obs.baseline
        ? " (this camera's own daytime median: brightness " +
          obs.baseline.brightness + ", edge " + obs.baseline.edge_detail + ")"
        : "") + ". Read at " + fmtTime(obs.checked_utc) + ".";
    card.appendChild(nums);
  }

  function renderCameras(panel, data, body) {
    var box = panelShell("Cameras \u2014 the nearest traffic cameras",
      panel);
    if (panel.status === "ok") {
      var place = (data.featured_place || {}).name || "the city centre";
      box.appendChild(el("p", "cn-count cellbox",
        "Showing the " + panel.cameras.length + " nearest of " +
        panel.cameras_total + " published cameras to " + place + "."));
      var list = el("div", "cn-cams");
      panel.cameras.forEach(function (cam) {
        var card = el("figure", "cn-cam");
        var img = document.createElement("img");
        img.src = cam.image_url;
        img.alt = cam.name + " \u2014 traffic camera still";
        img.loading = "lazy";
        card.appendChild(img);
        var cap = el("figcaption", "cn-cam-cap");
        cap.appendChild(el("span", "cellbox", cam.name));
        var when = cam.image_last_modified_utc
          ? "Image from " + fmtTime(cam.image_last_modified_utc)
          : "Image time not reported";
        var age = cnAgeWords(cam.image_age_minutes_at_build);
        cap.appendChild(el("span", "cellbox",
          cam.distance_km + " km from " + place + " \u00b7 " + when +
          (age ? " (" + age + " when this board was built)" : "")));
        card.appendChild(cap);
        observationLines(card, cam);
        list.appendChild(card);
      });
      box.appendChild(list);
      box.appendChild(el("p", "cn-note cellbox",
        "What a still can and cannot tell you: a camera frame shows darkness, " +
        "brightness, colour and how much edge detail survives. That is enough " +
        "to say a camera is darker or flatter than its own normal, which is " +
        "what rain, spray, fog and low cloud do to a picture. It is not enough " +
        "to say for certain that it is raining, and it cannot measure " +
        "temperature, wind or how much has fallen. Those stay with the official " +
        "station readings."));
      if (panel.note) {
        box.appendChild(el("p", "cn-note cellbox", panel.note));
      }
      var attr = attributionLine(panel);
      if (attr) box.appendChild(attr);
    }
    body.appendChild(box);
  }

  function renderRoads(panel, body) {
    var box = panelShell("Roads \u2014 current situations", panel);
    if (panel.status === "ok") {
      box.appendChild(el("p", "cn-count cellbox", panel.summary));
      (panel.items || []).forEach(function (item) {
        var card = el("div", "cn-item");
        var head = el("p", "cn-row cellbox");
        head.appendChild(el("strong", null, item.heading));
        card.appendChild(head);
        if (item.text) {
          card.appendChild(el("p", "cn-note cellbox", item.text));
        }
        if (item.meta) {
          card.appendChild(el("p", "cn-note cellbox", item.meta));
        }
        box.appendChild(card);
      });
      if (panel.items_total > (panel.items || []).length) {
        box.appendChild(el("p", "cn-note cellbox",
          "Plus " + (panel.items_total - panel.items.length) +
          " more in the publisher's feed."));
      }
      if (panel.count_note) {
        box.appendChild(el("p", "cn-note cellbox", panel.count_note));
      }
      var attr = attributionLine(panel);
      if (attr) box.appendChild(attr);
    }
    body.appendChild(box);
  }

  function renderNetwork(panel, brackets, body) {
    var box = panelShell("The network \u2014 the publisher's service alerts",
      panel);
    if (panel.status === "ok") {
      var g = panel.gauge;
      var words = (brackets && brackets.zone_words) ||
        ["Very few", "Few", "About half", "Most", "Nearly all"];
      var edges = (brackets && brackets.edges) || [20, 40, 60, 80];
      var top = el("div", "cn-top");
      var gauge = el("div", "cn-gauge");
      gauge.innerHTML = cnGaugeSVG(g.share_good_pct, edges, words);
      top.appendChild(gauge);
      var gtext = el("div", "cn-gauge-text");
      gtext.appendChild(el("p", "cn-big cellbox",
        words[cnZoneIndex(g.share_good_pct, edges)]));
      gtext.appendChild(el("p", "cn-value cellbox",
        g.share_good_pct + "% \u2014 " + g.lines_good + " of " +
        g.lines_total + " lines at \u201c" + g.good_word + "\u201d"));
      gtext.appendChild(el("p", "cn-note cellbox", g.method));
      top.appendChild(gtext);
      box.appendChild(top);
      (panel.lines || []).forEach(function (line) {
        var row = el("p", "cn-row cellbox");
        row.appendChild(el("strong", null, line.name + ": "));
        row.appendChild(el("span", null, line.statuses.join("; ")));
        box.appendChild(row);
        (line.reasons || []).forEach(function (reason) {
          box.appendChild(el("p", "cn-note cellbox",
            line.name + " \u2014 " + reason));
        });
      });
      (panel.network_wide || []).forEach(function (note) {
        var text = note.header || note.description;
        if (text) {
          box.appendChild(el("p", "cn-note cellbox",
            "Network-wide: " + text));
        }
      });
      if (panel.other_routes_alerts) {
        box.appendChild(el("p", "cn-note cellbox",
          panel.other_routes_alerts + " further active alerts name " +
          "routes outside the lines listed here."));
      }
      var extra = panel.extra_counts || {};
      Object.keys(extra).forEach(function (label) {
        box.appendChild(el("p", "cn-note cellbox",
          label + ": " + extra[label]));
      });
      var attr = attributionLine(panel);
      if (attr) box.appendChild(attr);
    }
    body.appendChild(box);
  }

  function renderAir(panel, body) {
    var box = panelShell("The air \u2014 measured, not forecast", panel);
    if (panel.status === "ok") {
      (panel.stations || []).forEach(function (st) {
        var card = el("div", "cn-station");
        if (st.status !== "ok") {
          card.appendChild(el("p", "cn-row cellbox",
            (st.site_name || "Station") + ": not available"));
          if (st.reason) {
            card.appendChild(el("p", "cn-reason cellbox", st.reason));
          }
          box.appendChild(card);
          return;
        }
        var head = el("p", "cn-row cellbox");
        head.appendChild(el("strong", null, st.site_name + " "));
        head.appendChild(el("span", null,
          "(" + st.role + ") \u00b7 latest hour ending " +
          fmtTime(st.latest_hour_utc) +
          (st.provisional ? " \u00b7 provisional measurements" : "")));
        card.appendChild(head);
        if (st.band) {
          var top = el("div", "cn-top");
          var scale = el("div", "cn-bandscale-wrap");
          scale.innerHTML = cnBandScaleSVG(st.band_index, st.band_count);
          top.appendChild(scale);
          var gtext = el("div", "cn-gauge-text");
          gtext.appendChild(el("p", "cn-big cellbox", st.band));
          if (st.index_text) {
            gtext.appendChild(el("p", "cn-value cellbox", st.index_text));
          }
          top.appendChild(gtext);
          card.appendChild(top);
        } else if (st.index_note) {
          card.appendChild(el("p", "cn-note cellbox", st.index_note));
        }
        (st.pollutants || []).forEach(function (p) {
          var row = el("p", "cn-row cellbox");
          row.appendChild(el("strong", null, p.name + ": "));
          row.appendChild(el("span", null,
            p.value + " " + p.unit + " \u00b7 " +
            String(p.basis).toLowerCase() +
            (p.index !== null && p.index !== undefined
              ? " \u00b7 index " + p.index : "") +
            (p.time_utc ? " \u00b7 hour ending " + fmtTime(p.time_utc)
              : "")));
          card.appendChild(row);
        });
        box.appendChild(card);
      });
      if (panel.method) {
        box.appendChild(el("p", "cn-note cellbox", panel.method));
      }
      var attr = attributionLine(panel);
      if (attr) box.appendChild(attr);
    }
    body.appendChild(box);
  }

  function renderAccessibility(panel, body) {
    var box = panelShell("Accessibility \u2014 lifts and escalators",
      panel);
    if (panel.status === "ok") {
      box.appendChild(el("p", "cn-count cellbox",
        panel.count + (panel.count === 1
          ? " current outage published."
          : " current outages published.")));
      (panel.items || []).forEach(function (item) {
        var row = el("p", "cn-row cellbox");
        row.appendChild(el("strong", null,
          item.station + (item.equipment ? " \u00b7 " + item.equipment : "")
          + ": "));
        row.appendChild(el("span", null, item.text));
        box.appendChild(row);
      });
      if (panel.note) {
        box.appendChild(el("p", "cn-note cellbox", panel.note));
      }
      var attr = attributionLine(panel);
      if (attr) box.appendChild(attr);
    }
    body.appendChild(box);
  }

  function renderBikes(panel, data, body) {
    var box = panelShell("Bike share \u2014 the docks", panel);
    if (panel.status === "ok") {
      var place = (data.featured_place || {}).name || "the city centre";
      box.appendChild(el("p", "cn-count cellbox",
        panel.bikes_available + " bikes available now across " +
        panel.stations + " docking stations" +
        (panel.ebikes_available !== null &&
         panel.ebikes_available !== undefined
          ? ", including " + panel.ebikes_available + " e-bikes" : "") +
        (panel.spaces_free !== null && panel.spaces_free !== undefined
          ? "; " + panel.spaces_free + " docks free" : "") + "."));
      (panel.nearest || []).forEach(function (b) {
        var row = el("p", "cn-row cellbox");
        row.appendChild(el("strong", null, b.name + ": "));
        row.appendChild(el("span", null,
          b.bikes + " bikes" +
          (b.ebikes !== null && b.ebikes !== undefined
            ? ", " + b.ebikes + " of them e-bikes" : "") +
          (b.spaces !== null && b.spaces !== undefined
            ? ", " + b.spaces + " docks free" : "") +
          " \u00b7 " + b.distance_km + " km from " + place));
        box.appendChild(row);
      });
      if (panel.count_note) {
        box.appendChild(el("p", "cn-note cellbox", panel.count_note));
      }
      var attr = attributionLine(panel);
      if (attr) box.appendChild(attr);
    }
    body.appendChild(box);
  }

  function renderCrowding(panel, body) {
    var box = panelShell("Crowding", panel);
    if (panel.status === "ok" && panel.note) {
      box.appendChild(el("p", "cn-note cellbox", panel.note));
      var attr = attributionLine(panel);
      if (attr) box.appendChild(attr);
    }
    body.appendChild(box);
  }

  function renderCity(slug, data) {
    var status = document.getElementById(slug + "-status");
    var body = document.getElementById(slug + "-body");
    if (!body) return;
    body.innerHTML = "";

    (data.standing_lines || []).forEach(function (line) {
      body.appendChild(el("p", "cn-standing cellbox", line));
    });

    var panels = data.panels || {};
    var brackets = (data.gauge_brackets || {}).network_share_good_pct;
    renderCameras(panels.cameras || {}, data, body);
    renderRoads(panels.roads || {}, body);
    renderNetwork(panels.network || {}, brackets, body);
    renderAir(panels.air || {}, body);
    renderAccessibility(panels.accessibility || {}, body);
    renderBikes(panels.bikes || {}, data, body);
    renderCrowding(panels.crowding || {}, body);

    if (status) {
      if (data.status === "ok") {
        status.textContent = "Updated " + fmtStamp(data.generated_utc) + ".";
        status.classList.remove("error");
      } else if (data.status === "partial") {
        status.textContent = "Updated " + fmtStamp(data.generated_utc) +
          " \u2014 some panels could not be built; each one says why, " +
          "and nothing stale is shown in their place.";
        status.classList.remove("error");
      } else {
        status.textContent = "The " + data.city_name +
          " board could not be built from the latest data. " +
          "Nothing stale is shown in its place.";
        status.classList.add("error");
      }
    }
  }

  function loadCity(slug) {
    var status = document.getElementById(slug + "-status");
    if (!document.getElementById(slug + "-body")) return;
    fetch("data/" + slug + ".json", { cache: "no-cache" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (data) {
        renderCity(slug, data);
        if (window.XieCastLive) {
          window.XieCastLive.registerArtefact({
            id: "city-" + slug, lane: "slow",
            url: "data/" + slug + ".json",
            render: function (fresh) { renderCity(slug, fresh); },
            data: data
          });
        }
      })
      .catch(function () {
        if (status) {
          status.textContent = "City data could not be loaded.";
          status.classList.add("error");
        }
      });
  }

  document.addEventListener("DOMContentLoaded", function () {
    CITIES.forEach(loadCity);
  });
})();

/* ---------------- The Crypto Board ----------------
 *
 * Renders the crypto artefact — data/crypto/manifest.json plus
 * its universe coin shards (data/crypto/coins-N.json), split for
 * the push route's size limits and reassembled by the loader:
 * the full CoinGecko universe as a
 * credited snapshot — BTC/ETH spotlight, the global market
 * figures, every token the markets endpoint returns (searchable,
 * paginated, each row carrying its own 7-day sparkline and
 * opening a per-token chart view), the Layer 0 cross-market
 * legs (Treasury par yield curve rates; ECB fixings with their
 * source line and caveat; gold absent with its reason — no
 * dollar index of any kind), and the indicator layer in the
 * only states the frozen spec allows at launch: everything
 * DISPLAY-ONLY or BUILDING, no values and no probabilities
 * before the forward journal can back them, claims showing
 * their settled counts against their frozen floors. The
 * verbatim credit "Data provided by CoinGecko" prints with
 * its link, and the artefact's snapshot honesty line prints
 * verbatim. An "unavailable" artefact renders its reason and
 * no figures.
 */
(function () {
  "use strict";

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  var CB = { data: null, query: "", page: 1, perPage: 50, selected: null,
             selectedId: null, universeState: "loading" };
  var tableRows = {};

  document.addEventListener("xie-price", function (ev) {
    var d = ev.detail || {};
    var nodes = tableRows[d.symbol];
    if (!nodes) return;
    nodes.forEach(function (n) {
      n.price.textContent = fmtPrice(d.price);
      if (d.change !== null && d.change !== undefined) {
        n.pct.textContent = fmtPct(d.change);
        n.pct.className = pctClass(d.change);
      }
    });
  });

  function fmtStamp(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString("en-GB", {
      day: "numeric", month: "long", timeZone: "UTC"
    }) + ", " + d.toLocaleTimeString("en-GB", {
      hour: "2-digit", minute: "2-digit", timeZone: "UTC"
    }) + " UTC";
  }

  function fmtPrice(v) {
    if (v === null || v === undefined) return "\u2014";
    if (v >= 1) {
      return "$" + Number(v).toLocaleString("en-GB", {
        minimumFractionDigits: 2, maximumFractionDigits: 2
      });
    }
    if (v === 0) return "$0";
    return "$" + String(Number(Number(v).toPrecision(4)));
  }

  function fmtPct(v) {
    if (v === null || v === undefined) return "\u2014";
    return (v >= 0 ? "+" : "") + Number(v).toFixed(2) + "%";
  }

  function pctClass(v) {
    if (v === null || v === undefined) return "cb-flat";
    return v > 0 ? "cb-up" : (v < 0 ? "cb-down" : "cb-flat");
  }

  function fmtCap(v) {
    if (v === null || v === undefined) return "\u2014";
    var a = Math.abs(v);
    if (a >= 1e12) return "$" + (v / 1e12).toFixed(2) + "T";
    if (a >= 1e9) return "$" + (v / 1e9).toFixed(2) + "B";
    if (a >= 1e6) return "$" + (v / 1e6).toFixed(2) + "M";
    if (a >= 1e3) return "$" + (v / 1e3).toFixed(1) + "K";
    return "$" + String(Math.round(v));
  }

  function fmtInt(v) {
    if (v === null || v === undefined) return "\u2014";
    return Number(v).toLocaleString("en-GB");
  }

  var SVGNS = "http://www.w3.org/2000/svg";

  // An SVG chart from the artefact's own series. The small row chart stays
  // quiet; the token page gets a grid, an area, a baseline, an SMA and a
  // last-price marker. A line is never invented when there are too few points.
  var sparkSeq = 0;

  function shortPrice(v) {
    if (v >= 1000) return "$" + Math.round(v).toLocaleString();
    if (v >= 1) return "$" + Number(v).toFixed(2);
    return "$" + String(Number(Number(v).toPrecision(3)));
  }

  function movingAverage(points, n) {
    var out = [];
    for (var i = 0; i < points.length; i++) {
      if (i < n - 1) { out.push(null); continue; }
      var total = 0;
      for (var j = i - n + 1; j <= i; j++) total += points[j];
      out.push(total / n);
    }
    return out;
  }

  function sparkSvg(points, width, height, className) {
    var wrap = el("span", className || "cb-spark");
    if (!points || points.length < 2) {
      wrap.textContent = "No chart published";
      return wrap;
    }
    var big = className === "cb-spark-big";
    var min = Math.min.apply(null, points);
    var max = Math.max.apply(null, points);
    var span = max - min;
    var pad = span === 0 ? Math.abs(max) * 0.01 || 1 : span * 0.08;
    min -= pad; max += pad; span = max - min;
    var step = width / (points.length - 1);
    var up = points[points.length - 1] >= points[0];
    var color = up ? "#4ade80" : "#f87171";
    function yFor(v) { return (height - ((v - min) / span) * height); }
    var pts = points.map(function (v, i) {
      return (i * step).toFixed(1) + "," + yFor(v).toFixed(1);
    }).join(" ");

    var svg = document.createElementNS(SVGNS, "svg");
    svg.setAttribute("viewBox", "0 0 " + width + " " + height);
    svg.setAttribute("class", "cb-spark-svg");
    svg.setAttribute("preserveAspectRatio", "none");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "7-day range " + shortPrice(min + pad) +
      " to " + shortPrice(max - pad));

    if (big) {
      var defs = document.createElementNS(SVGNS, "defs");
      var grad = document.createElementNS(SVGNS, "linearGradient");
      var gid = "sparkGrad" + (++sparkSeq);
      grad.setAttribute("id", gid);
      grad.setAttribute("x1", "0"); grad.setAttribute("y1", "0");
      grad.setAttribute("x2", "0"); grad.setAttribute("y2", "1");
      var stop1 = document.createElementNS(SVGNS, "stop");
      stop1.setAttribute("offset", "0"); stop1.setAttribute("stop-color", color);
      stop1.setAttribute("stop-opacity", "0.28");
      var stop2 = document.createElementNS(SVGNS, "stop");
      stop2.setAttribute("offset", "1"); stop2.setAttribute("stop-color", color);
      stop2.setAttribute("stop-opacity", "0");
      grad.appendChild(stop1); grad.appendChild(stop2); defs.appendChild(grad);
      svg.appendChild(defs);

      for (var gy = 1; gy < 4; gy++) {
        var gl = document.createElementNS(SVGNS, "line");
        gl.setAttribute("x1", "0"); gl.setAttribute("x2", String(width));
        gl.setAttribute("y1", (height * gy / 4).toFixed(1));
        gl.setAttribute("y2", (height * gy / 4).toFixed(1));
        gl.setAttribute("class", "cb-grid");
        svg.appendChild(gl);
      }
      for (var gx = 1; gx < 6; gx++) {
        var gv = document.createElementNS(SVGNS, "line");
        gv.setAttribute("x1", (width * gx / 6).toFixed(1));
        gv.setAttribute("x2", (width * gx / 6).toFixed(1));
        gv.setAttribute("y1", "0"); gv.setAttribute("y2", String(height));
        gv.setAttribute("class", "cb-grid");
        svg.appendChild(gv);
      }
      var baseY = yFor(points[0]).toFixed(1);
      var base = document.createElementNS(SVGNS, "line");
      base.setAttribute("x1", "0"); base.setAttribute("x2", String(width));
      base.setAttribute("y1", baseY); base.setAttribute("y2", baseY);
      base.setAttribute("class", "cb-baseline");
      svg.appendChild(base);

      var area = document.createElementNS(SVGNS, "path");
      area.setAttribute("d", "M0," + height + " L" + pts.split(" ").join(" L") +
        " L" + width + "," + height + " Z");
      area.setAttribute("fill", "url(#" + gid + ")");
      area.setAttribute("class", "cb-area");
      svg.appendChild(area);
    }

    var line = document.createElementNS(SVGNS, "polyline");
    line.setAttribute("points", pts);
    line.setAttribute("fill", "none");
    line.setAttribute("stroke-width", "1.6");
    line.setAttribute("vector-effect", "non-scaling-stroke");
    line.setAttribute("class", up ? "cb-line-up" : "cb-line-down");
    svg.appendChild(line);

    if (big && points.length >= 5) {
      var avg = movingAverage(points, 5);
      var smaPts = [];
      for (var i = 0; i < avg.length; i++) {
        if (avg[i] === null) continue;
        smaPts.push((i * step).toFixed(1) + "," + yFor(avg[i]).toFixed(1));
      }
      if (smaPts.length > 1) {
        var sma = document.createElementNS(SVGNS, "polyline");
        sma.setAttribute("points", smaPts.join(" "));
        sma.setAttribute("class", "cb-sma");
        svg.appendChild(sma);
      }
    }

    var lastX = width, lastY = yFor(points[points.length - 1]);
    var dot = document.createElementNS(SVGNS, "circle");
    dot.setAttribute("cx", String(lastX));
    dot.setAttribute("cy", lastY.toFixed(1));
    dot.setAttribute("r", big ? "3.4" : "2");
    dot.setAttribute("fill", color);
    dot.setAttribute("class", "cb-last");
    svg.appendChild(dot);

    if (big) {
      var hi = document.createElementNS(SVGNS, "text");
      hi.setAttribute("x", String(width - 2)); hi.setAttribute("y", "11");
      hi.setAttribute("text-anchor", "end"); hi.setAttribute("class", "cb-axis");
      hi.textContent = shortPrice(max - pad);
      svg.appendChild(hi);
      var lo = document.createElementNS(SVGNS, "text");
      lo.setAttribute("x", String(width - 2)); lo.setAttribute("y", String(height - 2));
      lo.setAttribute("text-anchor", "end"); lo.setAttribute("class", "cb-axis");
      lo.textContent = shortPrice(min + pad);
      svg.appendChild(lo);
    }

    wrap.appendChild(svg);
    return wrap;
  }

  function indicatorStats(points) {
    if (!points || points.length < 3) return null;
    var sma = movingAverage(points, 7);
    var sma7 = sma[sma.length - 1];
    var gains = 0, losses = 0, n = Math.min(14, points.length - 1);
    for (var i = points.length - n; i < points.length; i++) {
      var d = points[i] - points[i - 1];
      if (d >= 0) gains += d; else losses -= d;
    }
    var rsi = losses === 0 ? 100 : 100 - 100 / (1 + (gains / n) / (losses / n));
    var rets = [];
    for (var j = 1; j < points.length; j++) {
      if (points[j - 1] > 0 && points[j] > 0) {
        rets.push(Math.log(points[j] / points[j - 1]));
      }
    }
    var mean = rets.reduce(function (a, b) { return a + b; }, 0) / rets.length;
    var variance = rets.reduce(function (a, b) { return a + (b - mean) * (b - mean); }, 0) / rets.length;
    var vol = Math.sqrt(variance) * Math.sqrt(365 * 4) * 100;
    return {
      sma: sma7,
      rsi: rsi,
      vol: vol,
      momentum: (points[points.length - 1] / points[0] - 1) * 100
    };
  }

  function statBox(label, value, sub) {
    var box = el("div", "cb-stat");
    box.appendChild(el("p", "cb-stat-label cellbox", label));
    box.appendChild(el("p", "cb-stat-value cellbox", value));
    if (sub) box.appendChild(el("p", "cb-stat-sub cellbox", sub));
    return box;
  }

  /* Plain-language explainers, written once per concept and
   * attached wherever the concept is rendered (the same key is
   * reused across the spotlight, the table and the token view —
   * never rewritten per token). Beginner view shows them;
   * Professional view hides them by CSS class on the section.
   * Same artefact, same numbers either way. */
  var EXPLAIN = {
    price: ["Price",
      "The token's latest price in US dollars as CoinGecko published it at the snapshot time — not a live quote. Crypto trades around the clock, so any printed price is already history; that is why every figure here carries its fetch time."],
    change: ["24h and 7d change",
      "How much the price moved over the last 24 hours and the last 7 days, as a percentage of where it started. A percentage says nothing about what happens next — the biggest movers are often the riskiest tokens on the board."],
    market_cap: ["Market cap",
      "Price multiplied by the supply in circulation: a rough size measure, not money invested, and not an amount anyone could actually sell for. A thin token can show a large market cap that no real order could exit at."],
    volume: ["24h volume",
      "The dollar value of trading in the token over the last 24 hours across the exchanges CoinGecko tracks. Low volume means a small order can move the price a long way."],
    total_market: ["Total market cap",
      "Every tracked token's market cap added together, as CoinGecko publishes it. It counts tokens at their last traded prices, including many that barely trade at all."],
    dominance: ["Dominance",
      "One coin's share of the whole market's total market cap. Bitcoin dominance rising means money is concentrating in Bitcoin relative to everything else — a mood measure for the market, not a signal by itself."],
    rank: ["Rank",
      "Position by market cap in CoinGecko's list at the snapshot. Rank orders size only; it is not a quality score and not a recommendation."],
    sparkline: ["The 7-day chart",
      "CoinGecko's sparkline: the token's price sampled hourly over the last 7 days, drawn here at 6-hour steps. It is a picture of the recent path, not a forecast — and for thin tokens a single trade can spike it."],
    yields: ["Treasury yields — 'par yield curve rates'",
      "A yield is the annual return a US government bond pays for its price. The Treasury publishes a daily par yield curve: the rates at which new bonds would be issued at face value. The 2-year rate mostly tracks expected central-bank policy; the 10-year adds growth and inflation expectations. Crypto trades against these rates — when safe yields are high, risky assets must compete harder for money."],
    spread: ["The spread (10y minus 2y)",
      "The gap between the 10-year and 2-year yields, in basis points (100 bp = 1%). A negative spread — an 'inverted curve' — has often preceded recessions; a widening one can mean growth expectations, or inflation worries. It is context, not a crypto signal."],
    direction30: ["30-day direction",
      "Whether each yield is higher, lower or flat (within \u00b15 basis points) compared with about 30 days earlier, on the Treasury's own published rows. Deliberately coarse — daily noise is not a trend."],
    fixings: ["ECB reference rates ('fixings')",
      "Once each working day, around 16:00 CET, the European Central Bank publishes reference exchange rates for the euro, gathered from the market at that moment. They are reference points, not prices anyone can trade at, and they do not move between publications. XieCast shows the euro's rates unmodified, exactly as the ECB published them."],
    cross: ["A calculated cross",
      "GBP/USD is not an ECB fixing. It is worked out from two fixings that are — the euro's rates against sterling and against the dollar — and it is labelled as XieCast's calculation wherever it appears, never as an ECB figure."],
    gold_absent: ["Why gold is not shown",
      "Gold belongs in this picture, but XieCast only displays data whose licence it has verified for this exact use. The candidate source's rights check for this dataset has not been completed, so the leg stays empty — with the reason printed — rather than show a number we are not cleared to republish."],
    mood: ["The Mood gauge",
      "A planned dial summarising several measures of Bitcoin's behaviour into one reading. It publishes no value until its recipe has at least 300 of our own journalled daily observations behind it — a gauge built on a fortnight of data would be decoration, not measurement."],
    indicators: ["Indicators — display-only at launch",
      "Each indicator is a fixed recipe over Bitcoin's own price history: trend position, momentum, realised volatility. At launch they are shown as descriptions only. No values print until the scored journal holds enough settled history to say whether a recipe has actually been worth anything."],
    claims: ["Scored claims, settled counts and floors",
      "A claim is a promise XieCast makes in advance, in writing, with its method frozen. 'Settled' counts the dated predictions that have reached their settlement date and been graded against the record. Nothing is claimed — no accuracy figure, no probability — until a claim passes its frozen floor of settled evidence: 180 settled daily issues for the volatility claims, 100 settled independent events for direction claims. 'Backtest-gated' means past data may be used to reject a claim, never to launch it."],
    journal: ["The hash-chained journal",
      "Every price capture XieCast seals is written into a journal in which each entry contains a fingerprint (a hash) of the entry before it. Change any old entry and the chain stops verifying — so the record our future scores rest on cannot be quietly rewritten."],
    lockprep: ["Locked calls and flat bands",
      "A locked call is a dated, written prediction sealed before its outcome window opens. 'Flat' is a real call, not a dodge: it wins only if the settlement close lands inside the band declared in advance (\u00b12.5% for Bitcoin, \u00b13.5% for Ethereum). The method, the bands and the dates were all frozen before the first lock."],
    snapshot: ["Snapshot, not a live feed",
      "This board is built from one fetch at the time shown. Prices move every second; a snapshot is honest about being a photograph, and this board never presents one as current more than 24 hours after it was taken."]
  };

  var EXPLAIN_IND = {
    T1: "Where the price sits versus its own 200-day average. Above is usually called an uptrend, below a downtrend. One line, no magic: it lags, and it whipsaws in sideways markets.",
    T2: "The gap between the 50-day and 200-day averages, as a percentage. It widens in strong trends and narrows as they tire.",
    M1: "The price change over the last 7 days — the simplest momentum reading there is.",
    M2: "The same, over 30 days: slower, and less twitchy.",
    V1: "How much the price actually moved, day to day, over the last 30 days (the annualised standard deviation of daily moves). High realised volatility means recent days were wild. It describes the recent past only.",
    V2: "The same measure over 90 days — the slower weather, not the daily storm.",
    V3: "The widest high-to-low swing inside a single day over the last 14 days. Big daily ranges mean traders are being caught out in both directions."
  };

  function explain(key) {
    var pair = EXPLAIN[key];
    if (!pair) return null;
    var box = document.createElement("details");
    box.className = "cb-explainer";
    var sum = el("summary", null, "Plain words: " + pair[0]);
    box.appendChild(sum);
    box.appendChild(el("p", null, pair[1]));
    return box;
  }

  function explainGroup(keys) {
    var wrap = el("div", "cb-explainers");
    keys.forEach(function (k) {
      var e = explain(k);
      if (e) wrap.appendChild(e);
    });
    return wrap;
  }

  function spotlightCard(c) {
    var card = el("article", "cb-spot");
    card.appendChild(el("p", "cb-spot-name cellbox",
      c.name + " (" + c.symbol + ") \u00b7 rank " + c.rank));
    card.appendChild(el("p", "cb-spot-price cellbox", fmtPrice(c.price_usd)));
    var ch = el("p", "cb-spot-changes cellbox");
    var s24 = el("span", pctClass(c.change_24h_pct),
      "24h " + fmtPct(c.change_24h_pct));
    var s7 = el("span", pctClass(c.change_7d_pct),
      "7d " + fmtPct(c.change_7d_pct));
    ch.appendChild(s24);
    ch.appendChild(document.createTextNode("  \u00b7  "));
    ch.appendChild(s7);
    card.appendChild(ch);
    card.appendChild(el("p", "cb-spot-sub cellbox",
      "Market cap " + fmtCap(c.market_cap_usd) +
      " \u00b7 24h volume " + fmtCap(c.volume_24h_usd)));
    if (c.last_updated) {
      card.appendChild(el("p", "cb-spot-sub cellbox",
        "Source's own last update: " + fmtStamp(c.last_updated)));
    }
    return card;
  }

  function globalStrip(g) {
    var wrap = el("div", "cb-global");
    wrap.appendChild(el("h3", "cellbox", "The whole market"));
    if (!g || g.status !== "ok") {
      wrap.appendChild(el("p", "cb-unavailable cellbox",
        "Not available right now"));
      if (g && g.reason) {
        wrap.appendChild(el("p", "cb-reason cellbox", g.reason));
      }
      return wrap;
    }
    var grid = el("div", "cb-stats");
    grid.appendChild(statBox("Total market cap",
      fmtCap(g.total_market_cap_usd),
      "24h change " + fmtPct(g.market_cap_change_24h_pct)));
    grid.appendChild(statBox("24h volume", fmtCap(g.total_volume_24h_usd)));
    grid.appendChild(statBox("Bitcoin dominance",
      Number(g.btc_dominance_pct).toFixed(1) + "%"));
    grid.appendChild(statBox("Ethereum dominance",
      g.eth_dominance_pct === null || g.eth_dominance_pct === undefined
        ? "\u2014" : Number(g.eth_dominance_pct).toFixed(1) + "%"));
    grid.appendChild(statBox("Active cryptocurrencies",
      fmtInt(g.active_cryptocurrencies)));
    wrap.appendChild(grid);
    wrap.appendChild(explainGroup(["total_market", "dominance"]));
    return wrap;
  }

  function legBox(title) {
    var box = el("article", "cb-leg");
    box.appendChild(el("p", "cb-leg-title cellbox", title));
    return box;
  }

  function layer0Panel(l0) {
    var wrap = el("div", "cb-layer0");
    wrap.appendChild(el("h3", "cellbox",
      "The cross-market picture \u2014 Layer 0"));
    if (l0.note) wrap.appendChild(el("p", "cb-note cellbox", l0.note));
    var grid = el("div", "cb-legs");

    var btc = legBox("Bitcoin");
    if (l0.btc && l0.btc.status === "ok") {
      btc.appendChild(el("p", "cb-leg-big cellbox",
        fmtPrice(l0.btc.price_usd)));
      btc.appendChild(el("p", "cb-leg-line cellbox",
        "24h " + fmtPct(l0.btc.change_24h_pct) +
        " \u00b7 7d " + fmtPct(l0.btc.change_7d_pct)));
    } else {
      btc.appendChild(el("p", "cb-unavailable cellbox",
        "Not available right now"));
    }
    if (l0.btc && l0.btc.regime_line) {
      btc.appendChild(el("p", "cb-leg-note cellbox",
        "200-day regime line: record building. " +
        l0.btc.regime_line.note));
    }
    grid.appendChild(btc);

    var y = legBox("US Treasury yields");
    if (l0.yields && l0.yields.status === "ok") {
      var yy = l0.yields;
      y.appendChild(el("p", "cb-leg-big cellbox",
        "10-year " + Number(yy.y10_pct).toFixed(2) + "%"));
      y.appendChild(el("p", "cb-leg-line cellbox",
        "2-year " + Number(yy.y2_pct).toFixed(2) + "%" +
        " \u00b7 spread (10y \u2212 2y) " +
        (yy.spread_bp >= 0 ? "+" : "") + yy.spread_bp + " bp"));
      if (yy.direction_30d) {
        y.appendChild(el("p", "cb-leg-line cellbox",
          "30-day direction: 2y " + yy.direction_30d.y2 +
          ", 10y " + yy.direction_30d.y10 +
          ", spread " + yy.direction_30d.spread +
          " (vs " + yy.direction_30d.vs_date + ")"));
      }
      y.appendChild(el("p", "cb-leg-note cellbox",
        "Daily Treasury " + yy.label + ", as of " + yy.as_of + "."));
      y.appendChild(el("p", "cb-leg-note cellbox", yy.source_line));
      ["yields", "spread", "direction30"].forEach(function (k) {
        var e = explain(k);
        if (e) y.appendChild(e);
      });
    } else {
      y.appendChild(el("p", "cb-unavailable cellbox",
        "Not available right now"));
      if (l0.yields && l0.yields.reason) {
        y.appendChild(el("p", "cb-reason cellbox", l0.yields.reason));
      }
    }
    grid.appendChild(y);

    var d = legBox("The dollar, through the ECB fixings");
    if (l0.dollar && l0.dollar.status === "ok") {
      var dd = l0.dollar;
      d.appendChild(el("p", "cb-leg-big cellbox",
        "EUR/USD " + Number(dd.fixings_per_eur.USD).toFixed(4)));
      d.appendChild(el("p", "cb-leg-line cellbox",
        "EUR/GBP " + Number(dd.fixings_per_eur.GBP).toFixed(5) +
        " \u00b7 per euro, as published, " + dd.as_of));
      (dd.crosses || []).forEach(function (x) {
        d.appendChild(el("p", "cb-leg-line cellbox",
          x.pair + " " + Number(x.value).toFixed(4) +
          " \u2014 " + x.label));
      });
      d.appendChild(el("p", "cb-leg-note cellbox", dd.source_line));
      d.appendChild(el("p", "cb-leg-note cellbox", dd.caveat));
      d.appendChild(el("p", "cb-leg-note cellbox", dd.note));
      ["fixings", "cross"].forEach(function (k) {
        var e = explain(k);
        if (e) d.appendChild(e);
      });
    } else {
      d.appendChild(el("p", "cb-unavailable cellbox",
        "Not available right now"));
      if (l0.dollar && l0.dollar.reason) {
        d.appendChild(el("p", "cb-reason cellbox", l0.dollar.reason));
      }
    }
    grid.appendChild(d);

    var g = legBox("Gold");
    if (l0.gold) {
      g.appendChild(el("p", "cb-unavailable cellbox",
        "Not shown \u2014 no cleared source yet"));
      if (l0.gold.reason) {
        g.appendChild(el("p", "cb-reason cellbox", l0.gold.reason));
      }
      var ge = explain("gold_absent");
      if (ge) g.appendChild(ge);
    }
    grid.appendChild(g);

    wrap.appendChild(grid);
    return wrap;
  }

  function indicatorPanel(ind) {
    var wrap = el("div", "cb-indicators");
    wrap.appendChild(el("h3", "cellbox", "Indicators, with their records"));
    if (ind.standing_line) {
      wrap.appendChild(el("p", "cb-note cellbox", ind.standing_line));
    }
    var indExpl = explain("indicators");
    if (indExpl) wrap.appendChild(indExpl);
    if (ind.mood) {
      var mood = el("article", "cb-mood");
      mood.appendChild(el("p", "cb-mood-name cellbox", ind.mood.name));
      mood.appendChild(el("p", "cb-mood-state cellbox",
        "Record building \u2014 no value published yet"));
      mood.appendChild(el("p", "cb-chip cellbox", ind.mood.class));
      if (ind.mood.reason) {
        mood.appendChild(el("p", "cb-mood-reason cellbox", ind.mood.reason));
      }
      var moodExpl = explain("mood");
      if (moodExpl) mood.appendChild(moodExpl);
      wrap.appendChild(mood);
    }
    var list = el("div", "cb-ind-list");
    (ind.indicators || []).forEach(function (it) {
      var row = el("article", "cb-ind");
      row.appendChild(el("p", "cb-ind-name cellbox",
        it.id + " \u00b7 " + it.name));
      row.appendChild(el("p", "cb-chip cellbox", it.class));
      row.appendChild(el("p", "cb-ind-note cellbox", it.note));
      row.appendChild(el("p", "cb-ind-note cellbox", it.record));
      if (EXPLAIN_IND[it.id]) {
        var det = document.createElement("details");
        det.className = "cb-explainer";
        det.appendChild(el("summary", null, "Plain words: " + it.name));
        det.appendChild(el("p", null, EXPLAIN_IND[it.id]));
        row.appendChild(det);
      }
      list.appendChild(row);
    });
    wrap.appendChild(list);

    wrap.appendChild(el("h3", "cellbox", "The scored claims \u2014 the record so far"));
    var claimsExpl = explain("claims");
    if (claimsExpl) wrap.appendChild(claimsExpl);
    var claims = el("div", "cb-claims");
    (ind.claims || []).forEach(function (c) {
      var row = el("article", "cb-claim");
      row.appendChild(el("p", "cb-claim-head cellbox",
        c.id + " \u00b7 " + c.state));
      var rec = "Settled so far: " + c.settled + ".";
      if (c.floor) {
        rec += " First figures publish at " + c.floor +
          " settled " + (c.floor === 180 ? "daily issues" : "independent events") + ".";
      }
      row.appendChild(el("p", "cb-claim-line cellbox", rec));
      row.appendChild(el("p", "cb-claim-line cellbox", c.line));
      claims.appendChild(row);
    });
    wrap.appendChild(claims);
    if (ind.boundary_line) {
      wrap.appendChild(el("p", "cb-note cellbox", ind.boundary_line));
    }
    return wrap;
  }

  function filteredCoins() {
    var coins = (CB.data.universe && CB.data.universe.coins) || [];
    if (!CB.query) return coins;
    var q = CB.query.toLowerCase();
    return coins.filter(function (c) {
      return (c.name && c.name.toLowerCase().indexOf(q) !== -1) ||
        (c.symbol && c.symbol.toLowerCase().indexOf(q) !== -1) ||
        (c.id && c.id.toLowerCase().indexOf(q) !== -1);
    });
  }

  function coinRow(c) {
    var row = el("article", "cb-row");
    row.setAttribute("role", "button");
    row.setAttribute("tabindex", "0");
    row.appendChild(el("p", "cb-rank cellbox",
      c.rank === null || c.rank === undefined ? "\u2014" : String(c.rank)));
    row.appendChild(el("p", "cb-name cellbox",
      c.name + " (" + c.symbol + ")"));
    var priceNode = el("p", "cb-price cellbox", fmtPrice(c.price_usd));
    row.appendChild(priceNode);
    var p24 = el("p", "cb-pct cellbox");
    var p24Span = el("span", pctClass(c.change_24h_pct), fmtPct(c.change_24h_pct));
    p24.appendChild(p24Span);
    row.appendChild(p24);
    var sym = String(c.symbol || "").toUpperCase();
    if (sym) {
      if (!tableRows[sym]) tableRows[sym] = [];
      tableRows[sym].push({ price: priceNode, pct: p24Span });
    }
    var p7 = el("p", "cb-pct cellbox");
    p7.appendChild(el("span", pctClass(c.change_7d_pct),
      fmtPct(c.change_7d_pct)));
    row.appendChild(p7);
    row.appendChild(el("p", "cb-cap cellbox", fmtCap(c.market_cap_usd)));
    var chart = el("p", "cb-chartcell cellbox");
    chart.appendChild(sparkSvg(c.sparkline_7d, 96, 28, "cb-spark"));
    row.appendChild(chart);
    function open() { CB.selected = c; CB.selectedId = c.id; renderUniverse(); }
    row.addEventListener("click", open);
    row.addEventListener("keydown", function (ev) {
      if (ev.key === "Enter" || ev.key === " ") {
        ev.preventDefault(); open();
      }
    });
    return row;
  }

  function renderRows() {
    tableRows = {};
    var rowsBox = document.getElementById("cb-rows");
    var info = document.getElementById("cb-pageinfo");
    var match = document.getElementById("cb-match");
    if (!rowsBox) return;
    rowsBox.innerHTML = "";
    var coins = filteredCoins();
    var pages = Math.max(1, Math.ceil(coins.length / CB.perPage));
    if (CB.page > pages) CB.page = pages;
    var start = (CB.page - 1) * CB.perPage;
    var slice = coins.slice(start, start + CB.perPage);
    slice.forEach(function (c) { rowsBox.appendChild(coinRow(c)); });
    if (match) {
      match.textContent = CB.query
        ? fmtInt(coins.length) + " tokens match \u201c" + CB.query + "\u201d"
        : fmtInt(coins.length) + " tokens listed";
    }
    if (info) {
      info.textContent = coins.length === 0
        ? "No tokens to show"
        : "Page " + CB.page + " of " + fmtInt(pages) +
          " \u00b7 showing " + (start + 1) + "\u2013" +
          (start + slice.length) + " of " + fmtInt(coins.length);
    }
    var prev = document.getElementById("cb-prev");
    var next = document.getElementById("cb-next");
    if (prev) prev.disabled = CB.page <= 1;
    if (next) next.disabled = CB.page >= pages;
  }

  function renderDetail() {
    var box = document.getElementById("cb-detail");
    if (!box) return;
    box.innerHTML = "";
    var c = CB.selected;
    var back = el("button", "cb-back", "\u2190 Back to the full list");
    back.type = "button";
    back.addEventListener("click", function () {
      CB.selected = null; CB.selectedId = null; renderUniverse();
    });
    box.appendChild(back);
    box.appendChild(el("h3", "cellbox",
      c.name + " (" + c.symbol + ")" +
      (c.rank ? " \u00b7 rank " + c.rank : "")));
    box.appendChild(el("p", "cb-detail-price cellbox", fmtPrice(c.price_usd)));
    var grid = el("div", "cb-stats");
    grid.appendChild(statBox("24h change", fmtPct(c.change_24h_pct)));
    grid.appendChild(statBox("7d change", fmtPct(c.change_7d_pct)));
    grid.appendChild(statBox("Market cap", fmtCap(c.market_cap_usd)));
    grid.appendChild(statBox("24h volume", fmtCap(c.volume_24h_usd)));
    box.appendChild(grid);
    box.appendChild(el("p", "cb-detail-chartlabel cellbox",
      "Its 7-day chart \u2014 CoinGecko's sparkline as published at the " +
      "snapshot, at 6-hour resolution. The dashed line is the 7-day median, " +
      "the amber line a five-point average, and the shaded band the last day."));
    var chartBox = el("div", "cb-detail-chart cellbox");
    if (window.XieCharts && c.sparkline_7d && c.sparkline_7d.length > 2) {
      var cv = document.createElement("canvas");
      cv.className = "xie-chart";
      cv.style.width = "100%";
      cv.style.height = "220px";
      cv.style.display = "block";
      cv.setAttribute("role", "img");
      cv.setAttribute("aria-label",
        String(c.name || c.symbol) + " 7-day price path with the 7-day median");
      chartBox.appendChild(cv);
      var spark = c.sparkline_7d;
      var ma20 = window.XieCharts.movingAverage(spark, 20);
      var ma50 = window.XieCharts.movingAverage(spark, 50);
      var recent = spark.slice(-24);
      var low24 = Math.min.apply(null, recent);
      var high24 = Math.max.apply(null, recent);
      window.XieCharts.render(cv, {
        series: spark,
        asOf: c.last_updated,
        source: "CoinGecko sparkline, as published",
        staleHours: 12,
        averageWindow: 0,
        bandLast: 3,
        format: fmtPrice,
        overlays: [
          { series: ma20, color: "#f59e0b", width: 1.6 },
          { series: ma50, color: "#a78bfa", width: 1.6 }
        ],
        levels: [
          { value: high24, color: "#fb7185", label: "24 h high " + fmtPrice(high24) },
          { value: low24, color: "#34d399", label: "24 h low " + fmtPrice(low24) }
        ]
      });
    } else {
      chartBox.appendChild(sparkSvg(c.sparkline_7d, 640, 180, "cb-spark-big"));
    }
    var chartCap = el("p", "cb-chart-cap");
    chartCap.appendChild(document.createTextNode("Price, last 7 days · MA20 and MA50 · 24 h range"));
    chartCap.appendChild(explainBubble("moving-average"));
    chartCap.appendChild(explainBubble("levels"));
    box.appendChild(chartCap);
    box.appendChild(chartBox);
    if (window.XieFlow) { try { window.XieFlow.mount(box, c); } catch (e) {} }
    if (c.sparkline_7d && c.sparkline_7d.length > 1) {
      var lo = Math.min.apply(null, c.sparkline_7d);
      var hi = Math.max.apply(null, c.sparkline_7d);
      box.appendChild(el("p", "cb-detail-range cellbox",
        "7-day range in the chart: low " + fmtPrice(lo) +
        " \u00b7 high " + fmtPrice(hi)));
    }
    var ind = indicatorStats(c.sparkline_7d);
    if (ind) {
      var indRow = el("div", "cb-stats");
      indRow.appendChild(statBox("SMA 7", fmtPrice(ind.sma), "last 7 six-hour points"));
      indRow.appendChild(statBox("RSI 14", ind.rsi.toFixed(1), "0–100 · not a signal"));
      indRow.appendChild(statBox("Volatility", ind.vol.toFixed(1) + "%", "annualised from 6-hour points"));
      indRow.appendChild(statBox("Momentum", fmtPct(ind.momentum), "7-day"));
      box.appendChild(indRow);
      box.appendChild(el("p", "cb-detail-note cellbox",
        "Prototype indicators computed from the same 28-point 7-day series. " +
        "Display-only: no buy/sell signal, no probability, and no claim until " +
        "the forward journal has a record."));
    }
    box.appendChild(el("p", "cb-detail-note cellbox",
      "Daily history for every token accrues in XieCast's own " +
      "hash-chained journal from 2026-12-12 forward; longer " +
      "charts publish only from data we lawfully hold. The " +
      "source's own last update for this token: " +
      (c.last_updated ? fmtStamp(c.last_updated) : "not published") + "."));
    box.appendChild(explainGroup(["sparkline", "journal"]));
  }

  function renderUniverse() {
    var listEls = ["cb-list", "cb-detail"];
    var detail = document.getElementById("cb-detail");
    var list = document.getElementById("cb-list");
    if (!detail || !list) return;
    if (CB.selected) {
      list.style.display = "none";
      detail.style.display = "";
      renderDetail();
    } else {
      detail.style.display = "none";
      list.style.display = "";
      renderRows();
    }
    return listEls;
  }

  function universePanel(u) {
    var wrap = el("div", "cb-universe");
    wrap.appendChild(el("h3", "cellbox",
      "Every token \u2014 the full list"));
    if (u.note) wrap.appendChild(el("p", "cb-note cellbox", u.note));
    if (u.status === "partial") {
      wrap.appendChild(el("p", "cb-unavailable cellbox",
        "This snapshot's list is incomplete: " + (u.reason || "")));
    }
    if (CB.universeState === "loading") {
      /* The manifest renders first (see loadCryptoBoard); the
       * multi-megabyte token list fills this panel in when it
       * lands, so the board above is already readable. */
      wrap.appendChild(el("p", "cb-unavailable cellbox",
        "Loading the full token list\u2026"));
      return wrap;
    }
    if (CB.universeState === "failed") {
      wrap.appendChild(el("p", "cb-unavailable cellbox",
        "The full token list could not be loaded \u2014 the " +
        "connection dropped part of it. Everything above is " +
        "unaffected."));
      var retry = el("button", "cb-pagebtn",
        "Try the token list again");
      retry.type = "button";
      retry.id = "cb-universe-retry";
      retry.addEventListener("click", function () {
        loadUniverseShards();
      });
      wrap.appendChild(retry);
      return wrap;
    }
    wrap.appendChild(explainGroup(
      ["rank", "price", "change", "market_cap", "sparkline"]));
    var list = el("div", null);
    list.id = "cb-list";
    var controls = el("div", "cb-controls");
    var input = document.createElement("input");
    input.type = "search";
    input.id = "cb-search";
    input.placeholder = "Search by name or symbol\u2026";
    input.setAttribute("aria-label", "Search tokens by name or symbol");
    input.addEventListener("input", function () {
      CB.query = input.value.trim();
      CB.page = 1;
      renderRows();
    });
    controls.appendChild(input);
    var match = el("span", "cb-match cellbox", "");
    match.id = "cb-match";
    controls.appendChild(match);
    list.appendChild(controls);
    var head = el("div", "cb-row cb-head");
    ["Rank", "Token", "Price", "24h", "7d", "Market cap", "7-day chart"]
      .forEach(function (t) {
        head.appendChild(el("p", "cb-headcell cellbox", t));
      });
    list.appendChild(head);
    var rows = el("div", null);
    rows.id = "cb-rows";
    list.appendChild(rows);
    var pager = el("div", "cb-pager");
    var prev = el("button", "cb-pagebtn", "\u2190 Newer");
    prev.type = "button"; prev.id = "cb-prev";
    prev.addEventListener("click", function () {
      if (CB.page > 1) { CB.page -= 1; renderRows(); }
    });
    var info = el("span", "cb-pageinfo cellbox", "");
    info.id = "cb-pageinfo";
    var next = el("button", "cb-pagebtn", "Older \u2192");
    next.type = "button"; next.id = "cb-next";
    next.addEventListener("click", function () {
      CB.page += 1; renderRows();
    });
    pager.appendChild(prev);
    pager.appendChild(info);
    pager.appendChild(next);
    list.appendChild(pager);
    wrap.appendChild(list);
    var detail = el("div", null);
    detail.id = "cb-detail";
    detail.style.display = "none";
    wrap.appendChild(detail);
    wrap.appendChild(el("p", "cb-note cellbox",
      "Tap any token for its own chart page."));
    return wrap;
  }

  function lockPrepPanel(lp, ca) {
    var wrap = el("div", "cb-lockprep");
    wrap.appendChild(el("h3", "cellbox",
      "The first locked call \u2014 method frozen in advance"));
    wrap.appendChild(el("p", "cb-note cellbox", lp.method));
    wrap.appendChild(el("p", "cb-note cellbox",
      "Flat bands: BTC \u00b1" + lp.flat_bands_pct.bitcoin +
      "% \u00b7 ETH \u00b1" + lp.flat_bands_pct.ethereum + "%. " +
      lp.close_convention + "."));
    var fl = lp.first_lock || {};
    wrap.appendChild(el("p", "cb-note cellbox",
      "First lock: baseline close " + fl.baseline_close_date +
      ", locked " + fl.lock_date + ", settled against the " +
      fl.settlement_close_date + " close."));
    if (ca) {
      wrap.appendChild(el("p", "cb-note cellbox",
        "Price captures sealed in the hash-chained journal so " +
        "far: " + ca.captures + " (chain verified: " +
        (ca.chain_verified ? "yes" : "NO") + ")."));
    }
    wrap.appendChild(explainGroup(["lockprep", "journal"]));
    return wrap;
  }

  var liveTimer = null;

  /* Live lane: the snapshot underneath is hours old by design, so the
   * top 250 coins are read straight from CoinGecko — the list once per
   * render, then just the prices every 30 seconds. Each cell carries the
   * moment it was read; a failed tick leaves the last good numbers in
   * place and says so. */
  /* Paid build lane: the browser never sees the CoinGecko key. It reads
   * the 15-minute board files built with the Pro key. */
  function appendLiveStrip(body) {
    if (window.XieFast) XieFast.stop();
    var wrap = el("div", "cb-live");
    wrap.id = "cb-live";
    var head = el("div", "cb-live-head");
    var badge = el("span", "cb-live-badge", "LIVE");
    var note = el("span", "cb-live-note", "Top 250 coins tick instantly from OKX and Coinbase. If that lane drops, this shows the last build rather than a guessed price.");
    head.appendChild(badge);
    head.appendChild(note);
    var strip = el("div", "cb-live-strip");
    var foot = el("p", "cb-live-foot", "Reading the latest board build…");
    wrap.appendChild(head);
    wrap.appendChild(strip);
    wrap.appendChild(foot);
    body.appendChild(wrap);

    var rows = [];
    var cells = {};
    var skip = {};
    var boardStamp = null;
    var rowsBySymbol = {};
    var fastStatus = {};
    var fastSeen = {};

    function money(v) {
      if (v == null || isNaN(v)) return "—";
      if (v >= 1000) return "$" + Math.round(v).toLocaleString();
      if (v >= 1) return "$" + v.toFixed(2);
      if (v >= 0.01) return "$" + v.toFixed(4);
      return "$" + v.toFixed(8);
    }

    function build(list) {
      strip.innerHTML = "";
      cells = {};
      list.forEach(function (c) {
        var cell = el("div", "cb-live-card");
        var sym = el("div", "cb-live-sym", (c.symbol || "").toUpperCase());
        var price = el("div", "cb-live-price", money(c.current_price));
        var chg = el("div", "cb-live-chg", "—");
        cell.appendChild(sym);
        cell.appendChild(price);
        cell.appendChild(chg);
        cell.title = c.name || "";
        strip.appendChild(cell);
        cells[c.id] = { price: price, chg: chg };
      });
    }

    function paintChange(node, pct) {
      if (pct == null || isNaN(pct)) { node.textContent = "—"; return; }
      node.textContent = (pct >= 0 ? "+" : "") + pct.toFixed(2) + "%";
      node.classList.toggle("up", pct >= 0);
      node.classList.toggle("down", pct < 0);
    }

    function updateFastBadge() {
      var active = fastStatus.okx || fastStatus.coinbase || fastSeen.OKX || fastSeen.Coinbase;
      badge.textContent = active ? "LIVE" : "SNAPSHOT";
      note.textContent = active
        ? "Top 250: instant ticks from OKX and Coinbase. Everything below the top 250 refreshes every 15 minutes."
        : "Top 250 coins tick instantly from OKX and Coinbase. If that lane drops, this shows the last build rather than a guessed price.";
    }

    function stamp() {
      var at = boardStamp ? boardStamp.slice(11, 16) : "—";
      var fast = fastStatus.okx || fastStatus.coinbase;
      foot.textContent = "Board built at " + at + " UTC · " + rows.length +
        " coins · " + (fast ? "near-instant OKX/Coinbase · " : "") +
        "Source: CoinGecko paid build";
    }

    function startFast() {
      if (!window.XieFast) return;
      XieFast.start({
        rows: rows,
        onPrice: function (sym, price, change, source) {
          var r = rowsBySymbol[sym];
          if (!r) return;
          r.current_price = price;
          if (change !== null && change !== undefined) {
            r.price_change_percentage_24h = change;
          }
          var cell = cells[r.id];
          if (cell) {
            cell.price.textContent = money(price);
            paintChange(cell.chg, r.price_change_percentage_24h);
          }
          try {
            document.dispatchEvent(new CustomEvent("xie-price", {
              detail: { symbol: sym, price: price, change: change }
            }));
          } catch (e) {}
          var first = !fastSeen[source];
          fastSeen[source] = true;
          if (first) stamp();
          updateFastBadge();
        },
        onStatus: function (s) {
          fastStatus = s || {};
          updateFastBadge();
          stamp();
        }
      });
    }

    function readBoard() {
      return fetch("data/crypto/manifest.json", { cache: "no-store" })
        .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
        .then(function (m) {
          boardStamp = m.generated_utc || m.fetched_utc || null;
          var shards = (m.universe && m.universe.coin_shards) || ["data/crypto/coins-1.json"];
          return fetch(shards[0], { cache: "no-store" })
            .then(function (r) { return r.json(); })
            .then(function (part) {
              var coins = (part.coins || []).slice();
              coins.sort(function (a, b) { return (a.rank || 1e9) - (b.rank || 1e9); });
              return coins;
            });
        });
    }

    function apply(coins, initial) {
      var list = coins.filter(function (c) { return !skip[c.id]; }).slice(0, 250).map(function (c) {
        return {
          id: c.id, symbol: c.symbol, name: c.name,
          current_price: c.price_usd,
          price_change_percentage_24h: c.change_24h_pct
        };
      });
      if (!list.length) throw new Error("empty");
      var missing = list.some(function (c) { return !cells[c.id]; });
      if (initial || list.length !== rows.length || missing) {
        rows = list;
        build(list);
      } else {
        rows = list;
      }
      rowsBySymbol = {};
      rows.forEach(function (c) {
        var sym = String(c.symbol || "").toUpperCase();
        if (sym && !rowsBySymbol[sym]) rowsBySymbol[sym] = c;
        var cell = cells[c.id];
        if (!cell) return;
        cell.price.textContent = money(c.current_price);
        paintChange(cell.chg, c.price_change_percentage_24h);
      });
      if (window.XieFast) XieFast.setRows(rows);
      stamp();
    }

    function tick() {
      readBoard().then(function (coins) {
        apply(coins, false);
      }).catch(function () {
        foot.textContent = "The board file is unavailable right now — the numbers above are the last good build, not live.";
      });
    }

    function load() {
      fetch("data/crypto/exclude.json", { cache: "no-store" })
        .then(function (r) { return r.ok ? r.json() : { ids: [] }; })
        .catch(function () { return { ids: [] }; })
        .then(function (j) {
          (j.ids || []).forEach(function (id) { skip[id] = 1; });
          return readBoard();
        })
        .then(function (coins) {
          apply(coins, true);
          startFast();
          if (liveTimer) clearInterval(liveTimer);
          liveTimer = setInterval(tick, 30000);
        })
        .catch(function () {
          foot.textContent = "The board file is unavailable right now. The snapshot below is unaffected.";
        });
    }

    if (liveTimer) clearInterval(liveTimer);
    load();
  }

  function renderCryptoBoard(data) {
    var status = document.getElementById("crypto-board-status");
    var body = document.getElementById("crypto-board-body");
    if (!body) return;
    body.innerHTML = "";
    CB.data = data;
    CB.selected = null; CB.page = 1; CB.query = "";
    var tokenHash = (location.hash || "").match(/^#cb-token-(.+)$/);
    if (tokenHash) CB.selectedId = decodeURIComponent(tokenHash[1]).toLowerCase();
    if (CB.selectedId && data.universe && data.universe.coins) {
      (data.universe.coins || []).some(function (c) {
        if (c.id === CB.selectedId ||
            String(c.symbol || "").toLowerCase() === CB.selectedId) {
          CB.selected = c;
          return true;
        }
        return false;
      });
    }

    if (data.status !== "ok") {
      body.appendChild(el("p", "cb-unavailable cellbox",
        "Not available right now"));
      if (data.reason) {
        body.appendChild(el("p", "cb-reason cellbox", data.reason));
      }
      if (status) {
        status.textContent = "The crypto board could not be built " +
          "from the latest CoinGecko snapshot. Nothing stale is " +
          "shown in its place.";
        status.classList.add("error");
      }
    } else {
      appendLiveStrip(body);
      var spots = el("div", "cb-spots");
      (data.spotlight || []).forEach(function (c) {
        spots.appendChild(spotlightCard(c));
      });
      body.appendChild(spots);
      body.appendChild(explainGroup(
        ["price", "change", "market_cap", "volume"]));
      body.appendChild(globalStrip(data.global));
      if (data.layer0) body.appendChild(layer0Panel(data.layer0));
      if (data.indicator_layer) {
        body.appendChild(indicatorPanel(data.indicator_layer));
      }
      if (data.universe) body.appendChild(universePanel(data.universe));
      if (data.lock_prep) {
        body.appendChild(lockPrepPanel(data.lock_prep, data.capture_archive));
      }
      if (data.honesty_line) {
        body.appendChild(el("p", "cb-honesty cellbox", data.honesty_line));
      }
      var snapExpl = explain("snapshot");
      if (snapExpl) body.appendChild(snapExpl);
      if (status) {
        status.textContent = "Snapshot taken " +
          fmtStamp(data.fetched_utc) + ".";
        status.classList.remove("error");
      }
    }

    if (data.credit) {
      var credit = el("p", "cb-credit cellbox");
      var link = el("a", null, data.credit);
      link.href = data.credit_link || "https://www.coingecko.com";
      link.target = "_blank";
      link.rel = "noopener";
      credit.appendChild(link);
      body.appendChild(credit);
    }
    if (data.universe && data.status === "ok") renderUniverse();
  }

  /* Beginner / Professional toggle: flips one class on the
   * section. Explainers hide in Professional view (CSS); every
   * number, row and chart is the same DOM — nothing re-renders,
   * so the two views cannot disagree. Default is Beginner. */
  function wireViewToggle() {
    var section = document.getElementById("crypto-board");
    var beg = document.getElementById("cb-view-beginner");
    var pro = document.getElementById("cb-view-pro");
    if (!section || !beg || !pro) return;
    function setView(mode) {
      var isPro = mode === "pro";
      section.classList.toggle("cb-pro", isPro);
      beg.classList.toggle("is-on", !isPro);
      pro.classList.toggle("is-on", isPro);
      beg.setAttribute("aria-pressed", String(!isPro));
      pro.setAttribute("aria-pressed", String(isPro));
      CB.view = mode;
    }
    beg.addEventListener("click", function () { setView("beginner"); });
    pro.addEventListener("click", function () { setView("pro"); });
    setView("beginner");
  }

  /* The artefact ships sharded (the monolith is too large for
   * the push route): the manifest carries everything except the
   * universe coin list, which arrives in data/crypto/coins-N.json
   * shards listed at universe.coin_shards. Fetch them in
   * parallel, reassemble universe.coins in order, then render
   * exactly as the monolith would have rendered. Any failure —
   * manifest or shard — fails the whole load closed. */
  function fetchJson(url) {
    return fetch(url, { cache: "no-cache" }).then(function (res) {
      if (!res.ok) throw new Error("HTTP " + res.status);
      return res.json();
    });
  }

  /* The board loads in two stages so it is readable on a
   * phone within moments: the manifest alone (spotlight,
   * global figures, Layer 0, indicators — about 21 KB)
   * renders immediately; the full token list (several MB of
   * shards) loads behind it and fills its own panel in when
   * it lands. The old all-or-nothing load meant one dropped
   * shard on a phone connection left the whole board sitting
   * on "Loading…" — including figures already downloaded.
   * A failed shard load now fails that panel only, loudly,
   * with a retry button; a stalled manifest load is called
   * out by a watchdog after 20 seconds instead of spinning
   * forever. */
  function renderManifest(data) {
    var shards = (data.universe && data.universe.coin_shards) || [];
    CB.universeState = (data.status === "ok" && shards.length)
      ? "loading" : "ready";
    renderCryptoBoard(data);
    if (CB.universeState === "loading") loadUniverseShards();
  }

  function loadUniverseShards() {
    var data = CB.data;
    if (!data || !data.universe) return;
    var shards = data.universe.coin_shards || [];
    if (!shards.length) { CB.universeState = "ready"; return; }
    if (CB.universeState !== "loading") {
      CB.universeState = "loading";
      renderCryptoBoard(data);
    }
    Promise.all(shards.map(fetchJson))
      .then(function (parts) {
        var coins = [];
        parts.forEach(function (part) {
          var list = Array.isArray(part) ? part : part.coins;
          if (list) coins = coins.concat(list);
        });
        data.universe.coins = coins;
        CB.universeState = "ready";
        renderCryptoBoard(data);
      })
      .catch(function () {
        CB.universeState = "failed";
        renderCryptoBoard(data);
      });
  }

  function showBoardRetry() {
    var body = document.getElementById("crypto-board-body");
    if (!body || document.getElementById("cb-board-retry")) return;
    var btn = el("button", "cb-pagebtn",
      "Try loading the board again");
    btn.type = "button";
    btn.id = "cb-board-retry";
    btn.addEventListener("click", function () { loadCryptoBoard(); });
    body.appendChild(btn);
  }

  function loadCryptoBoard() {
    var status = document.getElementById("crypto-board-status");
    if (!document.getElementById("crypto-board-body")) return;
    wireViewToggle();
    var settled = false;
    var watchdog = setTimeout(function () {
      if (settled) return;
      if (status) {
        status.textContent = "The crypto board is taking a " +
          "long time to load \u2014 the connection may have " +
          "stalled.";
        status.classList.add("error");
      }
      showBoardRetry();
    }, 20000);
    fetchJson("data/crypto/manifest.json")
      .then(function (data) {
        settled = true;
        clearTimeout(watchdog);
        renderManifest(data);
        if (window.XieCastLive) {
          window.XieCastLive.register({
            id: "crypto-board", lane: "fast",
            token: window.XieCastLive.stampToken(data),
            probe: function () {
              /* The manifest is the small file: watch it, and
               * reload the board only when it changes. */
              return fetchJson("data/crypto/manifest.json")
                .then(function (fresh) {
                  return window.XieCastLive.stampToken(fresh);
                });
            },
            refresh: function () {
              return fetchJson("data/crypto/manifest.json")
                .then(function (fresh) { renderManifest(fresh); });
            }
          });
        }
      })
      .catch(function () {
        settled = true;
        clearTimeout(watchdog);
        if (status) {
          status.textContent = "Crypto data could not be loaded.";
          status.classList.add("error");
        }
        showBoardRetry();
      });
  }

  document.addEventListener("DOMContentLoaded", loadCryptoBoard);
})();

/* ---------------- DEX Flow panel ----------------
 *
 * Renders data/dex-flow.json inside the Crypto Board section:
 * decentralised-exchange flow (buys, sells, volume, pool
 * liquidity) from DexScreener — displayed inside XieCast's
 * own product under its API terms' commercial-use grant,
 * never proxied — plus one Uniswap v3 pool read directly
 * from the Ethereum chain. The artefact's honesty line
 * prints verbatim: this is flow, not a book — an AMM pool
 * has no order book. The verbatim credit "DEX flow data via
 * DexScreener" prints with its link. Buy share is XieCast
 * arithmetic and is labelled as ours wherever it prints.
 * An "unavailable" artefact renders its reason and no
 * figures; a "partial" one renders the DexScreener leg and
 * the chain leg's reason. Explainers follow the board's
 * Beginner/Professional pattern: they carry the cb-explainer
 * class, so the section's Professional view hides them.
 */
(function () {
  "use strict";

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = text;
    return node;
  }

  function fmtStamp(iso) {
    var d = new Date(iso);
    if (isNaN(d.getTime())) return String(iso);
    return d.toLocaleDateString("en-GB", {
      day: "numeric", month: "long", timeZone: "UTC"
    }) + ", " + d.toLocaleTimeString("en-GB", {
      hour: "2-digit", minute: "2-digit", timeZone: "UTC"
    }) + " UTC";
  }

  function fmtPrice(v) {
    if (v === null || v === undefined) return "\u2014";
    if (v >= 1) {
      return "$" + Number(v).toLocaleString("en-GB", {
        minimumFractionDigits: 2, maximumFractionDigits: 2
      });
    }
    if (v === 0) return "$0";
    return "$" + String(Number(Number(v).toPrecision(4)));
  }

  function fmtUsd(v) {
    if (v === null || v === undefined) return "\u2014";
    var a = Math.abs(v);
    if (a >= 1e9) return "$" + (v / 1e9).toFixed(2) + "B";
    if (a >= 1e6) return "$" + (v / 1e6).toFixed(2) + "M";
    if (a >= 1e3) return "$" + (v / 1e3).toFixed(1) + "K";
    return "$" + Number(v).toFixed(2);
  }

  function fmtInt(v) {
    if (v === null || v === undefined) return "\u2014";
    return Number(v).toLocaleString("en-GB");
  }

  function fmtPct(v) {
    if (v === null || v === undefined) return "\u2014";
    return (v >= 0 ? "+" : "") + Number(v).toFixed(2) + "%";
  }

  function pctClass(v) {
    if (v === null || v === undefined) return "cb-flat";
    return v > 0 ? "cb-up" : (v < 0 ? "cb-down" : "cb-flat");
  }

  var EXPLAIN = {
    dex_flow: ["What DEX flow is",
      "A decentralised exchange (DEX) trades straight from a pool of tokens held by a smart contract — no company runs a matching engine and no order book exists. 'Flow' is what the pool did: how many trades bought, how many sold, how much value moved, and how much liquidity sits in the pool. It is the decentralised market's equivalent of watching the tape."],
    no_book: ["Why there is no order book here",
      "On a centralised exchange, buyers and sellers queue orders in a book. In an automated-market-maker (AMM) pool there is no queue: a trade swaps against the pool itself, and the price is set by a formula over the pool's two balances. So this panel shows flow — what actually traded — and never invents a book of waiting orders that does not exist."],
    cant_hide: ["Why this can't be hidden",
      "Every DEX trade settles on a public blockchain. Anyone — including us — can read the pool's state and its trades directly from the chain; there is no exchange server to ask and no feed to license. That openness is the point of decentralisation: the data cannot be hidden away, only read well or badly."],
    buys_sells: ["What buys and sells mean",
      "Each counted trade is classed by direction: a buy takes the pair's base token out of the pool (paying the quote token in); a sell does the reverse. Counts are trades, not traders, and not money — one large trade counts once, same as a tiny one. Read counts beside volume, never instead of it."],
    buy_share: ["Buy share — our arithmetic",
      "Buys as a percentage of all counted trades (buys + sells) in the window. XieCast works this out from DexScreener's published counts; it is our arithmetic, not a DexScreener figure. 50% is balance; well above or below means one side is doing most of the trading. It describes the window only — it is not a forecast."],
    liquidity: ["Pool liquidity",
      "The dollar value of the tokens sitting in the pool, as the source values them. Deeper liquidity means a trade of a given size moves the price less. A pool can show a big price and almost no liquidity — in which case that price is nearly impossible to actually trade at."],
    chain_read: ["Read from the chain itself",
      "The pool card below is not an aggregator's figure. XieCast asked the Ethereum chain, at the block shown, for this pool's own stored state — its two tokens, its current price point and its liquidity — and worked the price out from the chain's numbers. Anyone with a node (or a public endpoint) can check it against the same block."]
  };

  function explain(key) {
    var pair = EXPLAIN[key];
    if (!pair) return null;
    var box = document.createElement("details");
    box.className = "cb-explainer";
    var sum = el("summary", null, "Plain words: " + pair[0]);
    box.appendChild(sum);
    box.appendChild(el("p", null, pair[1]));
    return box;
  }

  function explainGroup(keys) {
    var wrap = el("div", "cb-explainers");
    keys.forEach(function (k) {
      var e = explain(k);
      if (e) wrap.appendChild(e);
    });
    return wrap;
  }

  function pairName(p) {
    return p.base.symbol + " / " + p.quote.symbol;
  }

  function flowLine(p, window) {
    var t = p.txns[window];
    var share = window === "h24" ? p.buy_share_h24_pct : p.buy_share_h1_pct;
    var text = "buys " + fmtInt(t.buys) + " · sells " + fmtInt(t.sells);
    if (share !== null && share !== undefined) {
      text += " · buy share " + share.toFixed(1) + "% (our arithmetic)";
    }
    return text;
  }

  function spotlightCard(s) {
    var card = el("article", "cb-spot df-spot");
    if (s.status !== "ok") {
      card.appendChild(el("p", "cb-spot-name cellbox", s.label + " — " + s.token));
      card.appendChild(el("p", "cb-unavailable cellbox", "Not available"));
      if (s.reason) card.appendChild(el("p", "cb-reason cellbox", s.reason));
      return card;
    }
    card.appendChild(el("p", "cb-spot-name cellbox",
      s.label + " · " + pairName(s) + " · " + s.dex + " (" + s.chain + ")"));
    card.appendChild(el("p", "cb-spot-price cellbox", fmtPrice(s.price_usd)));
    var ch = el("p", "cb-spot-changes cellbox");
    var s24 = el("span", pctClass(s.price_change_pct.h24),
      "24h " + fmtPct(s.price_change_pct.h24));
    ch.appendChild(s24);
    card.appendChild(ch);
    card.appendChild(el("p", "cb-spot-sub cellbox",
      "24h volume " + fmtUsd(s.volume_usd.h24) +
      " · liquidity " + fmtUsd(s.liquidity_usd)));
    card.appendChild(el("p", "cb-spot-sub cellbox", "24h trades: " + flowLine(s, "h24")));
    card.appendChild(el("p", "cb-spot-sub cellbox", "1h trades: " + flowLine(s, "h1")));
    return card;
  }

  function topPairRow(p) {
    var row = el("article", "df-row");
    row.appendChild(el("p", "df-rank cellbox", "#" + p.rank));
    var main = el("div", "df-main");
    main.appendChild(el("p", "df-pair cellbox",
      pairName(p) + " · " + p.dex + " (" + p.chain + ")"));
    main.appendChild(el("p", "df-sub cellbox",
      "24h " + flowLine(p, "h24") +
      " · 1h volume " + fmtUsd(p.volume_usd.h1)));
    row.appendChild(main);
    var nums = el("div", "df-nums");
    nums.appendChild(el("p", "df-price cellbox", fmtPrice(p.price_usd)));
    nums.appendChild(el("p", "df-sub cellbox",
      "vol " + fmtUsd(p.volume_usd.h24) + " · liq " + fmtUsd(p.liquidity_usd)));
    row.appendChild(nums);
    return row;
  }

  function chainCard(c) {
    var card = el("article", "cb-leg df-chain");
    if (c.status !== "ok") {
      card.appendChild(el("p", "cb-leg-title cellbox",
        "One pool, read from the chain itself"));
      card.appendChild(el("p", "cb-unavailable cellbox", "Not available"));
      if (c.reason) card.appendChild(el("p", "cb-reason cellbox", c.reason));
      return card;
    }
    var title = "Uniswap v3 · " + c.token1.symbol + "/" + c.token0.symbol +
      " · " + c.fee_pct + "% fee tier — read from the chain itself";
    card.appendChild(el("p", "cb-leg-title cellbox", title));
    card.appendChild(el("p", "cb-leg-big cellbox",
      "1 " + c.token1.symbol + " = " +
      Number(c.price_token1_in_token0).toLocaleString("en-GB", {
        minimumFractionDigits: 2, maximumFractionDigits: 2
      }) + " " + c.token0.symbol));
    card.appendChild(el("p", "cb-leg-line cellbox",
      "Ethereum block " + fmtInt(c.block_number) + " · " + fmtStamp(c.block_time_utc)));
    card.appendChild(el("p", "cb-leg-line cellbox",
      "In-range liquidity (the pool's own v3 figure): " + c.liquidity_raw +
      " · tick " + c.tick));
    card.appendChild(el("p", "cb-leg-note cellbox", c.price_note));
    card.appendChild(el("p", "cb-leg-note cellbox", c.source_line));
    return card;
  }

  function renderDexFlow(data) {
    var status = document.getElementById("dex-flow-status");
    var body = document.getElementById("dex-flow-body");
    if (!body) return;
    body.innerHTML = "";

    if (data.status === "unavailable") {
      if (status) status.textContent = "DEX flow is unavailable.";
      body.appendChild(el("p", "cb-unavailable cellbox", "DEX flow not available"));
      if (data.reason) body.appendChild(el("p", "cb-reason cellbox", data.reason));
      if (data.honesty_line) body.appendChild(el("p", "cb-note cellbox", data.honesty_line));
      return;
    }

    if (status) {
      status.textContent = "Snapshot fetched " + fmtStamp(data.fetched_utc) +
        " · " + data.cadence.line;
    }
    body.appendChild(el("p", "cb-note cellbox", data.honesty_line));

    var spots = el("div", "cb-legs df-spots");
    (data.spotlight || []).forEach(function (s) { spots.appendChild(spotlightCard(s)); });
    body.appendChild(spots);

    body.appendChild(explainGroup(["dex_flow", "no_book", "cant_hide"]));

    var head = el("h4", "df-head", "Top traded pairs in the fetched set — by 24h volume");
    body.appendChild(head);
    var rows = el("div", "df-rows");
    (data.top_pairs || []).forEach(function (p) { rows.appendChild(topPairRow(p)); });
    body.appendChild(rows);
    if (data.selection_note) body.appendChild(el("p", "cb-note cellbox", data.selection_note));
    body.appendChild(explainGroup(["buys_sells", "buy_share", "liquidity"]));

    var chainHead = el("h4", "df-head", "One pool, straight from the chain");
    body.appendChild(chainHead);
    var legs = el("div", "cb-legs");
    legs.appendChild(chainCard(data.chain_leg || {}));
    body.appendChild(legs);
    body.appendChild(explainGroup(["chain_read"]));

    var credit = el("p", "cb-note cellbox");
    var a = document.createElement("a");
    a.href = data.credit_link;
    a.textContent = data.credit;
    credit.appendChild(a);
    credit.appendChild(document.createTextNode(
      " · Snapshot, not a live feed — the fetch time is printed above, " +
      "and no figure here is presented as current beyond it."));
    body.appendChild(credit);
  }

  function loadDexFlow() {
    var status = document.getElementById("dex-flow-status");
    if (!document.getElementById("dex-flow-body")) return;
    fetch("data/dex-flow.json", { cache: "no-cache" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (data) {
        renderDexFlow(data);
        if (window.XieCastLive) {
          window.XieCastLive.registerArtefact({
            id: "dex-flow", lane: "fast",
            url: "data/dex-flow.json", render: renderDexFlow,
            data: data
          });
        }
      })
      .catch(function () {
        if (status) {
          status.textContent = "DEX flow data could not be loaded.";
          status.classList.add("error");
        }
      });
  }

  document.addEventListener("DOMContentLoaded", loadDexFlow);
  /* ---- Live current weather (Open-Meteo) ----
   * The forecast shards are a model run and can lag. This layer
   * asks the keyless Open-Meteo current endpoint for the selected
   * place and refreshes it every five minutes. If it fails, the
   * forecast card above stays in place and says so.
   */
  var liveTimer = null;
  var liveSeq = 0;

  function wmoInfo(code) {
    if (code === 0) return { key: "sunny", label: "Clear" };
    if (code === 1) return { key: "sunny", label: "Mainly clear" };
    if (code === 2) return { key: "partly-cloudy", label: "Partly cloudy" };
    if (code === 3) return { key: "overcast", label: "Overcast" };
    if (code === 45 || code === 48) return { key: "cloudy", label: "Fog" };
    if (code >= 51 && code <= 57) return { key: "showers", label: "Drizzle" };
    if (code >= 61 && code <= 67) return { key: "rain", label: "Rain" };
    if (code >= 71 && code <= 77) return { key: "snow", label: "Snow" };
    if (code >= 80 && code <= 82) return { key: "showers", label: "Rain showers" };
    if (code >= 85 && code <= 86) return { key: "snow", label: "Snow showers" };
    if (code >= 95) return { key: "thunder", label: "Thunderstorm" };
    return { key: "cloudy", label: "Cloudy" };
  }

  function liveClock(iso) {
    if (!iso) return "";
    return iso.slice(11, 16);
  }

  function liveChip(label, value) {
    return '<div class="cellbox" style="padding:.5rem .6rem;border:1px solid rgba(255,178,36,.22);' +
      'border-radius:10px;background:rgba(10,14,22,.65)">' +
      '<div style="font-size:.68rem;letter-spacing:.08em;text-transform:uppercase;' +
      'color:#93a7c4">' + label + '</div>' +
      '<div style="font-size:1.05rem;font-weight:700">' + value + '</div></div>';
  }

  function renderLiveWeather(place) {
    if (!place || place.lat == null || place.lon == null) return;
    liveSeq += 1;
    var seq = liveSeq;
    var starting = document.getElementById("lw-place-sub");
    if (starting) starting.textContent = "Live now — updating…";
    if (liveTimer) clearInterval(liveTimer);

    function load() {
      var url = "https://api.open-meteo.com/v1/forecast?latitude=" +
        encodeURIComponent(place.lat) + "&longitude=" + encodeURIComponent(place.lon) +
        "&current=temperature_2m,apparent_temperature,relative_humidity_2m,precipitation," +
        "rain,showers,weather_code,cloud_cover,pressure_msl,wind_speed_10m," +
        "wind_direction_10m,wind_gusts_10m,visibility" +
        "&hourly=temperature_2m,precipitation_probability,precipitation,weather_code" +
        "&forecast_days=2&timezone=auto&wind_speed_unit=mph";
      fetch(url, { cache: "no-store" })
        .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
        .then(function (d) {
          if (seq !== liveSeq || !d || !d.current) return;
          var c = d.current;
          var info = wmoInfo(c.weather_code);
          var hero = document.getElementById("lw-hero");
          if (hero) {
            hero.innerHTML =
              '<div class="lw-hero-glyph">' + lwGlyph(info.key) + '</div>' +
              '<div class="lw-hero-text">' +
                '<p class="lw-hero-temp">' + Math.round(c.temperature_2m) + '\u00b0</p>' +
                '<p class="lw-hero-min">Now \u00b7 ' + info.label +
                ' \u00b7 feels ' + Math.round(c.apparent_temperature) + '\u00b0</p>' +
              '</div>';
          }
          var sub = document.getElementById("lw-place-sub");
          if (sub) sub.textContent = "Live now \u2014 updated " + liveClock(c.time) +
            " local time \u00b7 Open-Meteo";
          var run = document.getElementById("lw-run");
          if (run) run.textContent = "Current conditions refresh every 5 minutes. " +
            "The daily forecast below is the latest model run.";

          var live = document.getElementById("lw-live");
          if (!live) {
            live = document.createElement("section");
            live.id = "lw-live";
            live.setAttribute("aria-label", "Live current weather");
            if (hero && hero.parentNode) hero.parentNode.insertBefore(live, hero.nextSibling);
          }
          if (!live) return;

          var hours = "";
          var times = (d.hourly && d.hourly.time) || [];
          var temps = (d.hourly && d.hourly.temperature_2m) || [];
          var probs = (d.hourly && d.hourly.precipitation_probability) || [];
          var codes = (d.hourly && d.hourly.weather_code) || [];
          var start = Math.max(0, times.indexOf(c.time));
          for (var i = start; i < Math.min(times.length, start + 8); i++) {
            var hi = wmoInfo(codes[i]);
            hours += '<div style="min-width:4.7rem;text-align:center;padding:.35rem;' +
              'border-left:1px solid rgba(255,178,36,.12)">' +
              '<div style="font-size:.7rem;color:#93a7c4">' + liveClock(times[i]) + '</div>' +
              '<div style="width:30px;height:30px;margin:.2rem auto">' + lwGlyph(hi.key) + '</div>' +
              '<div style="font-weight:700">' + Math.round(temps[i]) + '\u00b0</div>' +
              '<div style="font-size:.7rem;color:#6fd2ff">' + (probs[i] == null ? '\u2014' : probs[i] + '%') + '</div>' +
              '</div>';
          }

          live.innerHTML =
            '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(112px,1fr));' +
            'gap:.5rem;margin:.75rem 0">' +
              liveChip("Rain now", (c.precipitation == null ? "\u2014" : c.precipitation + " mm")) +
              liveChip("Humidity", (c.relative_humidity_2m == null ? "\u2014" : c.relative_humidity_2m + "%")) +
              liveChip("Wind", (c.wind_speed_10m == null ? "\u2014" : Math.round(c.wind_speed_10m) + " mph")) +
              liveChip("Gusts", (c.wind_gusts_10m == null ? "\u2014" : Math.round(c.wind_gusts_10m) + " mph")) +
              liveChip("Cloud", (c.cloud_cover == null ? "\u2014" : c.cloud_cover + "%")) +
              liveChip("Pressure", (c.pressure_msl == null ? "\u2014" : Math.round(c.pressure_msl) + " hPa")) +
            '</div>' +
            '<div class="cellbox" style="padding:.55rem .65rem;border:1px solid rgba(255,178,36,.22);' +
            'border-radius:10px;background:rgba(10,14,22,.65)">' +
              '<div style="font-size:.72rem;letter-spacing:.08em;text-transform:uppercase;' +
              'color:#93a7c4;margin-bottom:.35rem">Next hours \u00b7 local time</div>' +
              '<div style="display:flex;overflow:auto">' + hours + '</div>' +
            '</div>';
        })
        .catch(function () {
          if (seq !== liveSeq) return;
          var sub = document.getElementById("lw-place-sub");
          if (sub) sub.textContent = "Live current conditions could not be loaded. " +
            "The forecast below is still the latest model run.";
        });
    }
    load();
    liveTimer = setInterval(load, 5 * 60 * 1000);
  }

})();
