# 0004: The web version stays free, as a taster for the app

- **Status:** Accepted
- **Date:** 2026-12-01
- **Evidence:** [milestone 4, T5](../milestone-4.md#t5-about-privacy-policy-and-support), open question 1

## Context

Skyloom for iPhone and iPad is $1.99, paid up front. The same build already runs on the web, and T5 puts a website at `skyloom.kylewillett.com` for the privacy policy and support page that the App Store listing needs. A free web version at the same address could undercut the app. The alternatives were to trim it, or to host only the two pages until milestone 5.

## Decision

**The web app stays at the root of skyloom.kylewillett.com, free and whole.** It's the best demo of Skyloom, it's what milestone 5's landing page is built on, and what the app adds is native and can't be had on the web:

- playing with the screen locked, with Lock Screen and Control Center controls,
- the share sheet, with clips saved to Photos,
- the app itself, on the home screen and offline.

The web version's About sheet says so. Once the App Store record exists (milestone 4, T6), it links to the app, and milestone 5's landing page and Smart App Banner do the same more visibly.

The site has no analytics, so the privacy policy can say Skyloom collects nothing, on the web as in the app.

## Consequences

- `npm run deploy` publishes the web app along with the two pages.
- The web version's About sheet has a note that the iOS app hides.

## When to revisit

If App Analytics in milestone 5 shows visitors trying the web version and not buying, trim it to a shorter taster, such as one mood and no recording.
