#!/usr/bin/env python3
"""Build transparent runner win probabilities for the cards we actually hold.

The model is a conditional-logit (softmax) fit on the GBGB historical race
deposit. It uses only features that exist both before a race and in the GRI
form pages. It does not use the starting price, because the current cards do
not publish one. Where a country or code has no current card, the output says
unavailable rather than inventing a runner.

Output: data/sports/race-probabilities.json
        data/sports/race-model-evaluation.json
"""
from __future__ import annotations

import datetime as dt
import glob
import json
import math
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "sports"
OUT = DATA / "race-probabilities.json"
EVAL = DATA / "race-model-evaluation.json"
GBGB = DATA / "gbgb.json"
FORM = DATA / "gri-form.json"
RESULTS = DATA / "gri-results.json"
TREE = DATA / "greyhound-family-tree.json"
HORSES = DATA / "horses.json"

FEATURES = [
    "runs_log", "avg_pos", "win_rate", "last_pos", "avg_sect",
    "avg_early", "days_since_log", "same_track", "same_distance",
    "trap_norm", "distance_norm",
]
DEFAULTS = {
    "runs_log": 1.0, "avg_pos": 3.0, "win_rate": 0.2, "last_pos": 3.0,
    "avg_sect": 4.0, "avg_early": 3.0, "days_since_log": 3.0,
    "same_track": 0.0, "same_distance": 0.0, "trap_norm": 0.5,
    "distance_norm": 1.0,
}
EPS = 1e-9


def load(path: Path):
    with path.open(encoding="utf-8") as fh:
        return json.load(fh)


def mean(values):
    return sum(values) / len(values) if values else None


def parse_iso(value):
    try:
        return dt.date.fromisoformat(str(value)[:10])
    except Exception:
        return None


def parse_form_date(value):
    try:
        return dt.datetime.strptime(str(value), "%d-%b-%y").date()
    except Exception:
        return None


def parse_distance(value):
    match = re.search(r"(\d+)", str(value or ""))
    return int(match.group(1)) if match else None


def parse_sp(value):
    text = str(value or "").strip().upper().replace("F", "").replace("J", "")
    if not text or "/" not in text:
        return None
    try:
        a, b = text.split("/", 1)
        return float(a) / float(b) + 1.0
    except Exception:
        return None


def history_features(history, race, runner):
    runs = len(history)
    if runs:
        positions = [r["pos"] for r in history if r.get("pos") is not None]
        sects = [r["sect"] for r in history if r.get("sect") is not None]
        earlies = [r["early"] for r in history if r.get("early") is not None]
        last = history[-1]
        days = (race["date_obj"] - last["date"]).days if last.get("date") else 30
        same_track = 1.0 if last.get("track") == race["track"] else 0.0
        same_distance = 1.0 if last.get("distance") == race["distance"] else 0.0
    else:
        positions, sects, earlies = [], [], []
        days = 30
        same_track = same_distance = 0.0
    return {
        "runs_log": math.log1p(runs),
        "avg_pos": mean(positions) if positions else DEFAULTS["avg_pos"],
        "win_rate": (sum(1 for p in positions if p == 1) / len(positions)) if positions else DEFAULTS["win_rate"],
        "last_pos": positions[-1] if positions else DEFAULTS["last_pos"],
        "avg_sect": mean(sects) if sects else DEFAULTS["avg_sect"],
        "avg_early": mean(earlies) if earlies else DEFAULTS["avg_early"],
        "days_since_log": math.log1p(max(0, days)),
        "same_track": same_track,
        "same_distance": same_distance,
        "trap_norm": (float(runner.get("trap") or 3.0) / 6.0),
        "distance_norm": (float(race.get("distance") or 500) / 500.0),
    }


def vector(features, means, stds):
    return [(features[name] - means[name]) / stds[name] for name in FEATURES]


