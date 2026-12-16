# XieAgricultural — product design and build brief

Status: draft for owner review, 16 December 2026.
Owner: XieCast / Xie Intelligence.
Working page: `agriculture.html` (brand: XieAgricultural).
No payment is taken by this page. No farm-specific recommendation is live.
No paid data source is used until its commercial rights are cleared in writing.

## 1. The product in one page

XieAgricultural is a separate farm decision-support product built on the XieWeather
globe and the hazard data pipeline. It answers four practical questions:

1. When is the next lower-risk spray window for this field?
2. Is the crop under water stress, and is the soil drying or refilling?
3. Where is surface water, rainfall and drought stress around a smallholder farm?
4. What changed since yesterday, and why does the recommendation say that?

It is decision support, not a pesticide label, not an agronomic prescription, and not
a guarantee. The product never tells a farmer to spray. It ranks windows and explains
the reasons. The farmer or agronomist decides.

## 2. Who pays and who does not

Two paid tiers, one free safety tier.

| Tier | Who it is for | Planned scope | Planned price |
| --- | --- | --- | --- |
| Free — Water & Safety | Smallholders in low-income and lower-middle-income countries; any farmer who cannot pay | 3-day spray-window view, rain, soil-moisture context, drought and surface-water links, one field, local-language later | £0, no card |
| Small Farm | Small commercial farms and co-operatives | 3 fields, 7-day spray windows, alerts, field notes, offline/SMS later, local language | Planning range £12/month or £60/season; not charged |
| Commercial / Industrial | Larger farms, agronomists, co-operatives and integrators | Unlimited fields, 14-day windows, API, agronomist seats, audit trail, SLA, integrations | Quoted; planning range from £250/month; not charged |

Free-for-poor rule:

- Free tier is for eligible low-income and lower-middle-income countries and
  smallholders under a published farm-size threshold.
- Eligibility is checked by country and farm size, not by a payment card.
- The free tier keeps the safety and water information. It is not a degraded
  advertisement.
- No personal farm data is sold. No advertising inside the free safety view.
- A paid tier may add depth, history, integrations and support. It must not remove
  the free safety warning.

Payments are a Tier 3 action. No card is taken before 24 December 2026, before
Stripe is wired, and before the commercial data rights and terms are signed.

## 3. The short spray window: what it actually is

The window farmers talk about is usually the **Delta T** window, not an infrared
picture on its own.

Delta T is the gap between air temperature and wet-bulb temperature. A commonly used
field guide is:

- Delta T about 2–8 °C is workable for many products.
- About 2–5 °C is often preferred.
- Below about 2 °C: slow drying, large droplets, run-off risk.
- Above about 8 °C: rapid evaporation, small droplets, drift risk.

The window also depends on:

- wind speed at the nozzle, not at the nearest town;
- temperature inversion risk (very light wind, clear night, stable air);
- rain-free period required by the product label;
- leaf wetness and humidity;
- droplet size and nozzle;
- buffer zones, water bodies, bees, neighbours and local law.

The product must show a **range** and the reasons, not a single "perfect" minute.
Every product label is different. The label always wins.

## 4. What infrared and satellite data can and cannot do

Thermal infrared (TIR) satellites measure **surface or canopy temperature**. They do
not measure the air temperature at the sprayer, the wind at the nozzle, or the
near-surface air-temperature profile that defines an inversion.

What TIR is good for:

- canopy temperature and crop water stress;
- evapotranspiration and irrigation scheduling;
- frost risk at field scale;
- surface-water temperature and some disease/leaf-wetness context;
- checking whether a field is warmer or cooler than its neighbours.

What TIR cannot do alone:

- certify a spray window;
- replace a farm weather station or a temperature-profile measurement;
- see the pesticide label, nozzle, boom height or local buffer;
- guarantee no drift.

Therefore the spray score fuses:

1. hourly weather forecast (temperature, humidity, dew point, wind, gusts, rain, cloud);
2. a satellite canopy-temperature and evapotranspiration layer where available;
3. an inversion proxy from wind, cloud and night-time, flagged as a proxy;
4. an on-farm sensor or a model profile when the customer has one;
5. the product label and local rules, entered by the farmer or agronomist.

The first working demo uses the hourly forecast and the proxy. It does not pretend the
proxy is a measured inversion.

## 5. Indicators for the first product

