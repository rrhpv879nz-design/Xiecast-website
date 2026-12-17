/* UK and Ireland board: dogs from the GBGB deposit and live Irish results,
 * horses from the CC0 Sharman & Wilson archive.
 *
 * The one thing this page tests is calibration: take the starting price,
 * turn it into a probability, and check what actually happened. If the
 * market is efficient the two columns line up. If they do not, the gap is
 * where a model would have to earn its keep.
 */
(function () {
  "use strict";

  function el(id) { return document.getElementById(id); }
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }
  function n(v, d) { return (v == null || isNaN(v)) ? "—" : Number(v).toFixed(d); }
  function get(url) {
    return fetch(url, { cache: "no-store" }).then(function (r) {
      if (!r.ok) throw new Error(url + " HTTP " + r.status);
      return r.json();
    });
  }

  function priceToProbability(sp) {
    if (!sp) return null;
    var clean = String(sp).replace(/[^0-9/]/g, "");
    var parts = clean.split("/");
    if (parts.length !== 2) return null;
    var a = Number(parts[0]), b = Number(parts[1]);
    if (!a || !b) return null;
    return b / (a + b);
  }

  function calibration(meetings) {
    var bands = {};
    meetings.forEach(function (m) {
      m.races.forEach(function (race) {
        var priced = race.runners.filter(function (x) { return priceToProbability(x.sp) != null; });
        var total = priced.reduce(function (s, x) { return s + priceToProbability(x.sp); }, 0);
        if (!priced.length || !total) return;
        priced.forEach(function (x) {
          var p = priceToProbability(x.sp) / total;
          var band = Math.min(90, Math.floor(p * 10) * 10);
          bands[band] = bands[band] || { n: 0, wins: 0, sum: 0 };
          bands[band].n += 1;
          bands[band].sum += p;
          if (x.pos === 1) bands[band].wins += 1;
        });
      });
    });
    return Object.keys(bands).map(Number).sort(function (a, b) { return a - b; }).map(function (band) {
      var b = bands[band];
      return {
        band: band + "–" + (band + 10) + "%",
        runners: b.n,
        expected: b.sum / b.n * 100,
        actual: b.wins / b.n * 100
      };
    });
  }

  function renderCalibration(meetings) {
    var rows = calibration(meetings);
    if (!rows.length) { el("ui-calibration").innerHTML = '<p class="hz-meta">No priced runners yet.</p>'; return; }
    var html = '<table class="gh-table"><thead><tr><th>Price band</th><th>Runners</th>' +
      "<th>Market said</th><th>Actually won</th><th>Gap</th></tr></thead><tbody>";
    rows.forEach(function (r) {
      var gap = r.actual - r.expected;
      html += "<tr><td>" + r.band + "</td><td>" + r.runners + "</td><td>" + n(r.expected, 1) +
        "%</td><td>" + n(r.actual, 1) + "%</td><td>" + (gap >= 0 ? "+" : "") + n(gap, 1) + " pts</td></tr>";
    });
    el("ui-calibration").innerHTML = html + "</tbody></table>";
  }

  function formIndex(form) {
    var map = {};
    ((form && form.races) || []).forEach(function (race) {
      race.dogs.forEach(function (dog) {
        map[race.track + "|" + race.date + "|" + race.race_no + "|" + dog.dog] = dog.runs || [];
      });
    });
    return map;
  }

  function predictionKey(track, date, raceNo, dog) {
    return track + "|" + date + "|" + raceNo + "|" + String(dog || "").toUpperCase();
  }

  function predictionIndex(predictions) {
    var map = {};
    ((predictions && predictions.races) || []).forEach(function (race) {
      (race.runners || []).forEach(function (runner) {
        map[predictionKey(race.track, race.date, race.race_no, runner.dog)] = runner;
      });
    });
    return map;
  }

  function renderCards(cards, form, predictions) {
    var formMap = formIndex(form);
    var predMap = predictionIndex(predictions);
    var predictedMeetings = {};
    ((predictions && predictions.races) || []).forEach(function (race) {
      predictedMeetings[race.track + "|" + race.date] = true;
    });
    var s = cards.summary || {};
    var p = (predictions && predictions.summary) || {};
    var predDates = [];
    ((predictions && predictions.races) || []).forEach(function (race) {
      if (predDates.indexOf(race.date) === -1) predDates.push(race.date);
    });
    predDates.sort();
    var nextDates = predDates.length ? predDates : (s.dates || []);
    el("ui-card-figures").innerHTML =
      "<strong>" + (s.meetings || 0) + "</strong> meetings · <strong>" + (s.races || 0) +
      "</strong> races · <strong>" + (s.runners || 0) + "</strong> runners on the card · <strong>" +
      (p.races || 0) + "</strong> with a saved model % · next " +
      (nextDates.slice(0, 3).join(", ") || "—");

    var meetings = (cards.meetings || []).filter(function (meeting) {
      return !predictions || predictedMeetings[meeting.track + "|" + meeting.date];
    }).slice(0, 4);
    var html = "";
    meetings.forEach(function (meeting) {
      html += '<article class="gh-race"><header><h3>' + esc(meeting.track) + " · " + meeting.date +
        "</h3><span class=\"gh-meta\">" + meeting.races.length + " races</span></header>";
      html += '<table class="gh-table"><thead><tr><th>Race</th><th>Off</th><th>Grade</th>' +
        "<th>Distance</th><th>Runner</th><th>Last three</th><th>Best time</th><th>Model %</th></tr></thead><tbody>";
      meeting.races.forEach(function (race) {
        race.runners.forEach(function (runner, index) {
          var runs = formMap[meeting.track + "|" + meeting.date + "|" + race.race_no + "|" + runner.dog] || [];
          var lastThree = runs.slice(0, 3).map(function (r) { return r.position || "–"; }).join("-");
          var wanted = race.distance_y;
          var times = runs.filter(function (r) {
            var yards = r.distance ? parseInt(String(r.distance), 10) : null;
            return r.win_time && yards && wanted && Math.abs(yards - wanted) <= 5;
          }).map(function (r) { return r.win_time; });
          var best = times.length ? Math.min.apply(null, times) : null;
          var pred = predMap[predictionKey(meeting.track, meeting.date, race.race_no, runner.dog)];
          var model = pred && pred.probability != null ? (pred.probability * 100).toFixed(0) + "%" : "—";
          if (pred && pred.top_pick) model = "<strong>" + model + " top</strong>";
          html += "<tr>" +
            (index === 0 ? "<td rowspan=\"" + race.runners.length + "\">" + race.race_no + "</td>" +
              "<td rowspan=\"" + race.runners.length + "\">" + esc(race.off_time || "—") + "</td>" +
              "<td rowspan=\"" + race.runners.length + "\">" + esc(race.grade || "—") + "</td>" +
              "<td rowspan=\"" + race.runners.length + "\">" + (race.distance_y || "—") + "y</td>" : "") +
            "<td>" + runner.trap + ". " + esc(runner.dog) + "</td><td>" + esc(lastThree || "—") +
            "</td><td>" + (best ? n(best, 2) + " s" : "—") + "</td><td>" + model + "</td></tr>";
        });
      });
      html += "</tbody></table></article>";
    });
    el("ui-cards").innerHTML = html || '<p class="hz-meta">No cards published yet.</p>';
  }

  function renderIreland(gri) {
    var s = gri.summary;
    el("ui-ie-figures").innerHTML =
      "<strong>" + s.races + "</strong> races · <strong>" + s.runners + "</strong> runners · <strong>" +
      s.dogs + "</strong> greyhounds · <strong>" + s.tracks + "</strong> tracks · " +
      (s.favourite_win_pct != null ? "favourite won <strong>" + s.favourite_win_pct + "%</strong> of priced races" : "") +
      " · read " + esc(gri.generated_utc.replace("T", " ").replace("Z", " UTC"));

    var meetings = gri.meetings.slice().sort(function (a, b) { return b.date.localeCompare(a.date); });
    var latest = meetings[0];
    if (!latest) return;
    var html = '<p class="hz-meta">' + esc(latest.track_name) + " · " + latest.date + " · " +
      latest.races.length + " races</p>";
    latest.races.slice(0, 6).forEach(function (race) {
      html += '<article class="gh-race"><header><h3>Race ' + race.race_no + " · " + esc(race.grade || "") +
        " · " + (race.distance_y || "?") + "y</h3><span class=\"gh-meta\">" + race.runners.length + " runners</span></header>";
      html += '<table class="gh-table"><thead><tr><th>Pos</th><th>Trap</th><th>Greyhound</th><th>Sire</th>' +
        "<th>Dam</th><th>Time</th><th>Beaten</th><th>SP</th></tr></thead><tbody>";
      race.runners.forEach(function (x) {
        html += "<tr" + (x.pos === 1 ? ' class="is-winner"' : "") + "><td>" + (x.pos || "—") + "</td><td>" +
          (x.trap || "—") + "</td><td>" + esc(x.dog) + "</td><td>" + esc(x.sire || "—") + "</td><td>" +
          esc(x.dam || "—") + "</td><td>" + n(x.time, 2) + " s</td><td>" + esc(x.beaten_by || "—") +
          "</td><td>" + esc(x.sp || "—") + "</td></tr>";
      });
      html += "</tbody></table></article>";
    });
    el("ui-ie-races").innerHTML = html;
  }

  function renderUKDogs(gbgb) {
    var c = gbgb.coverage || {};
    el("ui-uk-figures").innerHTML =
      "<strong>" + (gbgb.races || []).length + "</strong> races · <strong>" + (gbgb.dogs || []).length +
      "</strong> greyhounds · <strong>" + (c.tracks || 0) + "</strong> tracks · " + esc(c.from || "?") +
      " to " + esc(c.to || "?");

    var tracks = (gbgb.tracks || []).slice().sort(function (a, b) { return b.runs - a.runs; }).slice(0, 12);
    var html = '<table class="gh-table"><thead><tr><th>Track</th><th>Runners</th><th>Won from trap 1</th></tr></thead><tbody>';
    tracks.forEach(function (t) {
      html += "<tr><td>" + esc(t.track) + "</td><td>" + t.runs + "</td><td>" + n(t.win_pct, 1) + "%</td></tr>";
    });
    el("ui-uk-tracks").innerHTML = html + "</tbody></table>";

    var dogs = (gbgb.dogs || []).slice().sort(function (a, b) {
      return (b.win_pct || 0) - (a.win_pct || 0);
    }).slice(0, 12);
    var dogHtml = '<table class="gh-table"><thead><tr><th>Greyhound</th><th>Runs</th><th>Wins</th>' +
      "<th>Win %</th><th>Tracks</th><th>Weight</th></tr></thead><tbody>";
    dogs.forEach(function (d) {
      dogHtml += "<tr><td>" + esc(d.dog) + "</td><td>" + d.runs + "</td><td>" + d.wins + "</td><td>" +
        n(d.win_pct, 1) + "%</td><td>" + (d.tracks || 0) + "</td><td>" +
        (d.weight_kg ? n(d.weight_kg, 1) + " kg" : "—") + "</td></tr>";
    });
    el("ui-uk-dogs").innerHTML = dogHtml + "</tbody></table>";
  }

  function renderHorses(horses) {
    var c = horses.coverage || {};
    el("ui-horse-figures").innerHTML =
      "<strong>" + c.runs.toLocaleString() + "</strong> runs · <strong>" + c.horses.toLocaleString() +
      "</strong> horses · <strong>" + c.courses + "</strong> British courses · " + c.from + " to " + c.to;

    function table(rows, key, label, digits) {
      var html = '<table class="gh-table"><thead><tr><th>' + label + "</th><th>Runs</th><th>Mean speed</th></tr></thead><tbody>";
      rows.forEach(function (r) {
        html += "<tr><td>" + esc(String(r[key])) + "</td><td>" + r.runs.toLocaleString() + "</td><td>" +
          n(r.speed, digits) + "</td></tr>";
      });
      return html + "</tbody></table>";
    }
    el("ui-horse-going").innerHTML = table((horses.by_going || []).slice(0, 6), "going", "Going index", 2);
    el("ui-horse-age").innerHTML = table((horses.by_age || []).slice(0, 6), "age", "Age", 2);
    el("ui-horse-distance").innerHTML = table((horses.by_distance || []).slice(0, 6), "band", "Distance", 2);
  }

  function renderRaceCards(cards) {
    var host = el("ui-race-cards");
    if (!host) return;
    host.innerHTML = "";
    if (!cards || !cards.races || !cards.races.length) {
      host.textContent = "No card loaded. Today's cards appear here once the racing feed " +
        "answers; the page says so rather than showing yesterday's runners.";
      return;
    }
    var head = document.createElement("h4");
    head.textContent = "Today's cards, " + cards.race_count + " races";
    host.appendChild(head);

    var stamp = document.createElement("p");
    stamp.className = "ui-note";
    stamp.textContent = (cards.source || "Racing feed") + ", read " + (cards.generated_at || "") +
      ". Runners, jockeys, trainers and form. Nothing here is a tip.";
    host.appendChild(stamp);

    cards.races.slice(0, 30).forEach(function (race) {
      var box = document.createElement("div");
      box.className = "ui-card-race";
      var title = document.createElement("p");
      title.className = "ui-card-race-title";
      title.textContent = (race.course || "?") + " " + (race.off_time || "") +
        " · " + (race.race_name || "") +
        (race.distance ? " · " + race.distance : "") +
        (race.going ? " · " + race.going : "");
      box.appendChild(title);

      var table = document.createElement("table");
      table.className = "ui-table";
      var body = document.createElement("tbody");
      (race.runners || []).forEach(function (runner) {
        var tr = document.createElement("tr");
        [runner.number, runner.horse, runner.jockey, runner.trainer, runner.form,
         runner.odds === null || runner.odds === undefined ? "—" : runner.odds].forEach(function (value) {
          var td = document.createElement("td");
          td.textContent = value === undefined || value === null ? "" : value;
          tr.appendChild(td);
        });
        body.appendChild(tr);
      });
      table.appendChild(body);
      box.appendChild(table);
      host.appendChild(box);
    });
  }

  function renderUKLive(live) {
    var host = el("ui-uk-live");
    if (!host) return;
    host.innerHTML = "";
    if (!live || !live.winners || !live.winners.length) {
      host.textContent = "The GBGB live results feed has not answered yet. " +
        "This block fills itself when it does; it never shows an older day as if it were today.";
      return;
    }
    var head = document.createElement("h4");
    head.textContent = "Latest GBGB results, " + live.winners.length + " winners";
    host.appendChild(head);

    var stamp = document.createElement("p");
    stamp.className = "ui-note";
    stamp.textContent = "Read from the board's public results feed at " + (live.generated_utc || "an unknown time") +
      ". Each row is a winner: the feed carries no beaten runners.";
    host.appendChild(stamp);

    var table = document.createElement("table");
    table.className = "ui-table";
    var thead = document.createElement("thead");
    var hr = document.createElement("tr");
    ["Time", "Track", "Race", "Trap", "Dog", "Class", "Metres"].forEach(function (label) {
      var th = document.createElement("th"); th.textContent = label; hr.appendChild(th);
    });
    thead.appendChild(hr); table.appendChild(thead);

    var body = document.createElement("tbody");
    live.winners.slice(0, 40).forEach(function (w) {
      var tr = document.createElement("tr");
      [w.raceDate + " " + w.raceTime, w.trackName, w.raceNumber, w.trapNumber,
       w.dogName, w.raceClass, w.raceDistance].forEach(function (value) {
        var td = document.createElement("td"); td.textContent = value === undefined ? "" : value;
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
    table.appendChild(body);
    host.appendChild(table);
  }

  Promise.all([
    get("data/sports/gri-results.json").catch(function () { return null; }),
    get("data/sports/gbgb.json").catch(function () { return null; }),
    get("data/sports/horses.json").catch(function () { return null; }),
    get("data/sports/gri-cards.json").catch(function () { return null; }),
    get("data/sports/gri-form.json").catch(function () { return null; }),
    get("data/sports/racing-predictions.json").catch(function () { return null; }),
    get("data/sports/gbgb-live.json").catch(function () { return null; }),
    get("data/sports/race-cards-live.json").catch(function () { return null; })
  ]).then(function (data) {
    var gri = data[0], gbgb = data[1], horses = data[2], cards = data[3], form = data[4], predictions = data[5];
    if (gri) { renderIreland(gri); renderCalibration(gri.meetings); }
    else { el("ui-ie-figures").textContent = "The Irish snapshot did not load."; }
    if (gbgb) renderUKDogs(gbgb);
    else { el("ui-uk-figures").textContent = "The UK snapshot did not load."; }
    renderUKLive(data[6]);
    renderRaceCards(data[7]);
    if (horses) renderHorses(horses);
    else { el("ui-horse-figures").textContent = "The horse snapshot did not load."; }
    if (cards) renderCards(cards, form, predictions);
    else { el("ui-card-figures").textContent = "The cards did not load."; }
  });
})();
