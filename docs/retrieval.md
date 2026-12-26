# Medical retrieval, indexed metadata and conversation context

## Architecture

`reviewed PDF metadata -> indexer parent-field transforms -> metadata on every child chunk -> structured LLM query plan -> ONE filtered/boosted hybrid Search request -> grounded streamed answer`

The source-controlled [catalogue](../apps/api/src/server/book-catalog.ts) supplies stable book IDs, exact filenames, multiple specialties/keywords, source type, broad population coverage, verification notes and public bibliographic references. The migration CLI writes these labels to Azure Blob metadata and existing Search chunks. Runtime retrieval uses the **indexed fields**, not a filename guess or a second recovery search. Normal book mode makes one planning-model call, one Search request (with existing query vectorization), and one answer-model call when evidence exists.

No additional Azure service, agent framework, model deployment or database is required. The planner uses the existing chat deployment. Strict structured-output compatibility with that deployment must be checked manually after application deployment; automatic verification mocks providers and does not establish live model support or clinical retrieval quality. A refusal, unsupported format, timeout, malformed plan or Search failure is an explicit book-section error, never a silent broad-search/general-knowledge fallback.

## Metadata contract

Blob values are strings. Collection values are canonical JSON arrays, not comma-separated text masquerading as collections.

| Blob metadata key | Child index field | Type / meaning |
| --- | --- | --- |
| `pluto_book_id` | `book_id` | Stable string ID |
| `pluto_specialties` | `specialties` | `Collection(Edm.String)`; multiple subjects |
| `pluto_keywords` | `keywords` | `Collection(Edm.String)`; topics, synonyms and aliases |
| `pluto_population_scope` | `population_scope` | `mixed`, `adult-focused`, `adult-only`, `pediatric`, `obstetric`, `unknown` |
| `pluto_source_type` | `source_type` | `textbook`, `review`, `casebook`, `unknown` |
| `pluto_metadata_version` | `metadata_version` | Schema version `1` |
| `pluto_metadata_status` | `metadata_status` | `reviewed` after catalogue/owner review |

For example, `pluto_specialties` can be `["physiotherapy","rehabilitation"]` and `pluto_keywords` can be `["exercise","mobility","physical therapy"]`. This illustrates a future specialist source; the current library does not contain a verified dedicated physiotherapy book. Do not assign those labels to an unrelated general textbook merely to improve a test result.

All fields are retrievable/filterable; collections are also searchable. Indexer-level `jsonArrayToStringCollection` mappings decode the two JSON fields **before enrichment**. Explicit child projections then read `/document/specialties`, `/document/keywords` and the other mapped parent fields. Mapping functions are not placed inside projection selectors. A live metadata-only probe with one synthetic text blob verified both collection values reaching a child document on this service, without any embedding/model skill; its temporary definitions/blob were removed. The existing split and embedding skills, vector profile/dimensions, child/parent keys, text/title and `RbacScope` mappings are preserved.

`mixed` does not mean every paragraph is age-neutral. `adult-focused` is not adult-exclusive; no current book is classified `adult-only`. Obstetric/gynecology scope does not prove every passage concerns pregnancy. These are inherited **book-level** labels, not chapter-level clinical assertions. The answer must inspect each excerpt and label narrow applicability. No numeric book age bounds are invented from filenames. More granular chapter applicability requires a separately reviewed enrichment, not copying a broad book label and claiming paragraph-level certainty.

## Query planning and retrieval

