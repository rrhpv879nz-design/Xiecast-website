# XIE second-brain brief

Generated: 2026-12-16T15:42:26Z

Read this before changing the site. It is the compact memory for the owner and the AI team. The full searchable brain is `data/second-brain.json`; the owner's notes are `data/second-brain-journal.json`.

## The plan
- XieCast is the public, evidence-first data site.
- XieFlight is the flight-disruption alert product: warn earlier, label the evidence, and let official status confirm a cancellation.
- XieScan and XieSea read wallets and NFTs directly from public chains.
- The XIE AI layer has five voting workers, one manager and one red team. The manager and red team do not vote.
- Deception and security hardening is a first-class product area. The owner's target is 100 decoy cells.
- The second brain is the shared memory. It is not optional and it is not a replacement for the source file.

## Brand and concepts
- **XIE**: The parent brand. Evidence-first data products, not hype.
- **XieCast**: The public website and data layer: weather, flight, hazards, crypto, NFTs and pedigrees.
- **XieFlight**: Flight disruption alerts that try to warn a passenger before the airport or airline app. Official status confirms a cancellation.
- **XieScan**: A wallet and transaction reader across chains, with no account and no middleman.
- **XieSea**: A multi-chain NFT reader that reads the chains directly, with no key and no marketplace gatekeeper.
- **XIE AI layer**: Five voting workers, one tier-2 manager and one separate red team. The manager proposes; a human approves the send until tier 3 is proven.
- **Deception and security**: Deception hardening and decoy cells. The owner's target is 100 decoy cells.
- **Second brain**: Shared memory for the owner and the AI team: facts, pages, sources, lessons and the owner's journal.

## Test team
- Active: Flight Evidence, Official Board, Timeline, Camera Watch, Memory Keeper, Manager, Red Team.
- No planned agents. The seven active roles are the team.
- Do not claim a planned agent is running.
- Supervisor: the human owner plus the assistant. The manager runs at tier 2: it can coordinate and propose, but a human approves a deploy or a passenger alert.
- Voting: five workers. 5-0 is strong, 4-1 is review, 3-2 or split is escalate, an official contradiction blocks. The red team challenges but does not vote.
- Autonomy: tier 2 now (coordinate and propose). Tier 3 is fix and deploy inside guardrails at a 99.9% reliability target. Do not claim tier 3 early.
- Manager model: strongest deterministic reasoning model, temperature 0, structured JSON and tool use. It runs the schedule and proposes; it does not vote.
- Red-team model: a different model family from the workers and manager, independent context, higher temperature, no access to the manager's conclusion before it forms its own. It challenges; it does not vote.

## Workloads by concept
- **XieFlight** (active): flight-reader → flight-evidence-1, official-check → official-board-2, flight-timeline → official-board-2.
- **XieCamera** (paused): no active workload yet.
- **XieScan** (active): multichain-wallets → memory-5.
- **XieSea** (planned): no active workload yet.
- **Hazards** (active): hazard-live → camera-4.
- **Second brain** (active): memory-keeper → memory-5.
- **Site health** (planned): no active workload yet.
- **XieCrypto** (planned): no active workload yet.
- **XieMarket** (planned): no active workload yet.
- **XieWeather** (active): weather-refresh → camera-4, globe-towns → camera-4.
- **Weather alerts** (planned): no active workload yet.
- **Agriculture weather** (planned): no active workload yet.
- **XieSports** (active): pedigree-research → memory-5, horse-bloodlines → memory-5, greyhound-bloodlines → timeline-3, racing-predictions → timeline-3, racing-odds → timeline-3, racing-results → timeline-3, racing-database → timeline-3, racing-ai-review → red-team-0.
- **XieBrain** (planned): no active workload yet.
- **XieResearch** (planned): no active workload yet.
- **Pricing** (planned): no active workload yet.
- **Data register** (planned): no active workload yet.
- **AI team** (planned): no active workload yet.
- **Site guide** (planned): no active workload yet.
- **XieCamera alerts** (active): camera-snapshot → camera-4, smoke-watch → camera-4, smoke-live → camera-4.
- **XieFlight alerts** (planned): no active workload yet.
- **XieSpace** (planned): no active workload yet.
- **Floods** (active): source-watch → camera-4.
- **XiePower** (active): world-outages → camera-4, globe-power-layer → camera-4.

