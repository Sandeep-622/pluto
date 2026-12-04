# Progress

## Current State (2026-12-04)
- **Done:** Static frontend + Functions v4 split; Google Sign-In gate; onboarding profile + Azure Table Storage analytics; rebranded UI and assistant persona from Pluto to **Medeula** (PR #13, #15, #16); structured medical RAG query planning, indexed metadata & structured answers (PR #19, #20, #24, #25, #26); applied full **NeuraOS theme** — **Geist + Geist Mono** typography, NeuraOS light color palette, and favicon (PR #22); added **NeuraOS Dark Mode** (`src/lib/theme.ts`, `src/components/theme-toggle.tsx`, `html[data-theme="dark"]` in `src/app/globals.css`, pre-paint `<head>` script in `src/app/layout.tsx`, and dark Google Sign-In button sync).
- **Compatibility kept:** Browser `localStorage` keys (`pluto-chats-v1`, `pluto-google-auth-v1`) and Azure resource/table names (`pluto*`) remain unchanged.
- **Next:** Review & merge dark mode PR, keep `analytics/main` separate from `main`, and validate production Azure deployments after merge.