1. The existing chat model receives the original question, bounded safe thread context and the controlled specialty/book catalogue. Responses uses a strict JSON schema, storage disabled, no tools/retries, a 20-second deadline and 2,400-output-token ceiling. It produces a standalone question, expanded clinical search terms/aliases, population interpretation, specialty/keyword/source preferences, explicit book restrictions or a clarification question. It must preserve ages, units, negations and uncertainty; previous assistant claims cannot establish patient facts.
2. The backend validates sizes, enums, book IDs and delimiter-safe tags. Hard adult/pediatric exclusions require an exact **whole user message** as provenance plus explicit population/age wording verified by a conservative guard. Under 18 versus 18+ is a routing convention, not a universal clinical cutoff; ambiguous/negated/ranged age wording stays unspecified/mixed. Named-book hard restrictions require a user-authored explicit restriction. No model-generated OData is accepted. Planning tokens contribute to the existing analytics totals, including completed responses later rejected by validation.
3. If essential context is missing, show the planner's clarification without calling Search or the book-answer model. Absent age alone is not a reason to block a broad educational question. A fresh topic stays unspecified; genuine follow-ups can resolve references to prior book answers, but must be re-grounded in current evidence.
4. Run exactly one hybrid request over `chunk,title,keywords,specialties`, with vector `k: 50`, `top: 50`, `preFilter` and the existing vectorizer. Preserve the original question alongside expanded search text. Require reviewed metadata version `1`. Explicit adult queries exclude confidently pediatric books; pediatric queries exclude only `adult-only` books, not merely adult-focused texts. Comparisons retain both. Unspecified population does not become an adult hard filter.
5. The `medical-metadata` scoring profile boosts specialty/keyword matches, named books and source types. General/unspecified queries prefer mixed/general or adult-focused sources rather than silently assuming a patient age. Specialty is normally a preference, not an exclusion: relevant specialist material can outrank general material, while general sources remain eligible. Only an explicit user restriction becomes a book-ID filter. Search scores are relevance signals, not clinical confidence or proof of answerability. Hybrid rank fusion happens inside Azure Search; the application no longer fuses two query pools.
6. Pack readable, nonduplicate excerpts from the returned ranked pool, allowing at most three passages per book, eight passages overall, 4,000 characters per passage and 32,000 total. Source diversity does not fetch another result pool or authorize irrelevant evidence. All medical claims must be grounded in these excerpts, not planner text or model memory.

For broad disease/condition overviews, the planner is instructed to add up to three closely related evidence-seeking facets to `searchQuery`/keywords: treatment/medicine options, cure versus long-term control/prognosis, or relevant presentation/evaluation and complications. The original question stays central and `standaloneQuestion` remains a faithful rewrite; facets are retrieval intent, not invented patient facts or recommendations. Narrow questions, explicit exclusions, focused follow-ups and brevity requests must not expand into a full overview. The same bounded hybrid request is used; no additional planner, retrieval pass or context budget is added. A broader prompt cannot repair extraction gaps or guarantee that the limited packed excerpts cover every requested facet.

`bookRestriction: none` is authoritative: any unused book IDs returned alongside it are discarded with a count-only warning, not treated as source boosts or a reason to reject the whole question. Explicit `prefer`/`only` selections still require valid, nonempty IDs and hard restrictions still require user provenance. Planner failure logs include provider status/code/request ID or schema issue paths, never the question, plan, passages or raw provider error body. Book-section logs distinguish retrieval from answer-generation failure.

The frontend opts into one combined answer with `answerFormat: "combined"` when Include web is enabled, in direct chats and group-room bot requests. Book retrieval/planning and independent web research run concurrently. Only a completed search with safe provider-supplied website citations becomes web evidence; citation offsets are marked with stable `[Wn]` identifiers before synthesis so their association with claims is preserved. No internal research draft is streamed to the user. One tool-free final generation receives current book passages and verified web findings, organizes the answer by topic, uses `[Bn]` / `[Wn]` citations and exposes one source list. It must identify disagreements, evidence gaps and date/edition/population limits rather than silently reconcile incompatible recommendations. Citation IDs not present in the supplied evidence produce a visible warning and are never added to the verified source list.

If either source fails or books yield no readable evidence, synthesize from the independently available source with an explicit warning. If neither source succeeds, emit an error without a memory-based answer. Final-generation failures retain an incomplete marker and all earlier availability warnings. A planner clarification is emitted without waiting for web research; unused research is canceled and drained before request cleanup and finalizing provider-reported usage. Book-only behavior is unchanged. The final synthesis reuses the existing book-generation slot, not a book draft plus an extra merge call; token use and latency can still change. Clients omitting `answerFormat` keep the legacy web-first/two-section protocol, and saved legacy answers remain readable by the updated app.

