# Medeula

A medical-book study chatbot with a **static Next.js/React frontend** and a separate **TypeScript Azure Functions API**, hosted on **Static Web Apps Free** and **Functions Flex Consumption**.

## Behavior

Document processing has **no monetary budget enforcement by default** in any
environment. Azure charges still apply; page/file/token limits and the five-call
automatic web limit are not a rupee ceiling. Operators can explicitly opt back in
with `CASE_ENFORCE_BUDGETS=true` and valid rate/daily-limit settings.
Automatic document chats have fresh per-call token limits for planning, research
and answering; earlier research does not consume the final answer's token allowance.

- **Books + web (default):** one LLM-synthesized answer combines current book passages and verified web research, citing `[B1]` / `[W1]` identifiers in a single source list. Disagreements and evidence gaps must be explicit. If one source fails, the answer uses the available source with a visible warning; if both fail, no unsupported answer is generated. Switch off **Include web** for Book only. Saved threads restore their last sent mode; legacy separate answers remain readable. Book passages are never sent to web search.
- **Book only:** structured LLM query planning, one metadata-filtered/boosted hybrid retrieval, detailed evidence-supported answers, and book-title citations. Multiple specialty/topic aliases guide source preference. Unspecified patient age stays general; population-specific findings must be labeled.
- Google sign-in, browser-local conversations, new chat, deletion/clear, and stop-response controls.
- **Document questions (default off):** when enabled, every signed-in account can attach a PDF/JPEG/PNG beside the normal **New conversation** input for automatic OCR, question-focused reasoning and an inline cited answer, without an account allowlist or separate private-chat/case UI. Normal questions do not require a full differential-diagnosis report. Mixed-content documents are accepted; reasoning is instructed to ignore unrelated details while preserving relevant clinical context. Save only access-controlled extracted text, question and answer for 30 days, not the original; optional generic-query web research permits up to five search-tool calls. If one evidence source fails, available evidence can still support a visibly limited answer within the remaining verified allowance; failed web calls are not automatically repeated. Individual statements with invalid citations, unsupported numerical content or failed safety checks are withheld with a specific partial-answer warning, without discarding supported statements or making another model call. OCR is explicitly unreviewed and document answers cannot be shared. The legacy manual workspace and saved clinical reports remain available for existing cases but are not linked from chat. Both workflows use a separate reasoning deployment and Azure OpenAI built-in search, without a separate Web IQ key; neither guarantees anonymization, clinical correctness or a definitive diagnosis. See the [user/operator guide](docs/case-analysis.md) for consent, configuration, limits, retention, cost boundaries and release gates.
- Answers use a direct opening, descriptive headings and focused bullets/steps with supporting citations. Broad disease questions also seek relevant context: causes/features, evaluation, treatment and medicine options, cure versus long-term control, complications/prevention and warning signs when supported. The book planner and web search add a few focused context topics without extra top-level calls. Narrow questions, exclusions and brevity requests stay focused; missing evidence is disclosed, never filled from memory or turned into a personal prescription.
- **Web images and flowcharts:** up to three optional visuals appear in a compact grid with uncropped previews, captions and source-page links. Clicking a preview opens an enlarged in-page popup; click outside, press Escape or use Close to dismiss it. Image previews never open a new tab; explicit source-page links still can. Treatment/management queries seek published flowcharts or pathways rather than generic anatomy pictures. Visuals come from structured Azure search results, not generated diagrams or the books. Broken images try a thumbnail, then retain a notice/source link. External hosts receive browser requests without a referrer; source context, date, population, accuracy and usage rights still need checking.

This educational PoC is not for diagnosis or prescribing. Sources can be incomplete, incorrect, or outdated. Do not enter identifiable patient information. See [retrieval and history](docs/retrieval.md) for the 24-book catalogue, blob/chunk metadata contract, planner, context limits, optional reranking and backed-up CLI migration/rollback. The planner uses the existing chat deployment and adds one model call; no new Azure resource or application environment variable is required. Metadata-only backfills retain existing vectors. Running the on-demand indexer later can re-embed metadata-touched PDFs, so review that cost before starting ingestion.

## Layout

