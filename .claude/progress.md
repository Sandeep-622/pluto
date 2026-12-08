# Progress

## Query-relevant web images (2026-12-08)
- Added Azure image-and-text search to the existing web request, validated/deduplicated three-image results, and large responsive image cards with captions, full-size/source links and explicit fallback states. Book-only retrieval is unchanged; images are not book evidence.
- Preserved browser history and rolling-release compatibility through optional image fields on the existing sources event. Verified 124 unit tests, 18 Chromium scenarios, lint/types, both builds and artifact/known-secret scans.
- The approved live streaming smoke returned three images and two website citations. Replaying those real results in the built UI loaded all three originals at 758x460 desktop and 348x240 mobile, without horizontal overflow. No production deployment or index changes; review/merge and production approval remain with the owner.

## Current State (2026-12-04)
- **Done:** Static frontend + Functions v4 split; Google Sign-In gate; onboarding profile + Azure Table Storage analytics; rebranded UI and assistant persona from Pluto to **Medeula** (PR #13, #15, #16); structured medical RAG query planning, indexed metadata & structured answers (PR #19, #20, #24, #25, #26); applied full **NeuraOS theme** — **Geist + Geist Mono** typography (`src/styles/fonts.ts`, `src/app/layout.tsx`), NeuraOS color palette (`#ffffff` paper, `#f5f7fa` mist, `#0b0d12` ink, `#2f6bff` cobalt blue accent in `src/app/globals.css`), and NeuraOS `src/app/icon.svg` favicon.
- **Compatibility kept:** Browser `localStorage` keys (`pluto-chats-v1`, `pluto-google-auth-v1`) and Azure resource/table names (`pluto*`) remain unchanged.
- **Next:** Merge PR #22 (`user/biswa/neuraos-fonts`), keep `analytics/main` separate from `main`, and validate production Azure deployments after merge.
