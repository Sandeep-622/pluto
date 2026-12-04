# Medeula (Pluto Repo)

Medical-book RAG study assistant: static Next.js/React frontend (`src/`) + TypeScript Azure Functions v4 API (`api/src/`).

## Layout
- `src/app/`, `src/components/`, `src/lib/`, `src/styles/`: Static UI, Google Sign-In, onboarding, local chat history, NeuraOS Geist typography (`src/styles/fonts.ts`), and NeuraOS color theme (`src/app/globals.css`: `#0b0d12` ink, `#ffffff` paper, `#f5f7fa` mist, `#2f6bff` cobalt accent).
- `api/src/`: Functions entrypoint, Azure AI Search hybrid retrieval, Azure OpenAI + optional web search, Google token verification, Table Storage analytics.
- `tests/`: Vitest unit/route tests + Playwright browser tests (`tests/browser/chat.spec.ts`).
- `.claude/progress.md`: Current status and recent milestones (read at session start, keep short).

## Rules & Commands
- Requires **Node.js 24**. Never commit `.env`, `.env.local`, `api/.env`, or `client_secret_*.json`.
- Verify changes: `npm run lint && npm run typecheck && npm test && npm run build`.
- Local preview: `npm run build:api && npm run dev` (UI `http://localhost:3201`, API `http://localhost:7071`).
- Hosting: Azure Static Web Apps (`out/`) + Azure Functions Flex Consumption (`api/dist/`), deployed from `main` via `.github/workflows/deploy-production.yml`.