| Location | Purpose |
| --- | --- |
| `apps\frontend\web\src\app`, `apps\frontend\web\src\components` | Static frontend |
| `apps\frontend\mobile` | Android and iPhone app (Expo). See its [README](apps/frontend/mobile/README.md) for builds, sign-in and releases |
| `packages\shared\src\contract.ts` | Single shared request, event, and source contract |
| `apps\api\src` | Functions entrypoint, HTTP boundary, retrieval, model integration, and instructions |
| `apps\frontend\web\out` | Generated frontend deployment artifact |
| `apps\api\dist` | Generated backend entrypoint, with the shared contract bundled |

The frontend calls the Function URL **directly**, not through Static Web Apps' integrated `/api` proxy. That proxy has a 45-second limit, shorter than a measured 56-second web-plus-books answer. Direct calls avoid that proxy, not the Functions platform's own HTTP limits.

## Local setup

Use **Node.js 24** and **Bun** (the GitHub Actions deployment uses Bun 1.4.0). Node 26 Functions support is Linux-only preview; do not use the system Node 26 for the Windows Functions host. `.nvmrc` records the required major version. Functions Core Tools v4 and the Azurite storage emulator are pinned, project-local backend development dependencies; global installations are unnecessary.

```powershell
bun install
bun install --cwd apps/api
Copy-Item .env.example apps\frontend\web\.env.local
Copy-Item apps\api\.env.example apps\api\.env
```

**Do not overwrite existing environment files.** When upgrading from the original application, move the ignored root `.env` to `apps\api\.env` first; the frontend no longer needs those credentials.

Frontend build settings are `NEXT_PUBLIC_API_BASE_URL`, normally `http://localhost:7071` locally, and `NEXT_PUBLIC_GOOGLE_CLIENT_ID`, the public Google OAuth web client ID. Set the API URL to its HTTPS **origin** in production, without `/api`, query parameters, or credentials. Changing either setting requires rebuilding the static site. Keep them in `apps\frontend\web\.env.local`; `scripts\local.mjs`, which `bun run dev` and `bun run start` run, also loads a root `.env.local` when one exists.

Configure these server-only settings in `apps\api\.env`:

| Variable | Purpose |
| --- | --- |
| `AZURE_OPENAI_ENDPOINT` | Azure OpenAI resource root URL |
| `AZURE_OPENAI_API_KEY` | Server-side model credential |
| `AZURE_OPENAI_CHAT_DEPLOYMENT` | Deployment name, currently `gpt-6-luna` |
| `AZURE_SEARCH_ENDPOINT` | Search service root URL |
| `AZURE_SEARCH_API_KEY` | Read-capable Search credential; prefer a runtime query key |
| `AZURE_SEARCH_INDEX` | Existing index, currently `rag-1795508603194` |
| `AZURE_SEARCH_API_VERSION` | Serverless-compatible version, currently `2026-08-01-preview` |
| `AZURE_SEARCH_SEMANTIC_CONFIGURATION` | Optional semantic configuration name; absent by default. Verify availability/billing before enabling |
| `ENABLE_WEB_SEARCH` | Server capability switch; new chats default to web when enabled, otherwise the UI sends book-only requests |
| `CHAT_ENABLED` | Set `false` to pause chat |
| `GOOGLE_CLIENT_IDS` | Comma-separated Google OAuth client IDs for Web, Android, and iOS. Takes precedence over `GOOGLE_CLIENT_ID`; the Web ID must match the frontend's client ID |
| `GOOGLE_CLIENT_ID` | Single Google client ID, used only when `GOOGLE_CLIENT_IDS` is not set |
| `ALLOWED_ORIGINS` | Comma-separated exact frontend origins, without trailing slashes |

The local API launcher defaults allowed origins to `http://localhost:3201,http://127.0.0.1:3201`. The production handler requires explicit configuration and verifies Google ID tokens before running chat. CORS is not authentication. Never expose a Function key or Azure resource key in frontend code. Add the frontend origins you use to the Google client's Authorized JavaScript origins.

The local launcher starts **Azurite on loopback ports 10010-10012** for Functions host storage, using an ephemeral local-only credential. This resolves the current Core Tools host's storage-health requirement without connecting to Azure Storage. The emulator data stays in ignored `apps\api\.local-storage` (or `apps\api\.test-host` during tests), and the launcher stops it with the API. Optional ingestion credentials retained in an existing environment file are not used by chat. Environment files, emulator data, and `apps\api\local.settings.json` are ignored/excluded from packaging.

## Build and run

```powershell
bun run build
bun run build:api
bun run start
```

