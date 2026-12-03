# Progress

## Current State (2026-12-04)
- **Done:** Static frontend + Functions v4 split; Google Sign-In gate; onboarding profile + Azure Table Storage analytics; rebranded UI and assistant persona from Pluto to **Medeula** (PR #13, #15, #16); structured medical RAG query planning & indexed metadata (PR #19, #20); applied NeuraOS **Geist + Geist Mono** font system across body, headings, and mono metadata (`src/styles/fonts.ts`, `src/app/layout.tsx`, `src/app/globals.css`).
- **Compatibility kept:** Browser `localStorage` keys (`pluto-chats-v1`, `pluto-google-auth-v1`) and Azure resource/table names (`pluto*`) remain unchanged.
- **Next:** Verify Geist typography visually on localhost (`npm run dev`), keep `analytics/main` separate from `main`, and validate production Azure deployments after PR merges.
