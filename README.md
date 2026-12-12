# XieCast website

Static public site for XieCast — the weekly UK heavy-rainfall probability
published by XIE. No build step, no dependencies, no external assets:
`index.html` + `style.css` + `app.js` + `data/forecast.json` can be served
by any static host as-is.

## How Monday's issue publishes

The page renders everything from **`data/forecast.json`**. Publishing a
forecast is a file replacement — there is no CMS and no build:

1. The weather pilot engine issues the week's forecast (Mondays 06:00 UTC)
   and writes an issued-state `forecast.json` with this shape:

   ```json
   {
     "status": "issued",
     "issue_date": "2026-12-14",
     "week_start": "2026-12-14",
     "week_end": "2026-12-20",
     "sites": [
       { "site_id": "heathrow", "name": "Heathrow, London",
         "probability": 0.0, "baseline_probability": 0.0,
         "reasons": ["Both models bring a front across the site midweek",
                     "The week's rain clusters on two days instead of spreading out"] }
     ],
     "scores": []
   }
   ```

   (`probability` and `baseline_probability` are the field names the pilot
   engine's issue output uses. The `scores` array is optional; when scored
   weeks exist, append entries such as
   `{ "week_start": "2026-12-14", "brier_score": 0.0, "bss": 0.0, "forecasts": 10 }`
   and the Proof panel updates itself, including the "Week N of 12" line.)

   A site may also carry an optional `reasons` array: up to three short
   plain-English strings explaining the number — the "why this number" line.
   When present, the page renders up to three of them under the card's
   percentage; when absent, nothing extra is rendered. **The pilot team
   should supply reasons with every issue.** The two strings in the example
   above are format examples only, written to show the shape — real reasons
   must come from the issue itself, exactly like the probabilities: never
   invent them, and never reuse an example string for a real site.

2. Drop that file at **`data/forecast.json`**, replacing the shipped
   pre-launch file.
3. The page immediately shows the probabilities as percentages, the
   climatology baseline beside each one, and the issue date. In the
   pre-launch state the cards show only "First forecast: Monday
   14 December, 06:00 UTC" — no placeholder numbers, ever.

## Deployment steps still to do

Each of these is **NOT DONE**:

- [ ] **Choose static hosting** — NOT DONE. Any static host works
      (the pilot's VPS, Netlify, Cloudflare Pages, GitHub Pages, S3, …);
      pick one and upload these files unchanged.
- [ ] **Point xiecast.com DNS at the host** — NOT DONE. The domain is
      registered at Namecheap (order 222009102, registered 11 Dec 2026,
      expires 11 Dec 2027). Add the host's DNS records in the Namecheap
      control panel and wait for propagation.
- [ ] **Replace email signups with a real list** — NOT DONE. For now the
      signup form has no backend and stores nothing: on submit it opens the
      visitor's own email app with a message pre-addressed to
      xieproton@proton.me (subject "Join XieCast", asking for their name and
      the sections that interest them), and signups are handled personally
      by email. Connect `app.js`'s signup handler to a real mailing-list
      endpoint before the list grows beyond what email can handle.
- [ ] **Enable HTTPS on the domain** — NOT DONE (depends on the host
      chosen above; most static hosts issue the certificate
      automatically once DNS points at them).

## Content rules (do not break these when editing)

- Never publish a probability that did not come from the pilot engine's
  issue output. No filler numbers in cards, mock screenshots, or copy.
- The scoring rule in "The Proof" is frozen (Brier score; BSS ≥ 0.10 over
  ≥ 12 weekly cycles / 120 forecasts, plus the calibration check). Do not
  soften it after results arrive.
- Keep the Met Office attribution "Powered by Met Office data" and the
  ECMWF / Copernicus attributions in the footer.
- The five greyed rail sections (Racing, Greyhounds, Markets, Research,
  My Brain) stay marked "coming later" until those products actually
  exist.