Open **http://localhost:3201**. The Functions API is **http://localhost:7071**, with `GET /api/health` and `POST /api/chat`. `bun run start` serves the exported frontend and starts the actual Core Tools host plus its local storage emulator. It checks port conflicts. Ctrl+C stops the preview. For separate terminals use `bun run start:frontend` and `bun run start:api`.

`bun run dev` starts the Next development frontend plus the same Functions host; build the API first. Backend changes require rebuilding/restarting the API. Browser history is tied to the frontend origin, so use the same localhost address to retain access to existing chats.

**Live questions are billable**, including when the UI/API run locally. Startup and the health check do not invoke Search or the model.

## Verification without Azure charges

```powershell
bun run lint
bun run typecheck
bun run test
bun run build
bun run build:api
bun run test:artifacts
bun run test:host
bun run test:e2e
```

Install Chromium with `bunx playwright install chromium` only if the browser runner reports it missing. Stop any manual API on port 7071 before host/browser tests.

The focused tests mock provider calls. Host integration tests use **real Core Tools v4** with a separate test-only entrypoint, synthetic answers, and blocked external provider fetches. Browser tests serve `apps\frontend\web\out` on port 3100 and call the test Functions host on port 7071. They need no Azure credentials. Test fixtures never enter the production API build or deployment package; there is no production mock-mode switch.

### Demo with sample data

`bun run demo:api` runs the same test functions with sample chats, study groups, streamed answers and live group updates. It uses a small Node host (`tests/fixtures/demo/host.ts`) instead of Core Tools, which are too heavy for the machines that test the phone apps; `bun run test:host` and `bun run test:conformance` cover the real host. It binds to loopback only (ports 7071, 7072 and 10010-10012), blocks external calls, and resets the data each time it starts. Add `--port-check` to test the ports without starting. `bun run demo:check` exercises every demo feature against a freshly started demo and changes its data, so restart the demo afterwards. Set `DEMO_PORT_OFFSET=100` for all three commands to run a second demo on ports 100 higher.

`bun run demo:web` builds the web app for that API and serves it on **http://localhost:3201** (`--no-build` reuses the last build). Open `/demo-sign-in?user=demo-user` for the main seeded account, `?user=demo-rohan` for a second person in the same study groups, or `?user=demo-new` for onboarding. The build stays in `apps/frontend/web/out`, so run `bun run build` again before using that folder for anything else.

Asking `fail` returns an error and `slow` streams for about 30 seconds. Web images use `https://images.medeula.test/<name>`, because the answer contract accepts only public HTTPS images; demo clients must load them from `http://localhost:7071/api/demo-images/<name>`. On an Android emulator, run `adb reverse` for both 7071 and 7072.

The accessibility gate in `tests/browser/accessibility.spec.ts` runs axe on the signed-out landing page, chat, case intake, a study group, a phone-sized chat and the developer review portal. It fails on serious or critical WCAG 2.0/2.1/2.2 A and AA violations. Moderate and minor findings are attached to the test report without failing the run.