def fit_conditional_logit(races, epochs=220, learning_rate=0.08):
    n = len(FEATURES)
    weights = [0.0] * n
    for _ in range(epochs):
        gradient = [0.0] * n
        for race in races:
            scores = [sum(w * x for w, x in zip(weights, runner["x"])) for runner in race["runners"]]
            top = max(scores)
            exps = [math.exp(score - top) for score in scores]
            total = sum(exps) or 1.0
            for runner, value in zip(race["runners"], exps):
                error = value / total - (1.0 if runner["won"] else 0.0)
                for i, x in enumerate(runner["x"]):
                    gradient[i] += error * x
        scale = learning_rate / max(1, len(races))
        weights = [w - scale * g for w, g in zip(weights, gradient)]
    return weights


def predict_race(runners, weights, temperature=1.0):
    scores = [temperature * sum(w * x for w, x in zip(weights, runner["x"])) for runner in runners]
    top = max(scores)
    exps = [math.exp(score - top) for score in scores]
    total = sum(exps) or 1.0
    return [value / total for value in exps]


def evaluate(races, weights, temperature=1.0):
    losses, correct, n = [], 0, 0
    for race in races:
        probabilities = predict_race(race["runners"], weights, temperature)
        winner = next((i for i, r in enumerate(race["runners"]) if r["won"]), None)
        if winner is None:
            continue
        losses.append(-math.log(max(EPS, probabilities[winner])))
        top = max(range(len(probabilities)), key=lambda i: probabilities[i])
        correct += 1 if top == winner else 0
        n += 1
    return {
        "races": n,
        "log_loss": round(sum(losses) / len(losses), 4) if losses else None,
        "top_pick_win_pct": round(100.0 * correct / n, 1) if n else None,
        "uniform_log_loss": round(math.log(max(2, len(races[0]["runners"]))), 4) if races else None,
    }


