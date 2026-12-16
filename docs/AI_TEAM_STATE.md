# AI team state — read first

Last updated: 2026-12-16

This is the short, current answer. It exists so the owner does not have to repeat it when a chat fills up.

## The target structure

**7 agents in total:**

- **5 voting workers:** Flight Evidence, Official Board, Timeline, Camera Watch, Memory Keeper.
- **1 manager above them.**
- **1 separate red team.**

The manager and red team do **not** vote. The five workers vote together:
5-0 strong, 4-1 review, 3-2 or split escalate, official contradiction blocks.

## The current test rule

We are **testing 3 first**. Number 4 is added only after the first three are stable.

The three are **not yet confirmed in writing**. The proposed three are:

1. **Flight Evidence** — XieFlight only.
2. **Memory Keeper** — horse racing only.
3. **Timeline** — greyhound racing only.

Official Board and Camera Watch are held as staged roster until the fourth is approved.

Do not treat the proposed three as final until the owner confirms them.

## Hard separation rules

- **Flight Evidence is not a racing worker.** It belongs to XieFlight only. Never assign it under `xiesports`.
- **Horse racing and greyhound racing are separate lanes and separate pages.** Never mix their records.
  - Horse: `pedigrees.html` and the horse section of `uk-ireland.html`.
  - Greyhound: `greyhounds.html`, `greyhound-pedigrees.html` and the greyhound section of `uk-ireland.html`.
- The three lanes are **work assignments**, not three models.

## Current ownership in the data

- Flight Evidence -> `xieflight/flight-reader`.
- Official Board -> `xieflight/official-check` and `xieflight/flight-timeline`.
- Memory Keeper -> `xiesports/horse-bloodlines` and `xiesports/pedigree-research`.
- Timeline -> `xiesports/greyhound-bloodlines`, `racing-predictions`, `racing-odds`, `racing-results` and `racing-database`.
- Camera Watch -> camera workloads.
- Red Team -> `xiesports/racing-ai-review` and flight red-team checks.

This is still five workers with jobs. It does **not** yet enforce the three-person test cohort. The next correction is to mark the test cohort and stop scheduling the staged workers.

## Models versus workers

The five workers are **deterministic rule checks**, not models.

The manager and red team model slots are currently `rules_only`. In this container there are no `XIE_MANAGER_*` or `XIE_RED_TEAM_*` keys and `/workspace/models` is not present. Do not say three models were used when only rule checks ran.

## Job list and last results

`data/ai-schedule.json` has **49 jobs**: 46 pending, 3 paused.

Pending is the queue state, not a result. Results are written to `data/ai-workforce-report.json`, and a later run of another concept overwrites that file.

Last measured runs:

- XieFlight: 3/3 worker jobs pass; one red-team challenge; decision review.
- Racing: 5/8 pass. Predictions, odds, results and database pass. Horse bloodlines, horse pedigree research and greyhound bloodlines fail on missing or too-shallow data.

## XieFlight page fact

`flight-alerts.html` is live and shows official airport delays and cancellations separately from ADS-B evidence.

At the last check: 20 official disruptions (15 delayed, 5 cancelled), 0 of 20 matched an ADS-B alert, and no ADS-B lead time was measured. The page does not claim to have beaten the airport.

## The correction to remember

Earlier I wrongly:

- called workers “models”;
- put Flight Evidence under `xiesports`;
- treated horse racing and greyhound racing as one racing lane;
- treated the five-worker roster as the active test team.

Do not repeat those mistakes.