| Indicator | Question it answers | Source | Status |
| --- | --- | --- | --- |
| Delta T | Is the air too dry or too humid for the droplet? | Forecast temperature and humidity; on-farm sensor later | Demo now |
| Wind and gust | Will the spray drift or fail to land? | Forecast wind; on-farm sensor later | Demo now |
| Rain-fast window | Will rain wash the product off? | Forecast rain; label interval | Demo now, generic 6 h rule |
| Inversion proxy | Is the air too stable near the ground? | Wind < 4 km/h + cloud < 30% + night; model profile later | Demo now, clearly labelled proxy |
| Leaf-wetness / humidity | Is the leaf wet and disease pressure high? | Humidity now; leaf-wetness sensor later | Demo now, humidity only |
| Canopy temperature | Is the crop hotter than the air? | Sentinel-3 SLSTR, Landsat TIRS, ECOSTRESS | Planned |
| ET and soil moisture | Is the field drying out? | ECOSTRESS, SMAP, WaPOR, model | Planned |
| Surface water | Where is water standing or missing? | Sentinel-1 SAR, Sentinel-2 NDWI, JRC Global Surface Water | Free-tier design |
| Drought stress | Is the season unusually dry? | GPM rain, SMAP soil moisture, GRACE-FO groundwater trend | Free-tier design |
| Disease / pest risk | Is the weather favouring infection or hatch? | Leaf wetness, temperature, degree days, local models | Planned with agronomist |

Every indicator must show its source, timestamp, resolution and confidence. A missing
feed shows "unknown", never a green "safe".

## 6. AI design and guardrails

AI is used for ranking and explanation, not for autonomous spraying.

- Quality control: cloud masking, outlier checks, gap filling, sensor drift.
- Fusion: combine forecast, satellite, farm sensor and label rules.
- Ranking: score each 1–3 hour block for spray suitability and show the reasons.
- Explanation: "Better because Delta T is 3.1 °C, wind 7 km/h, no rain for 6 h; caution
  because the inversion proxy is active."
- Uncertainty: show confidence and the data age. Low confidence means "check a local
  sensor", not "spray now".
- Human review: commercial recommendations are reviewed by an agronomist before the
  pilot expands.
- No hidden model: the farmer can see which input changed the answer.
- Validation: false-alarm and missed-window rates against farm logs and agronomist
  review. No claim of yield increase until measured.

## 7. Free water search for smallholders

Satellites cannot find a underground well or guarantee drinking water. They can show:

- surface water extent and seasonal change: Sentinel-1 SAR, Sentinel-2 NDWI, JRC Global
  Surface Water;
- rainfall: GPM and forecast rain;
- soil moisture: SMAP and model soil moisture;
- groundwater storage trend: GRACE-FO, coarse and slow;
- vegetation and drought stress: Sentinel-2 NDVI, anomalies;
- existing water points: WPDx and local partner data, where licensed.

The free tier shows likely water, drought stress and links to local services. It does
not promise a well. A local partner or government service must verify any drinking-water
decision. The free tier is not a lead-capture advert; it is a safety and water service.

## 8. Data rights gate

The paid tier must not be built on a free API that forbids commercial use.

| Source | Use | Rights status | Action |
| --- | --- | --- | --- |
| Open-Meteo free API | Demo and free page only | Free API is for non-commercial use; data attribution required. The data page states CC BY 4.0. | Paid production must use a paid Open-Meteo plan, ECMWF Open Data, or another cleared feed. Get written confirmation. |
| MET Norway demo fallback | Hourly forecast when Open-Meteo is rate-limited | Free with attribution; confirm commercial terms | Demo only until paid terms are confirmed |
| Open-Meteo paid plan | Paid production | Commercial plan; confirm plan terms | Budget and sign before launch |
| Copernicus Sentinel-1/2/3 | Surface water, optical, thermal | Free, full and open access; commercial use allowed with attribution under the Copernicus data policy | Verify the exact legal notice and attribution wording |
| Landsat 8/9 | Thermal and optical | USGS public domain | Use with attribution |
| NASA MODIS, VIIRS, ECOSTRESS, SMAP, GRACE-FO, GPM | Thermal, ET, soil moisture, groundwater, rain | NASA open data; public domain unless a partner dataset says otherwise | Verify each dataset and citation |
| FAO WaPOR | ET and soil moisture | Free, but the licence may restrict commercial use | Free tier only until cleared in writing |
| JRC Global Surface Water | Surface-water history | Copernicus/JRC; verify licence | Free tier and paid only after check |
| WPDx water points | Existing water points | Check the current licence and attribution | Free tier only until cleared |
| Farm weather station | Local wind, temperature, leaf wetness | Customer-owned | Written customer permission |
| Pesticide label | Rain-fast interval, buffer, dose | Manufacturer and local regulator | Farmer/agronomist enters; product never overrides |