def build_training():
    data = load(GBGB)
    races = []
    for item in data.get("races", []):
        date_obj = parse_iso(item.get("date"))
        if not date_obj:
            continue
        races.append({
            "date_obj": date_obj,
            "track": item.get("track"),
            "distance": item.get("distance"),
            "runners": item.get("runners", []),
        })
    races.sort(key=lambda r: (r["date_obj"], str(r["track"]), str(r["distance"])))
    history = {}
    for race in races:
        for runner in race["runners"]:
            features = history_features(history.get(runner.get("dog"), []), race, runner)
            runner["features"] = features
            runner["won"] = runner.get("pos") == 1
        for runner in race["runners"]:
            history.setdefault(runner.get("dog"), []).append({
                "date": race["date_obj"], "track": race["track"], "distance": race["distance"],
                "pos": runner.get("pos"), "sect": runner.get("sect"),
                "early": runner.get("early_rank"),
            })
    raw = [r["features"] for race in races for r in race["runners"]]
    means = {name: mean([row[name] for row in raw]) or DEFAULTS[name] for name in FEATURES}
    stds = {}
    for name in FEATURES:
        values = [row[name] for row in raw]
        avg = means[name]
        variance = sum((v - avg) ** 2 for v in values) / max(1, len(values))
        stds[name] = math.sqrt(variance) or 1.0
    for race in races:
        for runner in race["runners"]:
            runner["x"] = vector(runner["features"], means, stds)
    split = max(1, int(len(races) * 0.8))
    train, test = races[:split], races[split:]
    test_weights = fit_conditional_logit(train)
    calibration, holdout = test[:len(test) // 2], test[len(test) // 2:]
    best_temperature, best_loss = 1.0, None
    for temperature in [0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1.0, 1.1, 1.2]:
        score = evaluate(calibration, test_weights, temperature)["log_loss"]
        if score is not None and (best_loss is None or score < best_loss):
            best_temperature, best_loss = temperature, score
    raw = evaluate(holdout, test_weights, 1.0)
    calibrated = evaluate(holdout, test_weights, best_temperature)
    metrics = dict(calibrated)
    metrics["raw_log_loss"] = raw.get("log_loss")
    metrics["temperature"] = best_temperature
    metrics["calibration_races"] = len(calibration)
    metrics["train_races"] = len(train)
    metrics["test_races"] = len(holdout)
    final_weights = fit_conditional_logit(races)
    return {
        "races": len(races),
        "train_races": len(train),
        "test_races": len(test),
        "means": means,
        "stds": stds,
        "weights": final_weights,
        "temperature": best_temperature,
        "metrics": metrics,
        "features": FEATURES,
    }


def form_history(runs):
    history = []
    for run in runs or []:
        history.append({
            "date": parse_form_date(run.get("date")),
            "track": run.get("track"),
            "distance": parse_distance(run.get("distance")),
            "pos": run.get("position"),
            "sect": None,
            "early": None,
        })
    return sorted([h for h in history if h["date"]], key=lambda h: h["date"])


def load_tree():
    data = load(TREE)
    by_name = {}
    for node in (data.get("dogs") or {}).values():
        if node.get("name"):
            by_name[str(node["name"]).strip().upper()] = node
    return by_name


def pedigree_for(name, tree):
    node = tree.get(str(name).strip().upper())
    if not node:
        return {"found": False, "verified_parents": 0, "ancestors": 0, "shared": 0}
    parents = [node.get("sire"), node.get("dam")]
    verified = sum(1 for parent in parents if parent and parent.get("confidence") == "verified")
    ancestors = node.get("ancestors") or []
    ids = {str(a.get("id")) for a in ancestors if a.get("id")}
    return {"found": True, "verified_parents": verified, "ancestors": len(ancestors), "ids": ids}


def build_current(model):
    data = load(FORM)
    tree = load_tree()
    races_out = []
    for race in data.get("races", []):
        date_obj = parse_iso(race.get("date"))
        if not date_obj:
            continue
        runners = []
        for dog in race.get("dogs", []):
            history = form_history(dog.get("runs"))
            fake_race = {"date_obj": date_obj, "track": race.get("track"), "distance": race.get("distance_y")}
            features = history_features(history, fake_race, dog)
            positions = [r["pos"] for r in history if r.get("pos") is not None]
            last = history[-1] if history else None
            form = {
                "runs": len(history),
                "wins": sum(1 for p in positions if p == 1),
                "avg_pos": round(mean(positions), 2) if positions else None,
                "last_pos": positions[-1] if positions else None,
                "days_since": (date_obj - last["date"]).days if last and last.get("date") else None,
                "same_track": bool(last and last.get("track") == race.get("track")),
                "same_distance": bool(last and last.get("distance") == race.get("distance_y")),
            }
            runners.append({
                "trap": dog.get("trap"), "dog": dog.get("dog"),
                "features": features, "history": history, "form": form,
                "pedigree": pedigree_for(dog.get("dog"), tree),
            })
        if not runners:
            continue
        for runner in runners:
            runner["x"] = vector(runner["features"], model["means"], model["stds"])
        probabilities = predict_race(runners, model["weights"], model.get("temperature", 1.0))
        ancestor_sets = [r["pedigree"].get("ids", set()) for r in runners]
        for i, runner in enumerate(runners):
            shared = 0
            for j, other in enumerate(ancestor_sets):
                if i != j:
                    shared = max(shared, len(runner["pedigree"].get("ids", set()) & other))
            runner["pedigree"]["shared"] = shared
            runner["pedigree"].pop("ids", None)
            runner["win_prob"] = round(probabilities[i], 4)
            runner["fair_odds"] = round(1.0 / max(EPS, probabilities[i]), 2)
        ranked = sorted(runners, key=lambda r: r["win_prob"], reverse=True)
        for rank, runner in enumerate(ranked, 1):
            runner["rank"] = rank
        races_out.append({
            "date": race.get("date"), "track": race.get("track"), "race_no": race.get("race_no"),
            "grade": race.get("grade"), "distance_y": race.get("distance_y"),
            "source": "Greyhound Racing Ireland public race card and form",
            "market_available": False,
            "runners": [{k: v for k, v in runner.items() if k not in ("features", "x", "history")} for runner in sorted(runners, key=lambda r: r["trap"] or 0)],
        })
    return races_out


def load_results():
    by_key = {}
    paths = [RESULTS] + sorted(Path(DATA / "results-archive").glob("*.json"))
    for path in paths:
        try:
            data = load(path)
        except Exception:
            continue
        for meeting in data.get("meetings", []):
            for race in meeting.get("races", []):
                key = (meeting.get("date"), meeting.get("track"), race.get("race_no"))
                by_key[key] = race
    return by_key


def evaluate_current(races_out):
    results = load_results()
    rows = []
    for race in races_out:
        result = results.get((race["date"], race["track"], race["race_no"]))
        if not result:
            continue
        winners = [r for r in result.get("runners", []) if r.get("pos") == 1]
        if not winners:
            continue
        winner = winners[0].get("dog")
        probabilities = {r["dog"]: r["win_prob"] for r in race["runners"]}
        if winner not in probabilities:
            continue
        top = max(race["runners"], key=lambda r: r["win_prob"])
        rows.append({
            "date": race["date"], "track": race["track"], "race_no": race["race_no"],
            "winner": winner, "model_top": top["dog"], "winner_prob": probabilities[winner],
            "model_top_prob": top["win_prob"], "hit": top["dog"] == winner,
        })
    if not rows:
        return {"settled_races": 0, "log_loss": None, "top_pick_win_pct": None, "note": "No settled race matched the current cards yet."}
    return {
        "settled_races": len(rows),
        "log_loss": round(sum(-math.log(max(EPS, r["winner_prob"])) for r in rows) / len(rows), 4),
        "top_pick_win_pct": round(100.0 * sum(1 for r in rows if r["hit"]) / len(rows), 1),
        "rows": rows,
        "note": "Scored only on races where a published result matched the card.",
    }


def main():
    model = build_training()
    races = build_current(model)
    evaluation = evaluate_current(races)
    horse = load(HORSES)
    tree = load(TREE)
    tree_stats = tree.get("stats") or {}
    current_tree_matches = sum(1 for race in races for runner in race["runners"] if runner["pedigree"].get("found"))
    output = {
        "schema": 1,
        "kind": "sports-signal-race-probabilities",
        "generated_utc": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": "GBGB historical deposit + Greyhound Racing Ireland public cards and form",
        "model": {
            "type": "conditional logit (softmax)",
            "target": "win probability per runner",
            "training": {"races": model["races"], "train_races": model["train_races"], "test_races": model["test_races"]},
            "metrics": model["metrics"],
            "temperature": model.get("temperature", 1.0),
            "features": model["features"],
            "coefficients": {name: round(w, 4) for name, w in zip(model["features"], model["weights"])},
            "limits": [
                "Trained on the GBGB historical deposit, not on a live UK card.",
                "Current GRI cards have no live starting price, so the model is not compared with a market.",
                "Pedigree is shown as verified-parent coverage, not used as a performance claim.",
                "The model predicts a winner probability, not a guaranteed result.",
            ],
        },
        "coverage": {
            "ireland_greyhounds": {"available": True, "races": len(races), "runners": sum(len(r["runners"]) for r in races), "source": "GRI public cards"},
            "uk_greyhounds": {"available": False, "reason": "The GBGB live feed returns winners only and the current cards are not connected."},
            "uk_horses": {"available": False, "reason": "No current UK horse race cards; the horse archive is historical aggregate data, not a runner card."},
            "ireland_horses": {"available": False, "reason": "No current Irish horse race cards with runners in the repository."},
            "horse_archive_rows": horse.get("coverage", {}).get("runs") or horse.get("coverage", {}).get("rows"),
        },
        "pedigree_tree": {
            "nodes": tree_stats.get("nodes"),
            "edges": tree_stats.get("edges"),
            "verified_edges": tree_stats.get("verified_edges"),
            "current_gri_matches": current_tree_matches,
            "note": "The existing tree is a GBGB tree. Current GRI card dogs do not match it yet; no parent is invented to fill the gap.",
        },
        "races": races,
        "evaluation": evaluation,
        "note": "Probabilities are experimental and do not beat the market until the evaluation says so. No runner is invented.",
    }
    OUT.write_text(json.dumps(output, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    EVAL.write_text(json.dumps(evaluation, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"wrote {OUT} with {len(races)} races; model test {model['metrics']}")


if __name__ == "__main__":
    main()
