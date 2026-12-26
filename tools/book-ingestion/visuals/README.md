# Khanna OCR and visual pilot

This is a **local-first, review-gated supplement**, not another ingestion of the
native library. It does not connect to Azure or automatically approve OCR.
The first profile selects 40 physical pages of the exact 440-page Khanna PDF:
30 development pages and 10 held-out pages, grouped into five-page windows.
Edition is unknown; a filename does not establish an edition.

## Small, reviewed Khanna Azure smoke

`pilot.py` assembles a **new private subset**, without changing a prepared source
release or the running all-book extraction. It accepts one to five explicitly
reviewed visuals from development pages only, no OCR answer prose, and complete
source/caption/asset witnesses. Nonselected records remain quarantined. The
private selection must include the audience permission basis; this is an
admission assertion, not independent legal verification.

Freeze exactly four calibration prompts (one positive, one paraphrase, two
no-match controls), ten checks (four positive, four paraphrase, two no-match),
and one app question before retrieval. Each prompt has `id`, `split`, `kind`,
`question`, and `expected_id` (null for no-match). The question-set object also
contains `app_question` and `app_expected_id`. Cover every selected visual.

```powershell
python .\pilot.py --pilot 'C:\private\khanna-pilot' --selection 'C:\private\selection.json' --questions 'C:\private\questions.json' --output 'C:\private\small-test' --index-name pluto-book-supplements-khanna-test-1234abcd --container pluto-book-assets-khanna-test-1234abcd --tokenizer-root 'C:\existing\compatible-tokenizer'
```

The output includes at most ten content-addressed JPEG variants, image-only
documents, exact embedding inputs, source review, frozen questions, both Search
schemas, and a digest binding all of them. `measurements.json` counts document
and frozen query tokens using installed `js-tiktoken` for
`text-embedding-3-small`; `--tokenizer-root` points to the package containing that
existing dependency. No dependency is installed and no network call is made.
Chat input uses a separate conservative UTF-8 byte allowance, not a purported
exact tokenizer for the chat model.

From the repository root, the separate publisher exposes:

```powershell
node .\apps\api\scripts\book-visual-pilot.mjs dry-run --package 'C:\private\small-test' --tokenizer-root 'C:\existing\compatible-tokenizer'
node .\apps\api\scripts\book-visual-pilot.mjs publish --package 'C:\private\small-test' --tokenizer-root 'C:\existing\compatible-tokenizer' --approval 'C:\private\approval.json'
node .\apps\api\scripts\book-visual-pilot.mjs verify --package 'C:\private\small-test' --tokenizer-root 'C:\existing\compatible-tokenizer' --approval 'C:\private\approval.json'
node .\apps\api\scripts\book-visual-pilot.mjs evaluate --package 'C:\private\small-test' --tokenizer-root 'C:\existing\compatible-tokenizer' --approval 'C:\private\approval.json'
node .\apps\api\scripts\book-visual-pilot.mjs cleanup --package 'C:\private\small-test' --tokenizer-root 'C:\existing\compatible-tokenizer' --approval 'C:\private\approval.json'
```

**Do not run the cloud operations before fresh spending approval.** Approval is
a private JSON with `approved: true`, exact `package_id`,
`measurements_sha256` (the canonical digest of the current dry-run result),
`expires_at`, `budget_inr`, the exported `limits` and `targets`, and `price_basis`.
Its `rates` must contain current INR values for `embedding_million_inr`,
`search_cu_hour_inr`, `search_gb_month_inr`, `blob_read_inr`, `blob_write_inr`,
`storage_retention_inr`, `chat_input_million_inr`,
`chat_output_million_inr`, and `other_cost_allowance_inr`. Do not fill missing
prices with zero or substitute a different deployment's price. Present any
region/contract or usage uncertainty to the approving user.

Search serverless is **CU-hours plus indexed GB-months**, not a flat request
price. The CU/storage allowances are estimates. Supported response headers are
recorded as observed CU-hours; missing usage is recorded as unknown. Active-index
background compute and invoice adjustments are not bounded by a client-side
request count. The tool is not an Azure billing hard-stop.