New chats default to Books + web when the server enables it; readers can turn off Include web for Book only. Saved threads restore the last sent user-message mode. Completed, cited, warning-free combined answers may be sent as explicitly mixed (`includeWeb: true`) context for combined follow-ups; they are excluded from book-only planning/generation. Explicit patient facts from user-authored history remain available for follow-ups; assistant-authored history cannot establish patient facts, and no history is clinical evidence. Server-disabled web is unchecked/disabled and omitted from UI requests, including new chats. The API's omitted `includeWeb` default remains false for compatibility. Web research receives **only user-authored context**, never the planner's potentially book-derived rewrite, retrieved excerpts or generated answers.

Web research searches broadly for relevance without an application domain allowlist or preferred source categories. Specialist, educational and other public sources are eligible; the answer must distinguish evidence strength, opinion, uncertainty and disagreements rather than treating every source as equally reliable. Provider ranking and coverage still apply. The existing limit remains **one web-tool call per web answer**, not an unlimited research loop. A completed search and actual safe website citations are still required; broad eligibility never permits invented links or unsourced model-memory answers.

### Query-relevant web images and published flowcharts

The same web request asks Azure Responses `web_search` for `search_content_types: ["image", "text"]`, captions and at most three image results, with `include: ["web_search_call.results"]`. Its input explicitly requests published images with supporting text and visual-search terms when useful: enabling image-capable output alone does not ensure the model searches for images. The web skill keeps the original question central and includes up to three relevant context facets for broad disease questions rather than merely searching for a definition. Visual intent follows the question: treatment/management or ordered decisions prefer a published treatment flowchart, management algorithm, clinical pathway or decision tree rather than a generic anatomy picture, but relevant published treatment, repair or rehabilitation illustrations are also eligible; anatomy/mechanism questions seek appropriate labeled diagrams. User-supplied facts, exclusions and brevity remain intact, and follow-ups resolve only from user-authored context. No book evidence or planner rewrite enters the web branch, and Book only attaches no tool or image request. No new resource, image index, Blob upload, image-generation call, extra model call or image-only retry is introduced.

Published flowcharts use the same validated image contract, in-page image viewer and source-page links; no Mermaid/SVG generator or reconstructed decision branches are introduced. Supporting text should establish the pathway's applicability, date and limitations when available; missing dates must not be invented. The UI explicitly asks readers to check source/date/population and does not present visuals as a personal treatment plan. A suitable published flowchart is not guaranteed, and a requested-but-unavailable chart must not be replaced with an invented one. The context/flowchart prompt update is covered by offline request-contract, synthetic provider and desktop/mobile rendering regressions, not a new live model evaluation or clinical validation.

Only completed tool calls' structured `image_result` records supply images. The backend validates metadata, deduplicates normalized image URLs and enforces a maximum of three results even if the provider returns more. Image and source links require HTTPS, no credentials/custom ports and public-shaped DNS hostnames; IP literals and local/internal hostnames, including `home.arpa` and its subdomains, are rejected. The same restriction applies to thumbnails; optional invalid thumbnails are omitted. No server-side download/proxy is added; these URL checks are not a DNS-resolution or redirect-chain guarantee.

Optional `images` and `imageNotice` fields on web/combined `sources` events carry source-page URLs, captions and optional thumbnail URLs; book-only events do not accept images. Legacy answers/history remain readable by the updated app with the existing `pluto-chats-v1` key. Images never enter later model context. Images are optional and query-dependent: zero, one or two can be appropriate, and three is a maximum rather than a quota. Empty results do not produce a no-images notice; the frontend hides the entire gallery when no valid images remain, including legacy no-image notices in saved answers. Invalid metadata can carry an image-specific notice alongside usable images without discarding a valid cited text answer. Combined answers expose images only from verified completed web research; legacy failed web drafts can still display genuine structured images, but these never verify partial clinical text.

