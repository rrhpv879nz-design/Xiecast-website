# XIESports — free launch, then tiers

**Decided:** 13 December 2026
**Owner:** Mark Laverty
**Status:** recorded, not yet approved for execution

This records what was discussed: open the sports side **free** at first, to earn
trust and gather users, then introduce paid tiers around the 23rd when payment
and the company side are ready. It also records, honestly, what each sport can
actually show on day one.

## The rule that governs this document

Free access is easy. Having something true to show is the hard part. A free page
that predicts six sports with no data behind it does not earn trust — it spends
the only trust we have. So the launch scope below is set by **what data we
lawfully hold**, not by what would look impressive on a Monday.

## Scope on day one

| Sport | Data we hold today | What can honestly go live Monday |
|---|---|---|
| Horse racing | Source catalogue only (21 leads), no ingested races | A **results/fixtures relay** from an open source, clearly labelled, no predictions |
| Greyhounds | Research only (pilot selected, nothing ingested) | Nothing until the first lawful source is connected |
| Football | Starter domain records, no fixtures | Fixtures relay from an open feed, no predictions |
| American football | Nothing — module explicitly not built | Nothing. Do not display it |
| Darts | Nothing | Nothing |
| Snooker | Nothing | Nothing |

A page that shows a sport with no data is worse than no page. Empty is honest;
invented is not.

## What "free" means here

- **Free tier:** the weather and hazard boards, the camera watch, and any sports
  board we can populate from open sources. No account needed to look.
- **Founder tier (£29, once):** founders crest, founder pricing for life, first
  say on what is built, and access to the paid boards when they exist.
- **Later paid tiers:** only for things that cost us money to run and can be
  shown to work — licensed race data, model outputs with a published track
  record, alerts.

Nothing goes behind a paywall until it has been free long enough to be checked by
real users, and nothing is sold on a promise.

## What must be true before a sport appears

1. A lawful source, with the licence recorded next to it.
2. The fields we display actually present in that source.
3. A note on the page saying where it came from and how old it is.
4. A test that the page renders when the source is down.

## Data the AI research seats should return, per sport

For each sport, and each candidate source:

- Publisher, URL, licence, and whether commercial display is permitted
- Update frequency, latency, and whether historical results are included
- Fields present: fixtures, participants, results, prices, statistics
- Cost: free, key-required, or paid (with the price)
- Verdict: **use**, **hold**, or **reject**, with the reason

Unknown rights is a hold, not a maybe. A software licence is not a data licence.

## Sequence

1. Connect one lawful source for one sport and show it live, labelled.
2. Repeat for the next sport only when the first is stable.
3. Keep everything free until the 23rd, then open founder membership.
4. Introduce paid tiers only against things that demonstrably work.
