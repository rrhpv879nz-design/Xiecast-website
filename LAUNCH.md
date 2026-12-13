# Launch checklist — xiecast.com

**Status 2026-12-13:** the GitHub Pages preview is live at
https://rrhpv879nz-design.github.io/Xiecast-website/. The domain `xiecast.com`
is owned but still on registrar parking. The switch happens when the site is
launch-ready.

## Before the switch

- [ ] Content freeze on `main`.
- [ ] Confirm which panels must be correct on day one (UV/Air, crypto coin list,
      city data, racing, languages).
- [ ] Run `python3 scripts/verify_launch.py --preview` — expect 0 failed.
- [ ] Pick the switch window. Recommended: after the 06:00 UTC pilot run, not
      during it.

## Switch — owner actions, in this order

1. GitHub → repository Settings → Pages → Custom domain: `xiecast.com` → Save.
2. At the registrar, delete the parking records and add:

   | Type | Host | Value |
   |---|---|---|
   | A | @ | 185.199.108.153 |
   | A | @ | 185.199.109.153 |
   | A | @ | 185.199.110.153 |
   | A | @ | 185.199.111.153 |
   | CNAME | www | rrhpv879nz-design.github.io |

3. Wait for DNS to settle (minutes to a few hours).
4. GitHub → Settings → Pages → enable **Enforce HTTPS** once the certificate is
   issued.
5. Run `python3 scripts/verify_launch.py` — expect 0 failed.
6. Open https://xiecast.com on a phone and check the service worker, a hard
   refresh, the crypto board and XieScan.

## What the verifier checks

- Apex A records are GitHub Pages addresses, not registrar parking.
- `www` resolves.
- TLS certificate is valid and reports its expiry.
- `http` redirects to `https`, and `www` redirects consistently.
- Page title, `en-GB`, manifest link, and the crypto, forecast and XieScan
  markers are present.
- `manifest.webmanifest`, `sw.js`, `app.js`, `style.css` and `xiescan.html`
  return 200.

## Rollback

- Restore the registrar parking records (or the previous A/CNAME values).
- Remove the custom domain in Pages if the certificate is stuck.
- The `github.io` preview keeps serving throughout; the switch never removes it.

## Notes

- Do not switch during the first pilot run.
- Do not collect push subscriptions before the domain is on HTTPS.
- Bump the service worker version on every deploy so stale shells are replaced.