The frontend displays up to three compact cards in a three-column grid (two columns on small screens), with uncropped `object-fit: contain` previews 140 CSS pixels high (120 on small screens), short captions and source-page links. Clicking a preview opens an enlarged image and full caption in a responsive native modal on the same page. Click outside, press Escape or use Close to dismiss it and restore focus to the preview; background interaction/scrolling is blocked while open. Image previews never open another tab; explicit source-page links still can. The original is tried first, then an available thumbnail with an explicit notice, then an unavailable state retaining the source link. Markdown/HTML cannot inject images. Remote images load lazily with no referrer; external hosts still receive requests and can block hotlinking, track access or change assets. Visuals are public web content, not textbook figures or verified medical guidance; check source context and usage rights.

Image search is an Azure-specific extension of the existing tool. An explicitly approved two-request check on the existing deployment returned structured image results; the actual streaming adapter returned three images, two website citation annotations and a focused nephron query. This is a technical compatibility smoke, not medical image-relevance certification or proof that every remote image loads. The initial raw probe returned no text annotations, so the existing text-citation failure gate is deliberately retained. One Responses/tool call may execute multiple billable searches: these requests reported three and two underlying searches respectively in `tool_usage.web_search.num_requests`. Image mode can change token/search usage and latency; three displayed images are not a cost cap. No automatic live provider tests or production deployment are performed by the feature.

A separately approved two-request reproduction of "What is the treatment for rotator cuff tear." returned 18 text results and zero images before the explicit visual-search request, then three structured images and two website citations after it. The revised queries included flowchart/illustration terms without hard-coding the condition in application logic. Those calls reported two and three underlying searches respectively; this single comparison is not a guarantee of future image availability, a spending cap or clinical validation.

