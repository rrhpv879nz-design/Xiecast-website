# Launch plan — to 23 December

Two dates matter. **Monday** is the site going live with payments. **Wednesday 23rd**
is the founders mint. They are separate jobs and only one of them is blocked.

## What is already done

- The site: weather boards, hazards board, camera watch, founders crests (100 pieces,
  HD Webb imagery embedded), all pages loading, cache bumped so returning visitors see
  the new build.
- Hazards: floods (England, live, 60 s), earthquakes (USGS, live, 60 s), NASA events
  (live, 5 min), every item with coordinates and a map pin.
- Cameras: 5,587 registered in three networks, with licences recorded, and a watcher
  that measures frames against each camera's own history.
- The always-on worker is written, packaged and documented. It needs a server.
- Terms, privacy and refunds page drafted.

## Sports side

The free-launch decision for XIESports — which sports can honestly appear, and
what each tier means — is recorded in `launch/xiesports-free-launch.md`. Short
version: free at first, paid tiers after the 23rd, and no sport appears on the
site until we hold lawful data for it.

## What is blocked, and on whom

| Item | Blocked on | Why it blocks |
|---|---|---|
| Taking money | Stripe UK account and Payment Link | No rail, no revenue |
| 15-second watch | A server (Hetzner CX22, ~€4.50/mo) | Nothing runs 24/7 without one |
| The mint | Chain, wallet and minting route | No contract, no metadata, no mint page |
| Launch credibility | A domain (e.g. xiecast.co.uk) | github.io looks like a project, not a business |

## The honest verdict

**Monday, site + payments: yes, if Stripe exists by Friday.**
**The 23rd mint: only if the chain and wallet are decided this week.** Minting one
hundred pieces is not a weekend job done blind: it needs a chain, a wallet with gas
money, metadata for each piece, and somewhere to mint. The fast, safe route is a
managed platform (Manifold or OpenSea Studio) rather than a hand-written contract —
fewer ways to lose the money and the art.

## Sequence

1. **Now — you.** Stripe UK account, Lloyds payouts, send the Payment Link.
2. **Now — you.** Hetzner CX22 by PayPal, send the IP. I deploy the worker the same day.
3. **This week — you + me.** Decide chain and wallet. Base is the cheap, sensible
   default: low fees, widely supported. I prepare the 100 metadata files and the mint
   page copy.
4. **Before Monday — me.** Join-and-pay page wired to the Payment Link; legal page
   filled with your trading name; footer links on every page.
5. **Monday — go live.** Site public, payments on, watch running.
6. **Tuesday — me.** Rehearse the mint end to end with one test piece.
7. **Wednesday 23rd — mint.** Founders mint opens.

## What I will not do

- Announce a launch date the payment rail cannot meet.
- Mint without a rehearsal.
- Promise a crest will be worth anything.
