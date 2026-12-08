# Progress

## Optional treatment visuals and quiet empty results (2026-12-08)
- Reproduced the reported treatment-image gap: the original request returned 18 text results and no images. An explicit visual-search request returned three structured images and two website citations; Chromium loaded all three original public assets. Exactly two approved Responses requests were used, reporting five underlying searches total. No book calls, generated diagrams or production changes.
- Web input/instructions now explicitly seek relevant published visuals when useful, accepting treatment/repair/rehabilitation illustrations alongside preferred flowcharts. Images are optional: zero, one or two can be appropriate; three remains only a maximum. No image-only retry or extra model/tool-call budget.
- Empty results no longer emit the no-images notice. The frontend hides empty galleries and legacy no-image notices in saved answers, retaining cited text and genuine image-load fallbacks. Verified the final optional-image changes with 139 unit tests, three focused desktop/mobile/history browser scenarios, lint/types, both builds and artifact checks; four-known-secret scan found zero leaks across 123 source/build files. The final optional/quiet-empty wording was verified offline, not with further paid calls.

## PR #30 review: local-network image hostnames (2026-12-08)
- Blocked `home.arpa` and all its subdomains in the shared image/source/thumbnail URL schema, using exact-host/suffix boundaries without blocking unrelated hostnames containing that text. Invalid provider images/source pages are dropped; invalid optional thumbnails are omitted while safe cited text/images remain available.
- Reproduced the bypass before the fix, then verified 136 unit tests, three focused desktop/mobile image/flowchart browser scenarios, lint/types, both builds and artifact checks. Four-known-secret scan found zero leaks across 123 source/build files. No live model/Search calls or deployment.

## Richer disease context and published flowcharts (2026-12-08)
- Both answer branches now request a direct answer followed by relevant source-supported disease context, treatment/non-drug/medicine options, cure versus control and important complications/prevention/warnings. Book planning and web queries seek up to three related context facets without extra top-level calls; narrow questions, exclusions and brevity remain focused.
- Treatment/management searches target published flowcharts, algorithms or pathways using the existing image cards, now labeled "Web images and flowcharts". No generated diagrams, invented clinical branches or personal prescriptions; readers must check source/date/population.
- Verified 129 offline unit tests, all 18 Chromium scenarios including sourced desktop/mobile flowcharts and history, lint/types, both builds and artifact checks. Scanned 123 source/build files against four known secret values with zero leaks. No new metered Azure requests, clinical quality certification, index changes or deployment.

## Query-relevant web images (2026-12-08)
- Added Azure image-and-text search to the existing web request, validated/deduplicated three-image results, and large responsive image cards with captions, full-size/source links and explicit fallback states. Book-only retrieval is unchanged; images are not book evidence.
- Preserved browser history and rolling-release compatibility through optional image fields on the existing sources event. Verified 124 unit tests, 18 Chromium scenarios, lint/types, both builds and artifact/known-secret scans.
- The approved live streaming smoke returned three images and two website citations. Replaying those real results in the built UI loaded all three originals at 758x460 desktop and 348x240 mobile, without horizontal overflow. No production deployment or index changes; review/merge and production approval remain with the owner.

## Current State (2026-12-04)
- **Done:** Static frontend + Functions v4 split; Google Sign-In gate; onboarding profile + Azure Table Storage analytics; rebranded UI and assistant persona from Pluto to **Medeula** (PR #13, #15, #16); structured medical RAG query planning, indexed metadata & structured answers (PR #19, #20, #24, #25, #26); applied full **NeuraOS theme** — **Geist + Geist Mono** typography, NeuraOS light color palette, and favicon (PR #22); added **NeuraOS Dark Mode** (`src/lib/theme.ts`, `src/components/theme-toggle.tsx`, `html[data-theme="dark"]` in `src/app/globals.css`, pre-paint `<head>` script in `src/app/layout.tsx`, and dark Google Sign-In button sync).
- **Compatibility kept:** Browser `localStorage` keys (`pluto-chats-v1`, `pluto-google-auth-v1`) and Azure resource/table names (`pluto*`) remain unchanged.
- **Next:** Review & merge dark mode PR, keep `analytics/main` separate from `main`, and validate production Azure deployments after merge.