Reference: [Azure Responses image search](https://learn.microsoft.com/en-us/azure/foundry/openai/how-to/web-search#image-search-results).

Book-only, combined and legacy answers share a formatting contract: a direct opening, relevant surrounding context, descriptive Markdown headings, concise explained bullets, numbered lists only for ordered steps, short paragraphs and citations alongside factual paragraphs/list items. Broad disease questions seek source-supported causes/features, evaluation, treatment/non-drug measures/medicine options, cure versus control and complications/prevention/warnings. Population limits and evidence gaps must be explicit; no memory fallback, cure promises, invented doses or personal prescriptions. Detailed questions aim for about 400-800 words only when supported; narrow questions, exclusions and brevity requests stay focused. The existing Markdown renderer preserves structure through streaming/history on desktop/mobile. No extra generation call, output-budget increase, raw HTML or post-generation text splitting is added.

### Optional semantic ranking and costs

Leave `AZURE_SEARCH_SEMANTIC_CONFIGURATION` absent for non-semantic hybrid search. To opt in, verify availability/billing and set the actual configuration name (`rag-1795508603194-semantic-configuration` on the inspected index). Semantic ranking can reorder scoring-profile boosts; evaluate the resulting specialist/general balance before enabling it. Misconfiguration fails explicitly rather than silently downgrading.

The planner is one additional billed LLM call per book query. Query vectorization, larger evidence/history/answer budgets and optional web/semantic ranking have their existing costs. No automatic correctness CI jobs or billable clinical/model evaluations are added. Planner + Search run while optional web research is active; web research and final generation retain separate 90-second deadlines under the existing 190-second HTTP deadline. No response-time or cost guarantee is implied.

## CLI migration and future maintenance

Use Node.js 24 and sign Azure CLI into the intended subscription. The CLI needs a Search **admin** credential for schema/document writes and the existing storage-account credential, never frontend credentials. It does not change permissions, create a hosted service, run/reset the original indexer or regenerate embeddings. Read-only application credentials remain preferable at runtime; do not grant the browser admin access.

From the repository root, an administrator can use:

```powershell
$env:AZURE_STORAGE_ACCOUNT_KEY = az storage account keys list --account-name plutostorageaccount0 --resource-group Pluto --query '[0].value' -o tsv
if ($LASTEXITCODE -ne 0) { throw 'Storage authorization failed.' }
$backup = Join-Path $env:USERPROFILE 'pluto-backups\rag-metadata-v1.json'
try {
  bun run --cwd apps/api search:metadata -- --dry-run --indexer rag-1795508603194-indexer --account plutostorageaccount0 --container medicinebooks
  # Apply only after reviewing the dry-run; never overwrite a prior migration backup.
  bun run --cwd apps/api search:metadata -- --apply --indexer rag-1795508603194-indexer --account plutostorageaccount0 --container medicinebooks --backup $backup
} finally {
  Remove-Item Env:\AZURE_STORAGE_ACCOUNT_KEY
}
```

`apps\api\.env` supplies the existing Search settings and OpenAI credential needed to preserve redacted vectorizer/embedding authentication during definition updates. No inference is performed to read those settings. Keep the backup and adjacent `.state.json` outside the repository and deployment artifacts. They preserve original definitions (credential values redacted), blob metadata/ETags, chunk IDs/old metadata and sampled content/vector hashes; no book passages or vectors are written to the backup.

The default is dry-run. `--apply` creates a new backup, adds compatible fields/scoring, updates indexer field mappings and child projections, merges reviewed labels into blobs without replacing unrelated metadata, and sends metadata-only `merge` operations for **exact existing chunk IDs**. It never uses `mergeOrUpload`, uploads empty text/vectors, changes ACL fields, deletes the index or resets ingestion. ETags protect definitions/blobs, dependent indexer ETags are refreshed, document-level batch errors stop execution, and checkpoints permit recovery.

Use the same arguments/backup with `--resume` after inspecting a partial failure, `--verify` for coverage/integrity checks, or `--rollback` to restore original metadata and owned mappings/profile. Rollback retains added fields because safe in-place field deletion is unsupported; it does not restore unrelated settings over concurrent owner changes. Changed chunk IDs or concurrent blob edits require reconciliation, not forced overwrite. Keep the matching source revision with the backup; catalogue changes are rejected during resume/rollback.

For a new book, review its bibliographic scope, add its exact filename/stable ID/labels to the catalogue, then run a new dry-run/apply with a **new** backup. The same parent-field transforms and projections support arbitrary valid collection values; no per-book utility skill or extra endpoint is needed. Owner-managed Portal/CLI metadata is also possible, provided all seven fields and proper JSON arrays are supplied. Do not mark an unreviewed book `reviewed`. Invalid/missing collection metadata must be corrected before indexing; the app does not guess replacements from a title.

**The original indexer is on-demand, with no schedule or enrichment cache.** The metadata tool does not start it. When deliberately run later, its existing split/embedding pipeline embeds new/changed chunks and repeats the parent labels on each child. Blob metadata writes update `Last-Modified`, so the **first later manual indexer run can reprocess/re-embed metadata-touched PDFs**, even though their content did not change. Budget for that before running it; a metadata-only CLI backfill itself preserves current embeddings. Do not reset the indexer merely to attach labels. Existing PDF extraction limits are not fixed by metadata.

## Corpus inventory and migration baseline

The authorized live migration has been applied and administratively verified: all 24 PDFs carry reviewed metadata and all 32,862 existing chunk IDs have the expected labels. Sampled content/vector hashes were unchanged for each of the 21 indexed books. The original indexer's last run remained unchanged; no existing embedding was regenerated. Future-ingestion field mappings/projections are configured and the isolated metadata-only child-projection probe succeeded. This does not mean the revised application has been deployed or that clinical/model evaluation has run.

Public catalogue references establish title-level scope, not the uploaded PDF's exact identity, edition, extraction quality or every paragraph's applicability. Training level (MBBS/USMLE/board review) is not patient age. Three ambiguous titles remain filename-only; they do not justify invented population restrictions.

| Source | Subjects / scope | Existing chunks |
| --- | --- | ---: |
| Fitzpatrick's Dermatology | Dermatology / mixed | 9,322 |
| 100 Cases in Clinical Medicine | Clinical medicine / mixed | 327 |
| 100 Cases in Surgery | Surgery / mixed | 245 |
| Saxena Obstetrics & Gynecology | Obstetrics, gynecology / obstetric | 1,250 |
| A Short Course in Psychiatry | Psychiatry / unknown identity | 326 |
| Anesthesiology Examination and Board Review | Anesthesiology / mixed | 984 |
| BRS Gross Anatomy | Anatomy, basic science / mixed | 997 |
| Bailey & Love Surgery | Surgery / mixed | 4,067 |
| Case Files: Critical Care | Critical care / mixed | 822 |
| ECG Problems (150) | Cardiology, ECG / unknown identity | 136 |
| First Aid Q&A Step 1 | Basic science, exam review / mixed | 1,570 |
| Ghai Pediatrics | Pediatrics, neonatology, adolescent health / pediatric | 2,321 |
| Goljan High Yield Questions | Exam review / unknown identity | 0 |
| Harrison's Internal Medicine | Internal medicine / adult-focused, not adult-exclusive | 18 |
| Khanna Dermatology and STDs | Dermatology, STIs / mixed | 721 |
| Kanski Ophthalmology | Ophthalmology / mixed | 1,582 |
| Lippincott Biochemistry | Biochemistry, basic science / mixed | 1,051 |
| Ali Dermatology Board Review | Dermatology, exam review / mixed | 1,410 |
| Pathoma | Pathology, basic science / mixed | 330 |
| Review of Medical Microbiology | Microbiology, immunology, infectious disease / mixed | 2 |
| Robbins & Cotran Pathology | Pathology, basic science / mixed | 4,724 |
| Rosen's Emergency Medicine | Emergency medicine / mixed | 0 |
| Road Map Emergency Medicine | Emergency medicine, exam review / mixed | 657 |
| Williams Obstetrics | Obstetrics / maternal-fetal | 0 |

The baseline is **32,862 chunks, 21 indexed titles, 24 PDFs**. Zero or very small counts are not full-book coverage. Rosen/Williams previously exceeded extraction limits and sampled Fitzpatrick text was garbled. Metadata cannot recover missing text or repair bad embeddings/OCR. PDF repair/re-ingestion and a clinical retrieval benchmark remain separate work.

## History, answers and verification boundaries

Browser persistence keeps the existing `pluto-chats-v1` key and 30-conversation/100-message limits; cloud/group persistence uses the same shared section schema, including `combined`. Requests carry up to three recent user turns plus completed, cited, notice-free book/combined answers (six entries maximum), clipped to 2,000/4,000 characters and 50,000 UTF-8 bytes of serialized history. Partial/stopped/uncited/warned answers and standalone web sections are excluded. Combined context is explicitly marked mixed and is unavailable to book-only planning/generation or web-search input. Prior claims/citation IDs are never new evidence. New conversations send empty history.

Answers aim for a helpful 400-800 words when supported, with evidence-backed structure rather than padding. Definitions, narrow follow-ups, requested brevity and insufficient evidence stay shorter. Answer ceilings remain 4,800 book / 3,200 web tokens, including reasoning. Unspecified population must remain general with narrow applicability labeled; no invented diagnoses, doses or general-knowledge fallback is authorized.

Offline tests cover planning/schema/refusals/failures/provenance, one-request filters/boosts, indexed-metadata consumption, evidence limits/deduplication, history isolation, planner token accounting and persistent migration dry-run/partial failure/resume/verification/rollback. Host/browser tests use synthetic providers and block external fetches. Administrative live checks cover metadata propagation, keys/counts, label coverage and sampled vector/content preservation, **not** medical answer quality or deployed planner compatibility.

References: [structured outputs](https://learn.microsoft.com/azure/foundry/openai/how-to/structured-outputs), [indexer mappings](https://learn.microsoft.com/azure/search/search-indexer-field-mappings), [child projections](https://learn.microsoft.com/azure/search/search-how-to-define-index-projections), [scoring profiles](https://learn.microsoft.com/azure/search/index-add-scoring-profiles), [hybrid queries](https://learn.microsoft.com/azure/search/hybrid-search-how-to-query).