Cloud operations require the approved existing Search/OpenAI/accounts through
backend environment variables; never persist credentials in a package/receipt.
Only the two uniquely named test resources may be created. Collisions fail
closed. Per-run ownership tokens and package identity are checked before
cleanup. SDK retries are disabled, attempts are reserved to `run.json` before
sending, document vectors are cached against exact inputs, and partial/uncertain
outcomes cannot be blindly republished. Verification compares every key, field,
float32 vector and JPEG byte/hash, then disables vector retrieval before app
access. It also checks the native vectorizer matches the costed deployment.

Visual eligibility uses raw **cosine similarity**, not hybrid `@search.score`.
Hybrid RRF describes rank fusion, not absolute relevance: unrelated and relevant
results can have exactly the same score. The runtime and evaluator share the
query builder and eligibility function. A visual query requests `debug: "vector"`
with the existing `2026-08-01-preview` API and reads
`@search.documentDebugInfo.vectors.subscores.vectors[0].text_vector.vectorSimilarity`.
The package must bind `text_vector` to an HNSW cosine algorithm. This adds no
embedding, Search, ranker or generation request.

Calibration uses only its four prompts and freezes a separating cosine threshold
before the ten checks. RRF remains diagnostic only. Eligible results retain
hybrid order, filtered **before** the three-image limit. Lexical-only results
with empty vector subscores are excluded normally. Missing/malformed telemetry,
unexpected fields/query counts or invalid similarity values fail visibly,
without falling back to RRF or losing independently retrieved prose.
All eight fixed positive/paraphrase checks must contain their
gold ID in displayed top three; both controls must display none. An inseparable
calibration or fixed miss is a failed smoke, not permission to retune the frozen
set. Results/attempts survive failure; no automatic additional questions occur.

