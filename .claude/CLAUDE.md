# Medeula (Pluto Repo)

Medical-book RAG study assistant: static Next.js/React frontend (`src/`) + TypeScript Azure Functions v4 API (`api/src/`).

## Layout
- `src/app/`, `src/components/`, `src/lib/`, `src/styles/`: Static UI, Google Sign-In, onboarding, local chat history, NeuraOS Geist typography (`src/styles/fonts.ts`), and NeuraOS light + dark theme (`src/app/globals.css`, `src/lib/theme.ts`, `src/components/theme-toggle.tsx`).
- `api/src/`: Functions entrypoint, Azure AI Search hybrid retrieval, Azure OpenAI + optional web search, Google token verification, Table Storage analytics.
- `tests/`: Vitest unit/route tests + Playwright browser tests (`tests/browser/chat.spec.ts`).
- `.claude/progress.md`: Current status and recent milestones (read at session start, keep short).

## Rules & Commands
- Requires **Node.js 24** (runtime) and **Bun** (package manager/script runner). Never commit `.env`, `.env.local`, `api/.env`, or `client_secret_*.json`.
- Verify changes: `bun run lint && bun run typecheck && bun run test && bun run build` (use `bun run test`, not `bun test`, because tests use Vitest).
- Local preview: `bun run build:api && bun run dev` (UI `http://localhost:3201`, API `http://localhost:7071`).
- Hosting: Azure Static Web Apps (`out/`) + Azure Functions Flex Consumption (`api/dist/`), deployed from `main` via `.github/workflows/deploy-production.yml`.