The current stable Core Tools/Azurite development dependency trees report npm advisories (including Core Tools' archive-extraction dependency). These are development/build-only dependencies, Azurite binds to loopback, and production installation must omit development dependencies. Do not apply forced audit fixes blindly: the suggested changes include preview Core Tools and an older major Azurite. Review supported tool updates separately from deployment setup.

Coverage includes input/body limits, exact-origin CORS/preflight, failure/paused states, real incremental HTTP streaming, stream cancellation/deadlines, book/web provenance, citations, history, and browser stop behavior. Local verification does not establish future Azure-hosted behavior.

The existing **billable** smoke commands remain available only for deliberate manual use: `bun run test:azure` and `bun run test:azure -- --web`. They are not part of automated verification.

The `performance` job in `.github/workflows/ci.yml` builds the static export and runs Lighthouse CI from `tools/performance` (`bun run budgets`) against `/` and `/cases/`, three desktop runs each. It fails when the performance score is below 0.9, First Contentful Paint exceeds 1.8 s, Largest Contentful Paint exceeds 2.5 s, Time to Interactive exceeds 3.8 s, Total Blocking Time exceeds 300 ms, Cumulative Layout Shift exceeds 0.1, JavaScript exceeds 1000 KiB, or total transfer exceeds 1100 KiB. Reports are uploaded as the `lighthouse-reports` artifact for three days. These are lab measurements on a shared runner, so change a budget only with recorded evidence rather than to clear a regression. To run locally after `bun run build`, use `cd tools/performance && bun install --frozen-lockfile && bun run budgets`; set `CHROME_PATH` if Lighthouse cannot find Chrome.

## Streaming and cancellation limitation

The Functions v4 host streams answers incrementally. In local transport testing, **closing the browser stream did not immediately propagate cancellation back into the worker**. Stop halts display and marks the browser answer stopped, but backend/model work may continue and incur charges until it finishes or hits its deadline. Do not repeatedly stop/retry expecting free cancellation.

The backend still aborts work when its response stream is cancelled by the host, releases admission exactly once, and bounds the complete request to 190 seconds, retrieval to 45 seconds, and each model branch to 90 seconds. Real Azure disconnect behavior must be validated separately before public deployment. Reliable cross-instance explicit cancellation would need a separate design, not an in-memory endpoint pretending to work across scaled-out workers.

## Retrieval and PoC limits

The existing index needs retrievable `chunk_id`, `title`, and `chunk`, optional `parent_id`, the reviewed metadata described in the [retrieval guide](docs/retrieval.md), and `text_vector` with a working text vectorizer. The backend uses structured LLM query planning and one metadata-filtered/boosted hybrid request, without a recovery search. Search scores are relevance ranks, not clinical confidence. Index permissions are unchanged; no elevated-read bypass is used.

The original corpus had 32,862 chunks, but two PDFs exceeded the extraction size limit and sampled Fitzpatrick text was garbled. Obvious corruption and empty evidence are rejected; this is not full OCR or medical quality assurance. Missing book evidence does not trigger a general-knowledge fallback. Extraction repair is deferred.

Web research uses a separate bounded Responses call only when requested. It requires a completed search with provider-supplied URL citations, sends only user-authored context, and can process queries outside the Azure compliance boundary. Its verified findings and current book passages feed one final synthesis without tools. This replaces the book-draft generation slot rather than adding a third answer-generation call; prompt tokens, usage and latency may still differ. The frontend opts in with `answerFormat: "combined"`; clients omitting it keep legacy separate responses during rolling updates. Book-only generation is unchanged.

- Four active requests and eight accepted requests/minute **per worker's shared demo bucket**. Forwarded-IP headers are not trusted. Limits reset on restart and are not distributed or a hard spending cap.
- Questions: 2,000 characters; retrieval: 50 candidates (up to 30 more on scope recovery), up to eight readable passages/32,000 evidence characters, at most three passages per book. Output ceilings: 4,800 book/3,200 web tokens including reasoning. Detailed answers target roughly 400-800 words only when supported; narrow questions and insufficient evidence stay shorter. Larger budgets and extra queries can increase existing Azure usage.
- Up to 30 browser-local conversations and 100 messages/chat. Requests include up to three recent user/book-answer pairs, bounded to six entries/50,000 encoded bytes; prior answers are context only and web text is excluded. New conversations are isolated. Clearing site data removes history. Browser-only persistence is not a promise of zero provider-side processing/retention.
- No automatic generation retries, durable server-side history, uploads, or agent framework.

## GitHub Actions deployment

`.github\workflows\deploy-production.yml` is the only workflow that deploys the website and API or releases the Android app. It runs when `main` changes, for a `mobile-v*` tag, or through **Actions > Deploy production > Run workflow** with `main` selected and a target. The Android release is described in the [mobile README](apps/frontend/mobile/README.md#release-workflow); the rest of this section is about the website and API.

**Nothing is published unless every test passed for exactly that commit.** The workflow calls the same three workflows that run on pull requests, so their results belong to this run and this commit:

| Job | Runs |
| --- | --- |
| **CI** | `ci.yml`: lint, typecheck, unit, build, host, conformance, browser and performance tests |
| **APK** | `mobile-android-apk.yml`: the signed Android build and its smoke test |
| **Mobile app tests** | `mobile-tests.yml`: journeys, accessibility and stress tests on Android and iPhone. Here the iPhone runs every journey, and on pull requests only a few |

The **Everything passed** job then checks the three results with `scripts/require-passed.mjs`. Failed, cancelled, skipped, missing or unfinished all count as not passed, and publishing needs this job. Running the workflow by hand or for a tag, or repeating only the publishing job, goes through the same check. After a random failure use **Re-run all jobs**.

Merging is not blocked by this. To block the merge button too, an administrator can require the checks **CI passed**, **APK passed** and **Mobile app tests passed** in the ruleset of `main`.

The **Build release** job builds with Node 24 on Ubuntu, creates the static export and an independent API ZIP with Linux-installed production dependencies, and keeps the release artifact for 3 days, so approve a deployment within that time. Normal compiler/build failures still stop the release. It never packages `.env`, local settings, test fixtures, development tools, or the root Next.js server into the API.

The **Publish production** job waits for approval through the GitHub `production` environment. Publication is restricted to `main`; an older release fails explicitly if `main` changed while it was waiting. Deployments are serialized: `cancel-in-progress: false` protects a running publication, but the concurrency group allows only one pending publication. A newly queued publication cancels and replaces any existing pending publication; it does not interrupt the running one. Azure authentication uses short-lived OIDC tokens, not a stored Azure password or client secret.

The **Smoke test production** job runs after a successful publication and needs no environment approval. It sends only GET and OPTIONS requests. It checks that the landing page serves HTML, that the case and review routes respond, that the live `robots.txt` matches the repository copy, that the live Content Security Policy allows the API origin, that `/api/health` allows the site origin through CORS, that the chat preflight succeeds, and that an anonymous `/api/profile` request gets 401. Each check retries up to five times, ten seconds apart. A failed check fails the run but does not roll back either host. The script is `scripts/smoke-production.mjs`; `bun run smoke:production` runs the same checks locally when `PLUTO_FRONTEND_URL` and `NEXT_PUBLIC_API_BASE_URL` are set.

### Configuration

Set these **repository Actions variables** under **Settings > Secrets and variables > Actions > Variables**:

| Variable | Value |
| --- | --- |
| `NEXT_PUBLIC_API_BASE_URL` | Production Function App HTTPS origin |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Public Google web client ID, matching the API setting |
| `PLUTO_FRONTEND_URL` | Production Static Web App HTTPS origin |

Set these variables on the **production environment** under **Settings > Environments > production**:

| Variable | Value |
| --- | --- |
| `AZURE_CLIENT_ID` | Deployment application's client ID |
| `AZURE_TENANT_ID` | Deployment application's tenant ID |
| `AZURE_SUBSCRIPTION_ID` | Subscription containing the hosting resources |
| `AZURE_RESOURCE_GROUP` | `Pluto` |
| `AZURE_FUNCTION_APP_NAME` | `pluto-backend-fnc-app` |
| `AZURE_STATIC_WEB_APP_NAME` | `pluto-frontend-web-app` |

Configure `production` with the owner as a required reviewer and only the `main` branch permitted. Self-approval must remain allowed if the owner also triggers the release.

The `pluto-github-actions` Entra application/service principal has an OIDC federated credential for this repository's **production environment**. Use the repository's actual subject prefix from the GitHub OIDC settings, followed by `:environment:production`: this repository uses immutable owner/repository IDs, not the older name-only prefix. The issuer is `https://token.actions.githubusercontent.com` and the audience is `api://AzureADTokenExchange`.

The identity has **Website Contributor** only on the Function App and **Contributor** only on the Static Web App, not on the whole resource group or subscription. Static publication retrieves a deployment token at runtime, masks it and removes it from the process afterward. Azure OpenAI/Search credentials stay in Function App settings and are not GitHub workflow secrets.

### Publishing and manual validation

Merge into `main`, let **Everything passed** finish, then use **Review deployments** to approve **Publish production** after your checks. The same release artifact is published to both hosts. The workflow changes application files only: it preserves existing Function App settings, including `CHAT_ENABLED`, provider keys, Google configuration, storage identity, CORS and scale settings.

The backend and frontend publish sequentially, not atomically. If the frontend step fails after the backend succeeds, the job reports failure but does not automatically roll back either host. Inspect the failed step and rerun the latest `main` release when ready. For a code rollback, revert the change on `main` and approve the resulting release.

The smoke job covers only the infrastructure checks above. After publishing, still manually verify Google sign-in, a medical question, streaming, citations and any changed feature. The existing public frontend is https://icy-bay-09003b400.8.azurestaticapps.net and the API is https://pluto-backend-fnc-app.azurewebsites.net.

No hosting resources are provisioned by this workflow. Static Web Apps Free does not eliminate backend execution, storage, bandwidth, model, web-search or Search costs. Credential rotation, book-storage permissions and distributed usage controls remain separate work.

## License

MIT; see [LICENSE](LICENSE).