Measurements and new run state bind
`visual_relevance_method: "cosine-vector-debug-v1"`; calibration saves the explicit
`min_cosine_similarity` in run state and evaluation receipts for worker validation.
Old RRF measurements/approvals cannot authorize
the new method; ownership-scoped cleanup remains available for old ledgers.
The earlier RRF experiment is closed and its receipts remain immutable.
An offline fix does not authorize rerunning it or spending its unused allowance.
A new live calibration needs a separately bounded package/run and fresh approval;
there is no universal production cosine threshold.
See [Azure hybrid ranking](https://learn.microsoft.com/azure/search/hybrid-search-ranking)
and the [document search REST contract](https://learn.microsoft.com/rest/api/searchservice/documents/search-post?view=rest-searchservice-2026-08-01-preview).

For the one real local answer, preload
`apps\api\scripts\book-visual-pilot-guard.mjs` into **only the Functions Node worker**
using Node's `--import` option. Set private session environment
`BOOK_PILOT_PACKAGE`, `BOOK_PILOT_TOKENIZER_ROOT`, and `BOOK_PILOT_APPROVAL`.
Use the exact staged book configuration and calibrated cosine threshold; web, semantic
ranker and OCR evidence must be off. Keep the existing native index unchanged.
Use Azurite (the existing project-local loopback connection, or
`AzureWebJobsStorage=UseDevelopmentStorage=true`) for chat/history
and analytics; unset cloud analytics, Cosmos and Web PubSub settings. This test
does not validate production cloud-history storage.

The preload permits only the frozen app question in a new chat, one planner,
one answer, one native Search/vectorizer query, one supplemental query embedding
and bounded asset reads. It blocks planner/native automatic retry sends without
changing production code, records provider usage, and intercepts the real Blob
SDK's native HTTP transport. Real Google sign-in remains required; it does not
install fake auth. Reuse the saved answer for viewer, reload and sign-out checks.
Do not set the preload globally or in the separate frontend shell.

Do not infer worker readiness from its console startup message: the normal
`Function: Warning` logging level can suppress preloaded console output.
The guard writes `run.json.app_guard` only after all transport hooks are
installed. Before exposing the test UI, require real HTTP health plus this
receipt, matching package/method/cosine, a worker PID matching `.command.lock`
and a live worker descended from the newly launched host. Reject preexisting
guard receipts; restarting a recorded app attempt requires a new reviewed run.

Always run cleanup after the app test, including failure/interruption, and stop
the local test hosts. Publication/verification/evaluation failures automatically
attempt ownership-scoped cleanup. For an interrupted command, first prove the
PID in `.command.lock` is stopped before removing only that stale lock and
running `cleanup`. Its separate allowance supports bounded recovery; exhausted
attempts need an explicitly reviewed recovery rather than reset counters.
Cleanup does not require the local JPEG files to remain intact, but still
requires the original bound manifest and per-run ownership ledger.
`cleanup.json` verifies live absence. Existing seven-day soft-delete retention
can leave billable deleted bytes; never weaken the account-wide policy.
Keep all source/review/questions, results, usage and cleanup receipts private.

## All supported books

`all_books.py` orchestrates the source-bound pipeline without changing the
original native artifacts or previous prepared releases. It selects only books whose
native batch status is `prepared`, not every PDF or every catalogue entry.
The current library has **14 supported books / 14,992 physical pages**.
The four native packages with no retained narrative remain explicitly excluded.

Run with Python/PyMuPDF and Node.js 24, from this directory:

```powershell
python .\all_books.py inventory --native-root 'C:\private\library-native-v1' --sources 'C:\private\pdfs'
python .\all_books.py prepare --native-root 'C:\private\library-native-v1' --sources 'C:\private\pdfs' --output 'C:\private\library-visuals'
python .\all_books.py prepare --native-root 'C:\private\library-native-v1' --sources 'C:\private\pdfs' --output 'C:\private\library-visuals' --resume --keep-going
python .\all_books.py review --output 'C:\private\library-visuals'
python .\all_books.py package --output 'C:\private\library-visuals' --decisions-root 'C:\private\reviewed-visuals'
```

Inventory verifies exact PDF hashes/page counts and every original native page
witness. The application catalogue is exported with the already-installed
esbuild tool, so book/population/specialty/keyword metadata is not duplicated
or guessed from filenames. If exporting separately, pass the resulting JSON
using `--catalogue`. No Azure dependency or credentials are required.

Preparation processes books sequentially with an exclusive library lock,
immutable profiles/bindings, per-book/page resume and an atomic status ledger.
It renders full-book candidates and page OCR for caption/label discovery.
It generates each book's contact sheets, unreviewed decisions template and
`review\caption-proposals.json`. Native captions and nearby OCR start lines are
**proposals**, not verified pairs; continuation text, panels and association
still need source review. Source/raw records remain immutable.

Use repeated `--book <canonical-id>` options for an incremental subset. Use
`--selection <private-json>` to freeze bounded per-book page lists:
`{"book-id":{"development_pages":[1,2],"held_out_pages":[3]}}`.
Otherwise all physical pages are selected, with the original Khanna held-out
windows retained. A bounded/subset run is reported as such, never as full-library
acceptance. `--keep-going` records failures and continues other books but still
exits nonzero if any selected book fails. Do not remove a lock while its recorded
PID is alive. Rotated pages use source-bound displayed-page coordinates as
described below; unsupported layouts still fail explicitly and never trigger
cloud OCR.

Image/caption matching is layout-assisted, not automatic approval. The current
prefix regex is `^\s*(?:fig(?:ure)?\.?\s*\d|table\s*\d|flow\s*chart)`:
native blocks are preferred, with OCR start lines as additional proposals.
Candidates must be on the same physical page, overlap the visual horizontally,
and start between 12 PDF points above and 100 points below its bottom. This
below-image heuristic does not resolve above-image captions, continuation lines,
multi-panel associations or ambiguous competing captions. All qualifying matches
remain unreviewed until the full source and word witnesses are checked.

For review, copy each book's `review\decisions-template.json` to
`<decisions-root>\<book-id>.json` and complete the source-bound decisions below.
All books default to unreviewed and rights-false. The all-book wrapper is
**images-only**: `prose` must remain empty. A selected book needs at least one
approved visual; a book with none must be deliberately omitted via `--book`,
and that omission is recorded rather than disguised as complete coverage.

Packaging writes a content-addressed directory under `packages\` containing:

- Approved, deduplicated private JPEG assets and their hash/byte manifest.
- Search schema and image-only documents, without fabricated vectors.
- Exact embedding inputs/hashes, immutable review snapshots and a per-book
  active-release registry.
- `deployment-handoff.json` with actual accepted counts/bytes and missing gates.
  Token counts are explicitly unmeasured, embeddings are not generated, no
  resources are uploaded, and `deployment_ready` remains `false`.

This is the local data-preparation script, **not a deployment command**.
The API now consumes a reviewed multi-book registry. Preparation alone still
does not approve publication, establish relevance, or enable the application.
The producer's historical `multi_book_runtime: required_before_deployment`
handoff is intentionally not rewritten; the separate consumer below checks
the current runtime contract and produces a new activation handoff.

### Reviewed library publication and activation

Use `apps\api\scripts\book-visual-library.mjs` from the repository root with Node24.
It consumes the **actual** `all_books.py package` format, not a modified
five-pair pilot manifest. The older smoke commands, packages, frozen questions,
budgets and receipts remain separate and must not be reused.

Package with a new, unique index name, for example:

```powershell
python .\tools\book-ingestion\visuals\all_books.py package --output 'C:\private\library-visuals' --decisions-root 'C:\private\reviewed-visuals' --index-name pluto-book-supplements-library-NEWUNIQUEID
```

Replace `NEWUNIQUEID` with 8-24 lowercase letters/digits before packaging.
Do not rename the index inside an existing immutable package. The default
container is `pluto-book-assets-library-<first-12-package-hash-characters>`;
an explicit `--container` with the same library naming prefix is also supported.
Neither name may collide with any existing resource. These are new index and
container generations in the existing fixed Azure accounts, not new services.

Publication validates the index creation response before uploading JPEGs or
requesting embeddings. Schema checks enforce every requested HNSW parameter
while permitting unspecified service-populated defaults. Private run receipts
retain `created-schema-readback.json`, `provisioning-schema-readback.json` and
`final-schema-readback.json` so a failed schema gate remains diagnosable after
ownership-scoped cleanup.

The consumer validates canonical native-supported book IDs, each source/release,
source-review digest/audience assertion, approved page/caption/visual witnesses,
exact embedding inputs, schema/model compatibility, all JPEG hashes/lengths and
the package identity. It trusts the producer's reviewed source witnesses; it
does not independently reread copyrighted PDFs or certify the human review.
No extracted candidate, label, table or OCR prose is automatically approved.
Any reviewed subset is supported; omitted books remain omitted. All14 require
all14 to have successfully prepared, reviewed, calibrated records.

Before any query, author a **new private frozen benchmark** with this shape:

```json
{
  "schema_version": 1,
  "package_id": "<exact-library-package-hash>",
  "questions": [{
    "id": "unique-question-id",
    "book_id": "<included-canonical-book-id>",
    "split": "calibration",
    "question": "<source-reviewed question>",
    "expected_ids": ["<gold-visual-id>"],
    "allowed_ids": ["<all-source-reviewed-acceptable-visual-ids>"],
    "source_review_note": "<source-backed adjudication>"
  }]
}
```

Each included book needs at least two positive and two no-match prompts in
**each** split (`calibration` and `check`). Questions cannot repeat across
splits. Gold IDs must identify approved package records, with a gold from the
adjudicated book. `expected_ids` contains up to three required visuals;
`allowed_ids` contains up to twelve acceptable candidates. A no-match has both
arrays empty. Review cross-book distractors too: searching is library-wide,
not silently restricted to the prompt's annotated book.

Calibration considers all non-allowed retrieved candidates as negatives for
their own book, and requires observed positive/negative cosine telemetry for
every active book. It freezes separate separating cutoffs before fixed checks;
inseparable/missing telemetry stops the run, without guessed thresholds.
Checks require **every gold displayed and every displayed ID allowed**.
This catches additional unrelated images rather than measuring recall alone.
Do not modify a frozen rubric or retune after seeing its checks. These are
engineering gates, not medical acceptance or precise real-user relevance.
An explicit null vector-field contribution is excluded, never converted into
a similarity score; eligible vector matches in the same response remain usable.
Missing or malformed debug telemetry still fails explicitly. Each private
`evaluation-response-N.json` is saved before record/telemetry parsing so a
failed evaluation remains diagnosable after cleanup. An attempted prompt is
consumed even when parsing fails; do not resume that closed attempt.

### Query-aware caption relevance (opt-in)

`caption-relevance-v2` replaces the final book-wide cosine threshold with one
bounded structured check using the existing `AZURE_OPENAI_CHAT_DEPLOYMENT`.
This is an additional model call, not a free Search feature. The default remains
`cosine-vector-debug-v1` for compatibility; neither supplement flag is enabled
by choosing a method.

The checker sees only the standalone question and up to12 reviewed candidate
captions/discovery contexts, not image pixels or clinical answer evidence.
Null vector contributions are excluded; malformed telemetry still fails.
It returns zero to three known candidate IDs, each with one to three distinct
`source_refs` from that candidate's supplied spans. Each reference identifies
the field and original UTF-16 start offset in a deterministic segment of at
most400characters; boundaries never split a Unicode surrogate pair. Original
source text, whitespace and PDF line-break hyphens remain unchanged. The model
does not copy or repair source quotes. Unknown/duplicate IDs or references,
cross-candidate/missing references, extra quote fields, refusal, incomplete output,
oversized data and provider errors fail explicitly; there is no cosine fallback,
automatic retry or forced gallery. Independent prose remains usable with an
unavailability notice. Exact source membership verifies provenance, **not semantic
correctness**; actual relevance still requires independently frozen live checks.

Request/response bounds are131072/65536UTF-8 bytes and2400maximum output tokens,
within the existing20second supplement deadline. Model usage joins chat metrics.
The library ledger reserves each attempt, full request bytes and maximum output
tokens before sending, binds the model/method into measurements and retains
bounded raw model output before parsing.

For a **new independently prepared** scope, add
`--relevance-method caption-relevance-v2` to every library command, including
dry-run/cleanup. Its measurement adds up to one relevance call per frozen
question, aggregate request bytes and maximum output tokens. Chat-model input
tokens are explicitly **unmeasured**: the embedding tokenizer is not claimed
compatible. Obtain a fresh model/cost/retention approval, including these calls
and deployment/schema compatibility; no old INR50 allowance covers them.
Never reopen a closed run or repeat consumed calibration prompts.
The retired `caption-relevance-v1` copied-quote output and activation are not
silently upgraded: v2 changes the prompt/response contract and measurement
binding and requires fresh acceptance before production enablement.

All source-backed calibration rubrics must pass before fixed checks begin.
No numeric threshold is fitted in this mode. Fixed checks keep the same
every-gold/every-displayed-ID rubric and cannot be tuned or repeated.
The activation handoff remains default-off and records the explicit method
and model; its registry has no global/per-book cosine cutoffs. Changing method
without removing legacy cutoffs fails configuration validation.
Real signed-in acceptance needs a separately approved guard accounting for
planner + relevance + answer calls; the old cosine smoke guard is not permission
for this extra call. Hosted release and live model-quality gates remain separate.

```powershell
$common = @('--package', 'C:\private\library-visuals\packages\<package-hash>', '--benchmark', 'C:\private\library-benchmark.json', '--tokenizer-root', 'C:\existing\compatible-tokenizer')
node .\apps\api\scripts\book-visual-library.mjs dry-run @common
```

Dry-run makes zero requests, verifies assets and measures exact document/query
tokens with installed `js-tiktoken`. It reports request/input/token limits,
asset bytes, exact targets and `measurements_sha256`. Use that returned hash
in approval (do not hash the output including its own hash field).
Present actual current costs, including Search CU/background/index storage,
Blob operations/retention, query embeddings and billing uncertainties.
No cost is inferred from the old small smoke. Obtain a fresh explicit approval:

```json
{
  "schema_version": 1,
  "approved": true,
  "package_id": "<package-hash>",
  "measurements_sha256": "<dry-run-measurements-hash>",
  "index_name": "<exact-packaged-library-index>",
  "container": "<exact-measured-library-container>",
  "expires_at": "<approved-ISO-expiration>",
  "max_observed_search_cu_hours": "<approved-positive-number, not a string>",
  "cost": {
    "estimate_inr": "<measured-positive-number, not a string>",
    "ceiling_inr": "<approved-number-at-least-estimate, not a string>",
    "pricing_basis": "<current-pricing-and-uncertainty-record>",
    "invoice_hard_stop": false,
    "excludes_existing_resource_charges": true
  },
  "retention": {
    "decision": "retain-until-release-decision",
    "soft_deleted_bytes_may_be_billed": true
  }
}
```

The numeric placeholders must be replaced with actual approved numbers.
Client limits and observed request CU are **not an Azure invoice hard-stop**;
absent CU headers remain unknown. Verify shared retention/pricing before
approval; cleanup cannot eliminate retained deleted-byte charges or change
account-wide retention. Approval covers this explicit retained staging decision,
not real chatbot calls or production deployment.

After that separate approval only:

```powershell
$approved = $common + @('--run', 'C:\private\new-library-run', '--approval', 'C:\private\library-approval.json')
node .\apps\api\scripts\book-visual-library.mjs publish @approved
node .\apps\api\scripts\book-visual-library.mjs verify @approved
node .\apps\api\scripts\book-visual-library.mjs evaluate @approved
node .\apps\api\scripts\book-visual-library.mjs activation @approved
```

Keep the run folder outside Git and outside the immutable package. Publication
requires untouched new state, claims only new owned resources, disables SDK
retries, batches document embeddings/index writes and persists exact vector
caches. Verification reconciles the complete key set, every text/metadata and
float32 vector, and every uploaded image byte/hash before making vectors
non-retrievable. It uses bounded batches rather than loading all library vectors
into memory. Attempts are reserved before sends; partial or uncertain outcomes
cannot be blindly resumed or repeated. Inspect receipts and clean up instead.

Legacy cosine evaluation shares runtime query/cosine logic: one embedding and one library-wide
visual Search per frozen question, global hybrid order and a three-image cap.
Question identities are saved before requesting; interrupted evaluations cannot
restart. No web, planner, chat generation, semantic ranker or OCR evidence call
is made. Failures attempt ownership-scoped cleanup and retain private receipts.
Success retains resources under the approved staging retention decision.

`activation.json` is offline and leaves **both flags false**. It contains a
`BOOK_SUPPLEMENT_REGISTRY` JSON string with per-book source/release/review/count
and measured cosine cutoffs, shared index/container/deployment settings, and
legacy settings to **remove**, not leave blank. Add the storage secret only in
the backend's approved secret settings; never put it in this file or the UI.
The application still makes just one supplemental embedding and at most two
Search requests, not one per book. Explicit requested books and population
filters apply before retrieval and are checked again on returned records.

Authenticated assets resolve by their own active release and fixed private
content-addressed path. Removing/replacing a release makes old history images
unavailable; other books and cited answer text continue working. Browser
history/direct/group events retain stable source IDs, not tokens or object URLs.
Captions and labels never become clinical answer evidence.

For rollout, deploy the reviewed code through the existing
`.github\workflows\deploy-production.yml` process (Static Web Apps `apps\frontend\web\out\` and
Functions `apps\api\dist\`), initially with both flags off. After separately approved
real signed-in local/staged chatbot acceptance, production approval and backend
registry/secret configuration, enable `ENABLE_BOOK_VISUALS` only. Keep
`ENABLE_BOOK_OCR_EVIDENCE=false` for image-only packages. Verify the hosted
answer, both book galleries, private thumbnail/display requests, popup,
direct/group persistence, history, sign-out and retired assets. Roll back by
disabling visuals or restoring the previous whole index/container/registry
settings together; never modify the native index.

To discard a staged generation:

```powershell
node .\apps\api\scripts\book-visual-library.mjs cleanup @approved
```

For an activation-prepared generation, first disable deployed supplement readers
and explicitly add `--confirm-disabled true`. Cleanup verifies package/ownership
markers and live absence, never deletes a shared account/native index/chat
container, and still works after local JPEG corruption. It can use the original
expired approval for ownership recovery, without authorizing new paid work.
For a stopped process, verify its exact PID is dead before removing only its
stale `.command.lock`. Never reset attempts or reopen old frozen evaluations.

## Local preparation

Use Python 3.11+ with `requirements.txt` and Windows PowerShell with the
`Windows.Media.Ocr` en-GB recognizer installed. Reuse an existing compatible
PyMuPDF environment when available. Run from this directory:

```powershell
python -m unittest discover -s tests -v
powershell.exe -NoProfile -File .\ocr-windows.ps1 -Capabilities
python .\pipeline.py prepare --source 'C:\private\book.pdf' --prior-pages 'C:\private\native\pages' --output 'C:\private\khanna-pilot'
python .\pipeline.py validate --output 'C:\private\khanna-pilot'
python .\pipeline.py prepare --source 'C:\private\book.pdf' --prior-pages 'C:\private\native\pages' --output 'C:\private\khanna-pilot' --resume
python .\review.py --output 'C:\private\khanna-pilot'
```

Outputs must be outside a Git working tree. Never commit a PDF, page image,
crop, raw OCR transcript, reviewed textbook text, vectors or credentials.
Do not point this tool at the paused native retrieval evaluation or run its
original runners. The old native index and extraction implementations are
read-only inputs, not this pipeline's writable workspace.

`binding.json` binds the exact PDF, selected prior page manifests, profile,
implementation, adapter, PyMuPDF and OCR runtime. Changed-input resume fails.
Pages checkpoint atomically; a failed page can reuse its completed matching
local OCR tiles. An interrupted writer's lock must not be removed while its
recorded PID is alive. Windows OCR has no confidence field; no confidence is
fabricated. Nonzero OCR rotation is an explicit geometry-review condition.
PDF rotations of 90/180/270 degrees are supported separately: native image,
vector and text rectangles are mapped with the PDF rotation matrix into the
displayed-page frame used by rendering and OCR. Original `find_tables` rectangles
already use that frame and must not be rotated again. The source-bound release
stores the forward/inverse matrices, original/display bounds and source crop
rectangles. Neither the PDF nor the original native manifests is modified.

The pilot OCRs selected full pages to retain word geometry for prose, captions
and labels. It does not OCR the other 400 pages or assume every OCR word is
missing from native evidence. Complete PDF regions, not standalone embedded
bitmap objects, are rendered for candidates. Tiny/invalid/background regions
are recorded for review, not silently clipped or published.

## Source review and packaging

Copy `review\decisions-template.json` to your own private decisions file;
its default unreviewed/rights-false values deliberately cannot be published.
Open the private `review.html`, `review\pages-*.png`,
`review\visuals-*.png`, individual full-size assets and the original source.
Contact sheets are navigation aids, not proof that a crop/caption is correct.
All candidates start unreviewed. Check full panels, legends, table footnotes,
caption association, source/page, decimals, units, inequalities and negation.
Do not infer a flowchart branch or table relationship from flattened OCR.

An explicit private decisions JSON must contain:

- The exact `release_id` and `rights` with `all_authenticated: true` and a
  documented `basis`. Learning/PoC status does **not** establish those rights.
- Every page: `page`, `preview_sha256`, and `disposition` (`reviewed` or
  `quarantined`).
- Every visual candidate: `id`, `record_sha256` (canonical candidate digest),
  and either `status: quarantined` with `reason`, or
  `status: retrieval-approved`, `kind`, corrected source-witnessed `caption`,
  `caption_word_indices`, `raw_caption_sha256`, and `source_review_note`.
- Each separately approved prose passage: `status: evidence-approved`, `page`,
  `preview_sha256`, explicit ordered `word_indices`, `raw_text_sha256`,
  source-checked `text`, and `source_review_note`.

Hashes of text/records use the canonical JSON `digest` function, not an
unquoted string's file hash. Raw OCR is immutable; any reviewed replacement
is explicit. Words overlapping any candidate visual cannot be promoted as
prose, including when that visual is quarantined. Prefer retained native text;
do not manufacture additional evidence by OCRing it again.

```powershell
python .\pipeline.py package --output 'C:\private\khanna-pilot' --decisions 'C:\private\review-decisions.json'
```

This writes `approved-release.json` only after all gates pass. It still says
`cloud_approval: required` and makes zero network calls. Optional source-reviewed labels use `label_word_indices`, `raw_labels_sha256`
and an explicit `label_text`; witnesses must lie inside that visual. Optional
native context uses `context_native_block_indices`, `context_sha256` and
`context_review_note`; only retained native blocks qualify, and the reviewer
must establish actual relevance, not just proximity. These fields enrich
discovery only, never the visual's answer-evidence `chunk`. Exact embedding
inputs and their UTF-8 SHA256 hashes are frozen in the approved package.

Before any Search evaluation, freeze the separate source-reviewed 20 visual,
10 prose and 10 control questions and the agreed held-out splits. Report
missing source/type coverage. Never reuse the old paused benchmark, repeat its
uncertain request, or invent gold answers from this OCR.

## Application integration (off by default)

The existing API/UI implement typed optional `bookVisuals` and source/page
provenance across direct/group streaming, cloud messages and browser history.
Only stable IDs/provenance are persisted, never image bytes, SAS links, bearer
tokens or object URLs.

`ENABLE_BOOK_VISUALS` and `ENABLE_BOOK_OCR_EVIDENCE` are independent and default
to `false`. Required settings are documented in `apps\api\.env.example`. The pilot
is deliberately limited to `khanna-dermatology-std`. Invalid enabled settings
fail visibly. A release must have a separately measured/calibrated
`BOOK_VISUAL_MIN_COSINE_SIMILARITY` in `[-1, 1]`; no default is supplied.
Remove retired `BOOK_VISUAL_MIN_SCORE`: enabled visuals explicitly reject it,
even when the new setting is also supplied. A numeric RRF threshold must never
be reinterpreted as a cosine threshold. See the same-response debug contract above.

When enabled, there is one planned question as before, one supplemental query
embedding, and at most two sidecar Search requests (one per enabled type).
The embedding response must be `text-embedding-3-small`, 1536 dimensions.
Native and approved OCR candidates are interleaved before existing per-book,
eight-excerpt and character limits. Figure/table/flowchart OCR never enters
generation. Supplemental failures produce an explicit notice; native/web
evidence can still answer. Visual-only matches do not manufacture a clinical
answer.

Images use authenticated GET
`/api/book-assets/{releaseId}/{assetId}/{thumbnail|display}`.
The server checks exact origins and Google authentication, validates opaque
IDs, resolves the active approved release, downloads a fixed private Blob path,
and verifies bounded JPEG bytes and SHA256. Disabled/retired assets return 404;
provider/integrity errors return 503. Query-string tokens, arbitrary paths,
public assets and original-PDF downloads are not supported.

The browser fetches with an Authorization header and revokes temporary object
URLs on popup close/unmount/sign-out. Book-only mode works without web. New
answers show at most three book/web visuals in total, books first, through the
shared compact same-page dialog. Loading/error notices are explicit.

## Azure approval and release boundaries

The extraction CLIs, application builds and tests never publish. Only the
separately approved small-test publisher above performs cloud writes. Reuse the
existing app/backend/Search/embedding/storage resources, with a **new private
book container**, separate from `pluto-chat-blobs`, and a **new sidecar index**.
Never run the legacy indexers or replace the native index.

The sidecar schema needs a key `id`, `record_type`, `release_id`,
`source_sha256`, `review_status`, `allowed_audience`, canonical metadata,
`physical_page`, `title`, `edition`, `retrieval_text`, optional `chunk`,
`kind`, `caption`, and variant hashes/byte counts. Filter identity, review,
audience and canonical fields; make discovery/title/keyword/specialty text
searchable. `text_vector` is a non-retrievable 1536-dimensional cosine vector
with a named HNSW profile. Visual records have no answer-evidence `chunk`.
Store only accepted, content-addressed variants at
`{release_id}/{variant_sha256}.jpg`, deduplicating identical bytes while
retaining every approved visual's source occurrence in Search.

Before creating/uploading anything, approve the actual accepted package,
rights for **all signed-in direct/group users**, exact resources/operation
limits, measured image bytes/tokens, budget and retention. Then implement/run
bounded publication with uncertain-outcome receipts and per-record
reconciliation, and run the frozen retrieval/actual-packing evaluation. Merely
counting indexed documents is not reconciliation.

Storage persists and incurs ongoing charges; indexing/embeddings, per-question
Search/model requests and authenticated Blob reads have separate usage costs.
Turning features off does not delete assets or stop storage charges.
No previous test allowance covers these operations.

After staged retrieval gates, separately approve live synthesis smokes, PR,
production deployment and enablement. Verify hosted direct/group requests,
second-member delivery, removal/blocking, saved history and chat expiry.
Rollback disables both feature flags; the active native index stays unchanged.
Only after pilot acceptance separately approve the remaining Khanna pages and
other supported books. This is not whole-book or clinical-safety certification.
