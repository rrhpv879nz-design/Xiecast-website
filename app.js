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
      .then(renderTrackers)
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
      .then(renderLocalTrackers)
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
      .then(renderEnso)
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
   * xieproton@proton.me, subject "Join XieCast", asking for their name and
   * the sections that interest them. Nothing is sent until the visitor
   * presses send in their own app.
   */

  var SIGNUP_ADDRESS = "xieproton@proton.me";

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
 * stored. The town/city search, the place list and "Use my
 * location" (the browser's own Geolocation API) all override the
 * estimate. UV and PM2.5 arrive as null until the CAMS legs are
 * connected and render as "not yet available" — never as a
 * substitute number. This snapshot is not a scored product: it
 * carries no probabilities and no track record.
 */
(function () {
  "use strict";

  var GEO_URL = "https://api.bigdatacloud.net/data/reverse-geocode-client" +
    "?localityLanguage=en";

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

  var snapshot = null;
  var byId = {};
  var currentId = null;
  var detectedId = null;
  var explicitId = null;
  var searchId = null;

  function defaultId() {
    if (byId.heathrow) return "heathrow";
    return snapshot.places.length ? snapshot.places[0].id : null;
  }

  function render(place, sourceLabel) {
    var nameEl = document.getElementById("lw-place-name");
    var subEl = document.getElementById("lw-place-sub");
    var runEl = document.getElementById("lw-run");
    var today = place.days[0];

    nameEl.textContent = place.name + ", " + place.country;
    subEl.textContent = sourceLabel;
    runEl.textContent = "From our latest forecast run \u2014 ECMWF, " +
      fmtDateTime(snapshot.run_base_utc) + ".";

    var segs = document.getElementById("lw-segments");
    segs.setAttribute("data-step", String(today.dial.step));
    Array.prototype.forEach.call(segs.children, function (seg, i) {
      seg.className = "lw-seg" + (i < today.dial.step ? " on" : "");
    });
    document.getElementById("lw-dial-label").textContent = today.dial.reading;
    document.getElementById("lw-dial-drivers").textContent =
      "What moved it: " + today.dial.drivers.join(", ") + ".";

    var dl = document.getElementById("lw-today");
    dl.innerHTML = "";
    function row(term, value) {
      dl.appendChild(el("dt", null, term));
      dl.appendChild(el("dd", null, value));
    }
    row("High", today.tmax_c.toFixed(1) + " \u00b0C");
    row("Low", today.tmin_c.toFixed(1) + " \u00b0C");
    if (typeof today.feels_like_c === "number") {
      row("Feels like", today.feels_like_c.toFixed(1) +
        " \u00b0C at today\u2019s warmest point");
    }
    row("Rain today", today.rain_mm.toFixed(1) + " mm");
    row("Gusts", mph(today.gust_ms) + " mph (" +
      today.gust_ms.toFixed(1) + " m/s)");
    row("UV", typeof today.uv === "number" ? String(today.uv)
      : "Not yet available");
    row("Air (PM2.5)", typeof today.pm25_ugm3 === "number"
      ? today.pm25_ugm3.toFixed(0) + " \u00b5g/m\u00b3 \u2014 " + today.pm25_band
      : "Not yet available");

    var days = document.getElementById("lw-days");
    days.innerHTML = "";
    place.days.forEach(function (day) {
      var cell = el("div", "lw-day");
      cell.appendChild(el("p", "lw-day-dow",
        fmtDow(day.date) + " " + fmtDayShort(day.date)));
      cell.appendChild(el("p", "lw-day-temps",
        day.tmax_c.toFixed(0) + "\u00b0 / " + day.tmin_c.toFixed(0) + "\u00b0"));
      cell.appendChild(el("p", "lw-day-detail",
        "Rain " + day.rain_mm.toFixed(1) + " mm \u00b7 gusts " +
        mph(day.gust_ms) + " mph"));
      var mini = el("div", "lw-segments mini");
      mini.setAttribute("data-step", String(day.dial.step));
      for (var i = 0; i < 5; i++) {
        mini.appendChild(el("span",
          "lw-seg" + (i < day.dial.step ? " on" : "")));
      }
      cell.appendChild(mini);
      cell.appendChild(el("p", "lw-day-dial", day.dial.label));
      days.appendChild(cell);
    });

    var select = document.getElementById("lw-place-select");
    if (select && select.value !== place.id) select.value = place.id;
    currentId = place.id;
  }

  function show(id, sourceLabel) {
    if (id && byId[id]) render(byId[id], sourceLabel);
  }

  function detectFromConnection() {
    fetch(GEO_URL, { cache: "no-store" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (geo) {
        if (typeof geo.latitude !== "number" ||
            typeof geo.longitude !== "number") {
          throw new Error("no coordinates in response");
        }
        var hit = nearestPlace(geo.latitude, geo.longitude, snapshot.places);
        detectedId = hit.place.id;
        if (!explicitId && !searchId) {
          show(detectedId, "Approximate \u2014 from your connection. " +
            "Nearest snapshot place, about " +
            Math.round(hit.distanceKm) + " km away.");
        }
      })
      .catch(function () {
        if (!explicitId && !searchId && currentId === defaultId()) {
          show(defaultId(), "We could not estimate your area from your " +
            "connection \u2014 search below, pick a place, or use your " +
            "location.");
        }
      });
  }

  function initLocalWeather() {
    var nameEl = document.getElementById("lw-place-name");
    if (!nameEl) return;
    fetch("data/local-weather.json", { cache: "no-cache" })
      .then(function (res) {
        if (!res.ok) throw new Error("HTTP " + res.status);
        return res.json();
      })
      .then(function (data) {
        snapshot = data;
        snapshot.places.forEach(function (p) { byId[p.id] = p; });
        var select = document.getElementById("lw-place-select");
        snapshot.places.forEach(function (p) {
          var opt = document.createElement("option");
          opt.value = p.id;
          opt.textContent = p.name + ", " + p.country;
          select.appendChild(opt);
        });
        show(defaultId(), "Showing our home place while we estimate " +
          "your approximate area\u2026");
        detectFromConnection();
      })
      .catch(function () {
        nameEl.textContent = "Weather where you are";
        document.getElementById("lw-place-sub").textContent =
          "The local snapshot could not be loaded.";
      });

    var locate = document.getElementById("lw-locate");
    if (locate) {
      locate.addEventListener("click", function () {
        if (!navigator.geolocation || !snapshot) return;
        locate.textContent = "Locating\u2026";
        navigator.geolocation.getCurrentPosition(function (pos) {
          locate.textContent = "Use my location";
          var hit = nearestPlace(
            pos.coords.latitude, pos.coords.longitude, snapshot.places);
          explicitId = hit.place.id;
          show(explicitId, "From your device\u2019s location. Nearest " +
            "snapshot place, about " + Math.round(hit.distanceKm) +
            " km away.");
        }, function () {
          locate.textContent = "Use my location";
          document.getElementById("lw-place-sub").textContent =
            "Your device did not share its location \u2014 search below " +
            "or pick a place instead.";
        });
      });
    }

    var selectEl = document.getElementById("lw-place-select");
    if (selectEl) {
      selectEl.addEventListener("change", function () {
        explicitId = selectEl.value;
        show(explicitId, "You picked this place.");
      });
    }

    /* The forecast section's town/city search overrides the
     * estimate whenever what is typed matches a snapshot place. */
    var search = document.getElementById("site-search-input");
    if (search) {
      search.addEventListener("input", function () {
        if (!snapshot) return;
        var q = search.value.trim().toLowerCase();
        if (q.length >= 2) {
          var match = null;
          snapshot.places.forEach(function (p) {
            var hay = (p.name + " " + (p.match || "") + " " +
              p.country).toLowerCase();
            if (!match && hay.indexOf(q) !== -1) match = p;
          });
          if (match) {
            searchId = match.id;
            if (!explicitId) show(searchId, "You searched for this place.");
            return;
          }
        }
        if (searchId) {
          searchId = null;
          if (!explicitId) {
            show(detectedId || defaultId(), detectedId
              ? "Approximate \u2014 from your connection."
              : "Showing our home place.");
          }
        }
      });
    }
  }

  document.addEventListener("DOMContentLoaded", initLocalWeather);
})();