## Schedule
- 1. `job-flight-reader` → xieflight/flight-reader (flight_reader).
- 2. `job-official-check` → xieflight/official-check (flight_consistency).
- 3. `job-flight-timeline` → xieflight/flight-timeline (flight_timeline).
- 4. `job-camera-registry` → xiecamera/camera-registry (camera).
- 5. `job-memory-keeper` → second-brain/memory-keeper (memory).
- 6. `job-xiescan-wallet` → xiescan/wallet-reader (xiescan).
- 7. `job-xiesea-nft` → xiesea/nft-reader (xiesea).
- 8. `job-hazards-threshold` → hazards/threshold-check (hazards).
- 9. `job-hazard-live` → hazards/hazard-live (hazard_live).
- 10. `job-mobile-alert-relay` → hazards/mobile-alert-relay (none).
- 11. `job-site-health` → site/site-health (site).
- 12. `job-space-data` → xiespace/space-data (space).
- 13. `job-asteroid-watch` → xiespace/asteroid-watch (space_candidates).
- 14. `job-crypto-board` → xiecrypto/coin-board (crypto).
- 15. `job-market-search` → xiemarket/market-search (market).
- 16. `job-weather-board` → xieweather/weather-board (weather).
- 17. `job-weather-refresh` → xieweather/weather-refresh (weather_refresh).
- 18. `job-weather-alerts` → weather-alerts/alert-plan (weather_alerts).
- 19. `job-agriculture` → agriculture/agri-weather (agriculture).
- 20. `job-sports-results` → xiesports/sports-results (sports).
- 21. `job-brain-memory` → xiebrain/brain-memory (brain).
- 21. `job-racing-predictions` → xiesports/racing-predictions (sports).
- 22. `job-racing-odds` → xiesports/racing-odds (sports).
- 22. `job-research-notes` → xieresearch/research-notes (research).
- 23. `job-pricing-tiers` → pricing/tier-page (pricing).
- 23. `job-racing-results` → xiesports/racing-results (sports).
- 24. `job-data-register` → xiedata/data-register (data_register).
- 24. `job-horse-bloodlines` → xiesports/horse-bloodlines (pedigree_horse).
- 24. `job-pedigree-research` → xiesports/pedigree-research (pedigree).
- 25. `job-greyhound-bloodlines` → xiesports/greyhound-bloodlines (pedigree_greyhound).
- 25. `job-team-page` → xie-team/team-page (team).
- 26. `job-globe-towns` → xieweather/globe-towns (weather_towns).
- 26. `job-guide-pages` → xie-guide/guide-pages (guide).
- 26. `job-racing-database` → xiesports/racing-database (sports).
- 27. `job-camera-alerts` → xiecamera-alerts/camera-alert-plan (camera_alerts).
- 27. `job-europe-power` → xieweather/europe-power (power_europe).
- 27. `job-racing-ai-review` → xiesports/racing-ai-review (sports).
- 28. `job-camera-snapshot` → xiecamera-alerts/camera-snapshot (camera_alert_snapshot).
- 28. `job-weather-symbols` → xieweather/weather-symbols (weather_symbols).
- 29. `job-flight-alert-rules` → xieflight-alerts/flight-alert-rules (flight_alerts).
- 29. `job-multichain-wallets` → xiescan/multichain-wallets (multichain_wallets).
- 30. `job-camera-sample` → xiecamera/camera-sample (camera).
- 30. `job-world-power-outages` → xiepower/world-outages (power_world).
- 31. `job-globe-power-layer` → xiepower/globe-power-layer (power_globe).
- 31. `job-red-team` → xieflight/red-team (red_team).
- 32. `job-alert-writer` → xieflight/alert-writer (none).
- 33. `job-smoke-watch` → xiecamera-alerts/smoke-watch (smoke_watch).
- 34. `job-smoke-live` → xiecamera-alerts/smoke-live (smoke_live).
- 35. `job-flood-sources` → floods/source-watch (flood_sources).

The scheduler runs the list in order. After each job it looks at the next pending job and runs it. A job with check `none` waits for a human.