The gate is simple: no paid launch until every paid-tier source has a written
commercial right and an attribution line. The free safety tier may use free sources
that allow it.

## 9. Architecture

Phase 0 (this build):

- static `agriculture.html` page;
- a browser demo that reads the Open-Meteo hourly forecast for a selected region,
  with a MET Norway fallback when Open-Meteo is rate-limited;
- Delta T, wind, rain, inversion proxy and a 48-hour timeline;
- tier cards, free-water panel, data-rights table and roadmap;
- no payment, no account, no farm data storage.

Phase 1:

- Python ingestion for Sentinel-3 SLSTR, Landsat TIRS and ECOSTRESS through STAC/COG;
- cloud masking, canopy temperature and ET layers;
- field boundaries and a farm profile;
- spray model validation with agronomists and 5–10 pilot farms;
- GitHub Actions for scheduled refresh and data checks.

Phase 2:

- smallholder free tier with SMS/USSD/WhatsApp later;
- local languages and offline cache;
- partner network for water and extension;
- paid small-farm tier with alerts and field notes;
- impact measurement: windows used, drift complaints, water trips avoided.

Phase 3:

- commercial API and integrations;
- agronomist seats and audit trail;
- SLA, insurance and enterprise contracts;
- country-by-country legal review.

## 10. Build plan and acceptance tests

First 30 days:

- publish the design and the demo page;
- confirm Open-Meteo paid plan, Copernicus attribution and NASA dataset terms;
- appoint an agronomist reviewer;
- run 5 farm pilots and compare the score with farm logs.

First 90 days:

- add one thermal satellite layer and one ET/soil-moisture layer;
- validate the spray score against at least 100 spray events;
- publish false-alarm and missed-window rates;
- test the free tier in one low-income country with a local partner.

Acceptance tests:

- Every window shows source, time, confidence and reasons.
- No window is labelled "perfect" or "guaranteed".
- The product never overrides the pesticide label.
- A missing feed shows "unknown", not green.
- The free tier keeps the safety and water view.
- Paid data has a written commercial right.
- A farmer can disagree and record why; the feedback is stored.
- The page works on a low-end phone and a slow connection.
- No card is charged before the legal and payment gates pass.

## 11. What is deliberately not claimed

- That infrared alone can pick a spray minute.
- That the demo is a validated agronomic model.
- That satellite can find a well or guarantee water.
- That the paid tier will increase yield.
- That a global free tier can run without partners and funding.
- That the current page is a live commercial offer.

## 12. Sources to verify before the paid launch

- Open-Meteo licence: https://open-meteo.com/en/licence
- Open-Meteo pricing: https://open-meteo.com/en/pricing
- Copernicus data policy and Sentinel legal notice:
  https://www.esa.int/Applications/Observing_the_Earth/Copernicus/Sentinel_data_policy
- Sentinel-3 SLSTR: https://sentinel.esa.int/web/sentinel/missions/sentinel-3
- Landsat data: https://www.usgs.gov/landsat-missions/landsat-data-access
- NASA Earthdata: https://www.earthdata.nasa.gov/
- ECOSTRESS: https://ecostress.jpl.nasa.gov/
- SMAP: https://smap.jpl.nasa.gov/
- GRACE-FO: https://gracefo.jpl.nasa.gov/
- GPM: https://gpm.nasa.gov/
- FAO WaPOR: https://www.fao.org/wapor
- JRC Global Surface Water: https://global-surface-water.appspot.com/
- WPDx: https://www.waterpointdata.org/
- GRDC Delta T and spray timing:
  https://grdc.com.au/resources-and-publications/grdc-update-papers/tab-content/grdc-update-papers/2016/02/delta-t-and-spray-timing
- Spray drift and inversion guidance: check the local extension service and regulator
  for the target country before publishing a recommendation.

## 13. Manager's recommendation

Build the page and the demo now. Do not sell it yet.

The strongest first product is not a global satellite spray oracle. It is a clear,
honest spray-window and water-stress board for a defined pilot region, with a named
agronomist, a paid weather feed, one thermal satellite layer, and a free smallholder
water view. Prove the window against farm logs. Then add the commercial tier.

The free-for-poor tier is a product decision, not a marketing line. It needs a
funding source, a partner, and a published eligibility rule. The paid commercial tier
funds it. The free safety and water view is never degraded to sell the paid tier.

Owner decisions needed:

1. Approve the two paid tiers and the free-for-poor rule.
2. Approve the pilot countries and the first agronomist reviewer.
3. Approve the paid weather data budget and the satellite ingestion budget.
4. Confirm no payment is taken before 24 December 2026 and the legal gates.
5. Choose the first pilot region and the first 5 farms.