## Today's journal
- **Worldwide hazards, real cameras and real thresholds** (2026-12-15): The owner corrected a Thailand-only framing. The hazard work is worldwide: China, South America, the UK in winter, Ireland and other regions all matter. El Niño is part of the picture. Pattaya is a concrete example: when it rains hard the drains cannot cope and the streets flood. The owner wants real cameras and real thresholds, not placeholder cameras or made-up numbers. A camera must be tied to a real source, a real view and a stated threshold. Do not call the work Thailand-only.
- **Missing airports and the airport/sky view** (2026-12-15): The owner asked for the missing airports and for a view of what is in the sky grouped with what is at the airports. Bristol, Liverpool and Shannon were added, taking the connected boards to twelve. The new airport view combines official board counts, inbound and outbound visible aircraft, and aircraft transmitting on the ground within ten nautical miles. Still missing: Edinburgh, Glasgow, Newcastle, Belfast International, Cardiff, Exeter, Bournemouth, Norwich and Belfast City. Edinburgh, Glasgow and Newcastle sit behind Cloudflare from this host. Belfast and Cardiff use JavaScript widgets. Do not pretend these are connected.
- **Three test lanes now, six AI later** (2026-12-15): The owner wants three AI test lanes while the site is being tested and built, then six AI agents later. The three active lanes are Reader, Consistency and Learner. They read the pages and data, check that the numbers agree, and remember new, known and fixed issues. The planned six-agent team is Reader, Consistency, Learner, Verifier, Writer and Auditor. The second brain is the shared memory for all of them. The three lanes are deterministic today; do not claim they are six independent LLM agents.
- **Second brain decision** (2026-12-15): The second brain is built as a generated, searchable index of facts, pages, data sources, tools, notes and lessons. It is not a replacement for the source file. Every entry names its source. The AI test workflow rebuilds it after every test run. The owner wants the second brain to remember today's conversation so the next session does not repeat the same work or the same mistakes.
- **Open items to carry forward** (2026-12-15): Open items: connect the remaining airports without pretending Cloudflare or widget pages are solved; replace any placeholder camera or threshold with a real source and a stated number; keep the hazard view worldwide, including China, South America, the UK winter, Ireland and El Niño; keep Pattaya drainage flooding visible as a real example; keep the airport/sky grouping current; and grow the test team from three lanes to six only when the extra lanes are real and useful.
- **Memory failure and the fix** (2026-12-15): The assistant built the second brain and then worked as if it did not exist. That is the failure this entry fixes. From now on the session starts with AGENTS.md and data/second-brain-brief.md, or with python3 scripts/build_second_brain.py --brief. The brief carries the XIE brand plan, the active three-lane test team, the six-agent plan, today's journal and the open items. The AI test workflow builds the brain before the test and rebuilds it after, so new lessons are not lost. Do not say a thing is built unless it is in the second brain or in the repository.
- **Back to XieFlight: official check first** (2026-12-15): The owner corrected another drift: the active product is XieFlight, not the camera page. The next step is the official check for every possible ADS-B disruption. scripts/verify_flight_alerts.py now matches each alert to the connected official airport board, writes data/flight-verifications.json, and flight-alerts.html shows the aircraft evidence beside the official status. An alert with no board match stays unverified. A cancellation claim needs the official cancelled status and the source URL. The three test lanes now cover this file, and the flight refresh workflow runs the check every five minutes.
- **One camera agent, two XieFlight agents** (2026-12-15): The owner set the split: one AI owns the camera section, two AIs own XieFlight. The assistant is the supervisor for now. data/ai-workforce.json records the three owners and their scopes. scripts/ai_workforce.py checks each owner and writes data/ai-workforce-report.json. Autonomy is tier 1 (read and report). Tier 2 is propose a fix. Tier 3 is fix and deploy inside guardrails at a 99.9% reliability target. Do not claim tier 3 until it is earned.
- **Separate workloads for each concept** (2026-12-15): The owner asked for a separate workload list for every concept so the AI team can switch between jobs. data/ai-concepts.json now has XieFlight, XieCamera, XieScan, XieSea, Hazards and Second brain. Active workloads have one owner; queued and planned work stays visible. data/ai-workforce.json is a shared pool of three agents. python3 scripts/ai_workforce.py --list shows the board; --assign AGENT CONCEPT/WORKLOAD switches an owner; --auto balances active unowned work. The supervisor still approves any deploy or passenger alert.
- **After one job, check the schedule and do the next** (2026-12-15): The owner added a scheduler rule: when an agent finishes a job in a workload, it must check the schedule automatically and do the next job in the list. data/ai-schedule.json is the ordered list. scripts/ai_workforce.py runs the list, assigns the next job to a free agent with the right skill, records the result and keeps going. In the latest run the team finished the flight reader, official check and camera registry jobs, then picked up the memory-keeper and camera-sample jobs without a new instruction. The alert-writer job stays manual until a human approves a passenger message.
- **Five workers, one manager, one red team** (2026-12-15): The owner chose five voting workers, one separate manager and one separate red-team challenger. The five workers are Flight Evidence, Official Board, Timeline, Camera Watch and Memory Keeper. The manager is tier 2: it runs the schedule, collects the votes and proposes a decision, but it does not vote and cannot send alone. The red team challenges the result and does not vote. Vote rules: 5-0 strong, 4-1 review, 3-2 or split escalate, official contradiction blocks. For the two separate AIs, the manager should be the strongest deterministic reasoning model with structured output and a different model family from the red team; the red team should be a different vendor/model family, higher temperature, independent context and no access to the manager's conclusion before it forms its own. Do not make the red team a voter.
- **Manager and red-team model calls are wired** (2026-12-15): The two separate AIs are now wired through scripts/ai_model_client.py. The manager and red team can use an OpenAI-compatible endpoint, Anthropic or Gemini. Configuration is by environment: XIE_MANAGER_PROVIDER, XIE_MANAGER_API_KEY, XIE_MANAGER_MODEL, XIE_MANAGER_API_URL and the matching XIE_RED_TEAM variables. If the key or model is missing the report says rules_only and the deterministic path runs. The manager can only make the decision more cautious, never less cautious. The red team can add a challenge but cannot vote. Neither can send a passenger alert. A local test server verified both calls and the guardrail: a manager recommendation of block changed a review to block.
- **Two local models downloaded and hash-checked** (2026-12-15): Downloaded two GGUF weights to /workspace/models: Qwen3-8B Q4_K_M (5,027,784,224 bytes, 4.68 GiB) for the manager and Llama 3.1 8B Instruct Q4_K_M (4,920,739,232 bytes, 4.58 GiB) for the red team. Total 9,948,523,456 bytes (9.27 GiB). Both SHA-256 hashes match the Hugging Face LFS metadata and both files start with the GGUF magic bytes. The host has 4 CPU cores, 15 GB RAM and no GPU, so the models are downloaded but not loaded. The 14B manager was deliberately not downloaded: 9.0 GB and too slow without a GPU. Run one model at a time; scripts/serve_local_model.sh starts either endpoint.
- **Both local models ran on the free CPU** (2026-12-15): Built llama.cpp on this host and ran the two verified 8B models through the workforce. The Qwen3-8B manager answered in 55.1 seconds and chose review. The Llama 3.1 8B red team answered in 49.7 seconds and raised a challenge. Workers stayed at 5/5 passing. Generation speed is about 6 tokens per second. The models run one at a time because 15 GiB RAM cannot hold both. The wrapper is scripts/run_local_check.sh.
- **Full local team runs in one report** (2026-12-15): Added --local-team to ai_workforce.py and a scripts/run_local_team.sh wrapper. The runner starts the red-team model, stops it, starts the manager, stops it, and writes one report. Test result: 5/5 workers passing, manager ok, red team ok, vote 5-0 review, 2 minutes 24 seconds on the 4 vCPU host. Each model still runs alone because 15 GiB RAM cannot hold both.
- **Globe basics and the 13 languages** (2026-12-15): The owner asked for the ten agreed globe basics: official warning polygons, flood and river gauges, cyclone areas, air quality, heat stress, rain accumulation, wind, official stations, population exposure, and tsunami/volcano/aurora, plus the radar time slider. They are built in weather-globe-extra.js with data/globe feeds refreshed every 15 minutes. The owner corrected the language point: the 13 languages were a built-in globe dictionary in the original weather page, not Google Translate. weather-globe-i18n.js now holds all 13 and the globe panel is marked notranslate; Google remains for page prose only.
- **AI team: 7 target, 3 in test, separate horse and greyhound** (2026-12-16): Owner correction: the target is 7 agents (5 voting workers, one manager above them, one separate red team). We are testing 3 first and add number 4 only after the first three are stable. Flight Evidence is XieFlight only and must never be assigned under xiesports. Horse racing and greyhound racing are separate lanes and separate pages. The current data still gives five workers jobs, so the three-person test cohort must be marked explicitly. The three are pending owner confirmation; proposed: Flight Evidence (XieFlight), Memory Keeper (horse racing), Timeline (greyhound racing). The workers are rule checks, not models; manager and red team are rules_only.
- **Racing lane is xiesports; XiePower world builder; Wikipedia winners** (2026-12-16): Owner correction: the racing lane is xiesports. XieFlight is flight only and must never be used for horse or greyhound work. Horse racing and greyhound racing stay separate. XiePower now has a world builder that refreshes the country blocks from UK Power Networks, ESB Networks, E-Redes, Elia, Western Power (Western Australia) and Vector (Auckland); the other 69 country blocks are honest no-open-feed blocks, not invented outages. The Vector shape feed has no customer count or restoration time and says so. Race winners and published breeding are collected from named English Wikipedia race pages under CC BY-SA 4.0 into data/sports/wiki-race-winners.json and shown on racing-winners.html. The first pass has 1,981 winner rows, 860 with a published sire or dam, and 623 enriched from winner infoboxes. Images are a separate rights decision; use Wikimedia Commons with a free licence and credit, not Getty or copied news photos.

## Open items
- Open items: connect the remaining airports without pretending Cloudflare or widget pages are solved; replace any placeholder camera or threshold with a real source and a stated number; keep the hazard view worldwide, including China, South America, the UK winter, Ireland and El Niño; keep Pattaya drainage flooding visible as a real example; keep the airport/sky grouping current; and grow the test team from three lanes to six only when the extra lanes are real and useful.

## Where to look
- `AGENTS.md` — repository rules and working notes.
- `second-brain.html` — human search page.
- `ai-tests.html` — current test lanes and lessons.
- `data/second-brain.json` — generated facts, pages, sources, tools, lessons and team.
- `data/second-brain-journal.json` — owner context; edit this when the plan changes.
