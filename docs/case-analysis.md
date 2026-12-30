# Case-sheet analysis: user and operator guide

## Release boundary

This feature is **default off**. Local synthetic tests are engineering evidence,
not real-provider acceptance or clinical validation. The restricted trial may
send an original to Azure OCR only with lawful-upload/provider-retention consent
and separately approved resources and charges. The manual workspace saves only
reviewed redacted copies and their OCR. The separately consented automatic private
document-chat flow saves unreviewed extracted text, question and answer, never the
original document. This is not approval for a general
identifiable-patient rollout or a claim of anonymization/compliance.

It reads case-sheet **text**, not radiographs, ECG traces, pathology slides or
other diagnostic pixels. Document chat gives a focused answer to the question,
with citations and limitations, rather than requiring a full clinical report.
The legacy manual workspace gives observations, possible differentials,
opposing/missing findings, urgent considerations and questions/investigations
for clinician assessment. Neither is a definitive
diagnosis, prescription, emergency-triage system or assurance that danger is absent.

## Document questions in New conversation

1. Sign in normally. On **New conversation**, choose **Attach** beside the
   question input. When document processing is enabled, every signed-in account
   can upload without account enrollment or an allowlist. Available private cloud
   conversation storage is required, not a separate private-chat feature or case page.
   The chat no longer exposes **My cases**/**Group cases** navigation or a
   **Private document** mode. Group chats do not expose document upload.
2. Select one plain PDF or JPEG/PNG, at most ten pages and 25 MB. The backend
   validates actual file contents; unsupported or malformed documents fail.
   Mixed-content documents are accepted. Reasoning focuses on the question and
   is instructed to ignore unrelated administrative or other details while
   preserving clinically relevant context. Ignoring text is not redaction:
   Azure OCR receives the original and reasoning receives its extracted text.
3. Type the question you want answered. Choose **Include web** or book-only.
   There is no permission checkbox or inline disclosure: the attachment shows
   only the file name and a remove button. Pressing **Send** authorizes the
   processing described in this document (Azure OCR, reasoning, optional web
   research, 30-day text retention and billing).
   Remove the attachment to send an ordinary book question instead.
4. Press **Send**. Original bytes go transiently through the API to Azure OCR.
   The application does not retain those bytes or offer an original download.
   Extracted text and the question go to the separate case-reasoning deployment;
   the ordinary chat deployment and prompt are not used.
5. The model plans medical research relevant to the question. Validated generic
   clinical queries reach book retrieval and, if enabled, isolated trusted-domain
   web research. That research model receives only the generated generic query:
   no OCR, user question, book passages or conversation. It may make up to five
   search-tool calls. Actual billable requests can differ from tool calls. Failed,
   invalid or over-limit web research is not repeated: when usage is known and
   budget remains, the answer uses available book evidence with a prominent
   **Partial answer** warning. If books fail instead, valid web evidence can support
   a visibly limited answer. Missing usage, exhausted budgets or no usable evidence
   still stop unsupported generation rather than fabricate an answer.
   Identifier checks are not a guarantee of anonymization.
6. Progress and the cited answer appear in the same conversation. No separate
   case page, OCR-confirmation step or manual search-query approval is required.
   Your question and Medeula's answer use the normal chat layout and the same
   answer renderer as ordinary questions: Markdown headings and bullet lists,
   inline **B1**/**W1** citation chips that open the book passage or website,
   and an **Additional sources** row for uncited evidence. Answer limitations
   appear as a final **Limitations** list. There is no separate Sources panel.
   Raw OCR, OCR-reference links, model/usage metadata and a
   separate document-delete control are not displayed in normal chat. This does
   not mark extracted text as human-reviewed or change its retention or validation.
   Check handwriting,
   clinical values, units and negations against the original before acting.
   Final reasoning uses the planner's question-relevant OCR passages; the full OCR
   remains retained. Report output stays within the remaining token allowance.
   Monetary reservation limits apply only when explicitly enabled by an operator.
   The normal result has no partial-answer warning. If a generated statement
   fails citation, numerical-source or safety checks, that statement is withheld
   and a short notice below the answer identifies the failed check and count.
   Supported statements remain visible without another model call. If no statement
   passes, generation fails explicitly rather than publishing an unsupported answer.
7. Refreshing restores the answer through authenticated, no-store case reads.
   Only a neutral opaque reference is kept in ordinary cloud/browser chat
   history and it is excluded from subsequent ordinary model context. Text,
   question and answer stay in private case storage for 30 days from creation.
   Automatic document chats cannot be shared with a group or developer reviewer.
8. Use the chat bar's **Stop response** button during upload or background
   processing, including after reload. There is no separate stop button beside
   the answer. Successful cancellation refreshes the saved status and restores
   the composer; an unconfirmed cancellation remains an explicit error.
   The normal document answer has no delete button or raw-extraction disclosure.
   Authorized deletion APIs, the legacy workspace and 30-day expiry remain intact.
   Failed requests show their reason inline rather than a document-details panel.
   Already submitted provider work may be charged. Provider retention, storage
   recovery windows and operational cleanup caveats below still apply.

Monetary checks are **disabled by default in every environment**:
`CASE_ENFORCE_BUDGETS=false`. There is no per-document INR check, global/user daily
money ceiling, required pricing snapshot or currency-based report-output cutoff.
Azure still charges for processing. Automatic document chats use a fresh
32K-input / 8K-output ceiling per model call, not one shared workflow token cap.
Actual output ceilings remain 1,600 planning, 1,600 web research and 6,400
reporting tokens, including reasoning. Aggregate usage is still recorded.
Page/file limits, one OCR pass and up-to-five web-tool calls remain.
An operator can explicitly enable the older reservation controls with
`CASE_ENFORCE_BUDGETS=true`; only then must the estimated INR 10 envelope and
persistent global/user daily limits admit the request.
There are no automatic paid retries. A failed or uncertain attempt must be
reconciled before explicitly authorizing another upload. Do not reuse expired
rate snapshots or past live-test spending approvals.

The API uses authenticated `POST /api/cases/chat` with the question, direct
conversation ID, request ID, web choice and literal processing/lawful-upload
consent. `PUT /api/cases/{id}/extract/{fileId}` accepts the transient binary
document. Existing case jobs, retention, no-store reads and deletion are reused;
queue messages contain opaque case/job IDs only.

## Manual reviewed-redaction workspace

This legacy workspace remains available for existing retained cases; it is not
linked from the normal conversation interface.

1. Sign in normally and open `/cases/` for the manual reviewed-redaction
   workflow, or an existing authorized group-case link.
2. Confirm permission/consent to send the original to Azure OCR, including provider
   retention, and to review redaction before saving or analysis. **New private case**
   creates a private draft, even from a group.
3. Upload JPEG/PNG photos or a plain PDF. The aggregate ceiling is five photos
   plus one PDF, ten actual pages and 25 MB, counting both original upload bytes
   and normalized stored bytes. Convert HEIC first. Encrypted PDFs, forms, links,
   annotations, attachments and active PDF content are unsupported. Invalid or
   oversized documents fail rather than losing pages.
4. Choose one source at a time. Its first OCR pass returns a temporary preview;
   the original bytes and raw OCR are not written to application Blob/Table/Queue,
   logs or browser storage. The whole estimated allowance, including **both OCR
   passes**, is reserved before submission. Mask identifying areas on every
   page, using drawn rectangles or recognized-word coordinates where available.
   Names, signatures, precise dates, addresses and identifying codes can be missed
   by OCR: review the image, not just its recognized words.
5. Approve every page only when identifiers are masked and clinical text is
   legible, then **Save reviewed redacted copy only**. A fresh PNG or image-only
   PDF burns masks into pixels and does not copy underlying PDF text, annotations
   or metadata. Rendering is capped at eight megapixels/page; check small print.
   Every source page is retained. Nothing is silently cropped to fit a limit.
   Refresh/navigation/sign-out discards unsaved originals/OCR; no automatic paid
   preview retry occurs. A failed/interrupted submission consumes its attempt;
   reconcile its outcome before authorizing a new one.
6. **Start OCR** runs the saved-copy pass. Compare every OCR page with its
   **redacted** source. Correct decimals, units, negations,
   drug names, chronology and lab-row associations. Uncertain words are
   highlighted; high confidence is not clinical certainty. Mark unreadable facts
   as unknown. Check every page before confirming.
7. Confirm the corrected revision. A separate reasoning deployment plans book
   queries and one generic medical web query. This does not yet send that query
   to a web-search model.
8. Review/edit the **input query for isolated web research**, removing identifying
   details and precise encounter dates. Approve the disclosed behavior, then
   analyze. Only this query is sent to the dedicated search-model step: no case
   narrative, private follow-up, book passages or conversation. The model may
   reformulate it when searching. One search-tool invocation is allowed, but
   it is not a one-billable-request guarantee. Missing usage or more than one
   reported billable search stops further report generation, without retry;
   submitted work can already be charged. Automated identifier checks do not
   prove anonymization.
9. Read the report, its confirmed-fact references, book excerpts and linked
   web research. Web evidence is explicitly labeled an **AI-generated search
   summary**, not a verbatim source excerpt or independently verified guidance.
   A trusted domain does not establish currency, applicability or correctness.
   Native book passages may have only book-level provenance; an unavailable page
   number or edition is not invented.
10. Refresh/revisit **My cases** to restore saved revisions. A follow-up uses the
   case workflow and a new estimated allowance, reusing OCR without submitting
   the original pages again. Editing/reconfirming text also creates a new revision
   and planning attempt. Neither action silently overwrites earlier reports.
11. Use **Delete this case early** when appropriate. Otherwise expiry is fixed
    at 30 days from creation; follow-ups and sharing do not extend it.

If upload selection was wrong, delete the private draft and create a corrected
one before starting OCR. There is no per-file draft removal in this version.

### Sharing

Group publication is an explicit uploader action after a report is complete.
It grants the chosen source files, current confirmed revision and its existing
reports to **all current and future group members while they remain members**.
Later private revisions/follow-ups are not automatically published. Republish
explicitly to change the grant. From **Group cases**, choose **Choose my private
case to publish to this group** to select an existing private case without
exposing it; only the later publication action shares it. **View shared group
cases** switches back to the shared list. An uploader viewing a shared case can open its
private editing view. Leaving/removal/group expiry denies subsequent server reads;
group ownership cannot edit somebody else's case or grant developer consent.

**Add neutral case link to this conversation** is optional and requires an
existing authorized cloud conversation. Publish a group grant before adding its
link. Cloud/browser chat history receives only a neutral label and opaque case
reference, never OCR, sources, reports, case-follow-up text or file bytes. A
reference is not an access token and is excluded from ordinary model context.
Revocation makes its target unavailable. Early deletion and 30-day case expiry
also remove that case's cards from every recorded cloud conversation, preserving
ordinary messages and other cases. A failed cleanup stays durably pending for
maintenance to retry; case access is already denied.

Open group chats receive a content-free deletion event when realtime is
available. Initial loading and one-shot visible-tab catch-up remove stale cached
cards in direct and group chats, even when no new messages arrive. An offline
browser, old client or downloaded copy cannot be remotely erased; authorization
still denies the deleted target. Already seen material/screenshots cannot be
recalled.

Developer review has two independent gates: a backend reviewer subject grant
and uploader opt-in for the specific case revision. `/review/` lists only
consented cases. Reviewers can compare retained redacted copies, saved-copy OCR, confirmed text,
reports and citations, and save report-bound quality notes; notes do not rewrite
the report. Consent-change/read attempts have private, case-retained audit
records with opaque actor/revision IDs; reads fail closed if the audit cannot
persist. Withdrawal immediately denies subsequent server reads. Refocusing
the browser rechecks access and clears a denied view. Already downloaded or
seen material/screenshots cannot be recalled.

## Architecture and data boundaries

```text
Static Next.js case/reviewer pages + existing Google authentication
  -> transient original upload / Document Intelligence OCR (no app source storage)
  -> browser-only all-page masking and irreversible flattened export
  -> authenticated Azure Functions case API
  -> private Blob redacted sources/revisions/evidence/reports + Table state/budgets/grants
  -> Storage Queue (opaque case/job IDs only)
  -> isolated document-normalization worker
  -> Document Intelligence v4 prebuilt-read
  -> mandatory human OCR confirmation
  -> dedicated reasoning deployment: bounded planning
  -> native book Search + isolated query-only Responses API web_search step
  -> same dedicated deployment: bounded structured report
  -> immutable persistence before completion
```

Ordinary chat's deployment/prompts, book ingestion/index content, reviewed book
visuals and web-image behavior are not replaced. Cases reuse native prose search
and the built-in search mechanism, not ordinary chat's prompts, query planning,
model selection, conversation history or image settings. The isolated search
model receives only the approved generic query. Its tool has a server-set domain
allowlist and low search context. No separate direct Web IQ resource, AppID or
key is required. Built-in search is powered by Web IQ underneath: applicable
charges, terms and the external data-processing boundary still apply.
Allowed result hosts are WHO, NICE, CDC, NHS, ICMR and PubMed; actual result URLs
are checked as well. Citations must reference URLs actually returned by the
completed search or pages it opened. A multi-step response that also opens or
searches within pages is accepted: off-domain or unknown citations are skipped,
sources are capped at eight and the summary at 4,000 characters, and research
fails only when no trusted cited source remains. Billable searches still come
from `num_requests`. Rejected research logs only the case ID and failure code.
The summary and its linked sources are saved together, not
misrepresented as independently retrieved verbatim excerpts. No arbitrary URL
fetch or image search is performed. Indexed/cached content is not a guarantee of
current live-page access.

Original preview metadata contains only opaque IDs, sizes, hashes, page counts,
attempt state and provider-cleanup references, never original bytes or OCR text.
Incomplete attempts are not resubmitted by maintenance. Stale preview leases are
reconciled as failed; provider-result cleanup remains pending until successful.
Obvious residual identifiers in saved-copy OCR are rejected before OCR persistence
or reasoning, but this limited check cannot guarantee anonymization. Human image
redaction and OCR correction remain mandatory.

Case blobs are private and delivered through authenticated `private, no-store`
responses. Browser object URLs are temporary and revoked on unmount/sign-out.
Case content is not written to localStorage, sessionStorage or IndexedDB.
Application logs contain safe stages/codes and opaque IDs, not clinical text,
original filenames, search queries or credentials.

### Failure, duplicate and cost behavior

The monetary reservation, INR 5 manual / INR 10 automatic, daily-ledger and
rate-expiry gates described below apply **only with explicit
`CASE_ENFORCE_BUDGETS=true`**. The default bypasses these financial gates; it does
not bypass technical limits, source validation, clinical safeguards, ownership
or duplicate-call protection. Missing/expired pricing does not block the default
workflow, and unavailable pricing is not represented as a zero-cost estimate.

Table ETags, persistent job intent, unique worker leases, a global worker slot
and durable reservations survive refresh/scale-out. Queue duplication does not
authorize another paid attempt. An OCR operation reference is saved and polled
without resubmission. Unknown external-call outcomes require reconciliation:
do not blindly delete intent or reset a job to retry it.

Planning schemas enumerate the actual document span IDs instead of accepting any
C-number. Repeated known references are deduplicated in their original order;
unknown references still stop research and answer generation. Failures identify
the planning stage and retain a content-free reason/count (`plan-unknown-refs`)
and the reported token usage, without saving a rejected clinical draft or
automatically repeating a paid request.

Book/web failure, no usable evidence, missing usage, invalid structured output,
context overflow and incomplete output are visible failures/incomplete analyses,
not proof that no diagnosis or book answer exists. Confirmed text is never
silently shortened to fit. Book excerpts and AI-generated cited web summaries
are not complete sources. Known-reference/number/dose checks are structural guards, not proof of
clinical correctness or complete detection of unsafe recommendations.

Automatic document chats use per-call token limits described above. Their final
answer retains all selected OCR text and supported citations while excluding
storage-only metadata; reusable schema definitions are sent once. The structured
output consists only of answer blocks with citation arrays and limitations.
Prompt `case-support-v12` asks for each block to be Markdown in the ordinary
chat style (a direct opening answer, then `###` headings with short paragraphs
or bullet lists) and forbids internal field names such as `humanReviewed`.
Citations are required by the prompt for factual document observations and
medical explanations, not for every paragraph. Reasoning, clarifying questions
and uncertainty may have empty citation arrays when they add no new patient
facts or factual medical assertions; they render as normal prose without a
reference-context label or partial-answer warning solely for missing citations.
Unknown supplied references and undeclared inline citation markers are still
rejected. The validator does not semantically classify uncited prose, so prompt
compliance and clinical review remain necessary. Numerical patient
content must match its cited OCR text; numbers from general references cannot
be borrowed as patient findings. A block may compare a patient value with an
explicitly labelled reference bound (for example "Hb 8.5 g/dL is below the general
reference range of 13-17 g/dL" or "above the reference threshold of 30") when it
cites both the document line and the B/W source. Only numbers introduced by a
reference label (reference/normal range, threshold, cut-off, limit, range) are
exempt from the document-text check: a cited range must appear as the same
complete range in a single cited source, a single threshold must appear with
the same sign, and unit multipliers such as "× 10^9" must appear in that source.
Range dashes are normalized so they are not read as minus signs, and numbers
inside identifiers such as HbA1c or CA19-9 are not treated as separate values.
Every other number in a block with document citations must occur in its cited
document text, so unlabelled values ("normal at 15", "fell from 15 to 8.5") cannot
be borrowed from books. The prompt prefers ranges printed on the report itself
and keeps other general numerical values in B/W-only blocks.
Numeric formatting such as trailing decimal zeroes is normalized losslessly;
alphanumeric clinical values are checked intact, and known inline citation
markers and Markdown list/heading numbers are not mistaken for measurements.
These checks do not prove semantic
entailment or clinical correctness. Failed paragraphs are withheld individually,
with the reason/count retained in the partial-answer warning. Complete answers
do not receive that warning. Invalid JSON, incomplete output and entirely
unsupported answers still fail without an automatic paid retry. When every
paragraph is rejected, content-free reason counts survive model-error wrapping
and storage instead of a generic `unsupported-answer` alone; rejected clinical
drafts are not retained. These checks can be exercised with fixed synthetic
responses, stored evidence and blocked external providers; no paid model or web
request is needed to reproduce the validation behavior.
Certainty checks distinguish scoped cautions such as "not a definitive diagnosis"
and "cannot be ruled out conclusively" from affirmative diagnostic claims.
A negation elsewhere in a sentence does not waive a separate unsafe assertion
or a personalized dose instruction. These checks are not a general language
understanding or clinical-safety guarantee.

The legacy manual workspace's planning, isolated web research and reporting
retain the clinical-report schema and its mandatory observation/differential/
assessment citations. Saved reports remain readable alongside focused answers.
Its model calls
share the 32,000-input and
8,000-output/reasoning allowance. Per-call output limits are 1,600 planning,
1,600 research and up to 6,400 reporting, always reduced to the actual shared
remainder. Research reserves at least 2,400 remaining output tokens for the
report. Admission bounds serialized request bytes including tools, schema,
instructions and framing; it does not pretend an embedding tokenizer measures
chat usage. Actual research-token receipts are checked before reporting, since
the application cannot pre-count provider-injected search context. A token
overrun stops further generation, but submitted usage can already be charged.

At most two 300-character native queries have a 2,000-token embedding estimate;
one estimated billable web request and both OCR passes are reserved. Five source
pages mean ten billable OCR pages; ten source
pages mean twenty, which may exceed INR 5 and must visibly stop/re-scope before
submission. Reasoning tokens are already part of output. The additional research
model call uses this same aggregate envelope, not an unaccounted extra allowance.

Read billable searches from `tool_usage.web_search.num_requests`, never from the
number of tool output items. A missing/invalid receipt fails closed; available
partial usage is retained with an uncertainty flag. More than one reported
billable search stops report generation and requires reconciliation. Zero
billable searches with a real completed tool invocation is valid: the durable
attempt counter still prevents a duplicate. A successful research receipt is
retained even when parallel book retrieval fails. Saved reports include all
three steps' token totals and the reported billable search count.

The **INR 5 limit is an estimated application allowance, not an Azure invoice
hard stop**. A versioned, unexpired rate/FX snapshot and headroom are mandatory.
Daily application/user ledgers conservatively retain full reservations even after
failure or lower actual usage; they are not automatically refunded. Reported
model usage is retained where available, including invalid-output failures.
Timeouts/crashes can leave exact provider usage unknown. Storage, Functions,
Search baseline/transactions, monitoring, egress, provider retention and taxes
are additional unless explicitly priced in a separately approved live scope.

## Operator configuration

Use backend Function App settings/approved secret storage, never frontend
`NEXT_PUBLIC_*` settings or committed environment files.

| Setting | Meaning |
| --- | --- |
| `ENABLE_CASE_ANALYSIS` | Default `false`; enables new uploads/jobs/provider work for every authenticated account, with no uploader allowlist |
| `CASE_ENFORCE_BUDGETS` | Default `false` in every environment: no monetary enforcement; `true` explicitly opts into INR reservations/daily caps and requires current rates |
| `ENABLE_CASE_REVIEW` | Default `false`; backend reviewer access/sharing |
| `CASE_REVIEWER_SUBJECTS` | Separate comma-separated authorized reviewer `sub` values |
| `CASE_STORAGE_CONNECTION_STRING` | Explicit approved private case account; no analytics/chat fallback |
| `CASE_OCR_ENDPOINT`, `CASE_OCR_API_KEY` | Approved Document Intelligence resource, including result cleanup |
| `CASE_REASONING_DEPLOYMENT` | Dedicated approved affordable reasoning deployment, proposed GPT-5 mini |
| `AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_API_KEY` | Existing Azure OpenAI resource containing that separate deployment; reused for isolated built-in web research |
| `AZURE_SEARCH_ENDPOINT`, `AZURE_SEARCH_API_KEY`, `AZURE_SEARCH_INDEX`, `AZURE_SEARCH_API_VERSION` | Existing read-only native book search configuration |
| `CASE_DAILY_ALLOWANCE_INR` | Only when enforcement is enabled: explicit application-wide daily reservation ceiling, 5–10,000 |
| `CASE_USER_DAILY_ALLOWANCE_INR` | Only when enforcement is enabled: explicit per-user daily reservation ceiling, 5–1,000 |
| `CASE_RATE_SNAPSHOT` | Required/current only when monetary enforcement is enabled; never invent zero-cost rates |
| `GOOGLE_CLIENT_IDS` (or `GOOGLE_CLIENT_ID`), `ALLOWED_ORIGINS` | Google token audiences (Web, Android, iOS) and exact frontend origins |

`CASE_RATE_SNAPSHOT` requires `version`, an ISO `validUntil`,
`inputPerMillionUsd`, `outputPerMillionUsd`, `ocrPerThousandUsd`,
`webPerThousandUsd`, `embeddingPerMillionUsd`, `inrPerUsd`, and `headroom`
(1.1–3). Verify current selected deployment/region/agreement meters and FX before
creating it. The planning illustration used USD 0.25/M input, 2/M output,
1.50/1,000 OCR pages and 7/1,000 web requests; these are **not verified live rates
or an execution approval**. Provider/deployment/native-index/prompt and rate
bindings are checked across a reservation. Freeze the actual deployed model
version and index vectorizer configuration too; a deployment alias does not
itself guarantee immutable underlying service configuration.

There is no `CASE_WEB_API_KEY` dependency. Verify built-in `web_search` support,
domain filters, source and usage receipts on the chosen reasoning deployment
under separate paid-test approval. Do not change subscription-wide blocked-tool
policies, accept provider terms or create a standalone Web IQ account implicitly.
Prompt/provider bindings changed for this workflow; old in-flight reservations
must be reconciled, not silently reused.

The adapter initializes table `plutocases`, private container
`pluto-private-cases`, and queue `pluto-case-jobs` in the explicitly chosen
account. Configure Functions host storage normally as well. Keep the v4 storage
extension bundle in `host.json`; otherwise HTTP can work while queue jobs never
run. Production is HTTPS only; HTTP storage is allowed only for a loopback
emulator. Verify region, allowed processing geography, storage privacy, RBAC/key
handling and service terms before enabling.

The current implementation uses explicit server-side keys/connections; it does
not claim managed-identity support for these new adapters.

### Retention, cleanup and operations

Tombstoning denies new reads/writes before purge. Persistent maintenance removes
expired/deleted blobs and grants, dispatches saved runnable jobs and reconciles
pending OCR result deletion. One failed case is logged and does not prevent
cleanup of later cases; the maintenance invocation still fails visibly.
Case metadata journals each cloud conversation before a card can be saved.
Deletion fences that case/conversation in the message table before removing
its cards. ETag-conditional transactions prevent delayed appends, message
updates and feedback writes from restoring them. Opaque case-ID/deleted-state
guard rows remain after ordinary chat cleanup; they contain no clinical
content, sources, reports or uploader identity. Do not remove these concurrency
fences as if they were expired messages.
Daily reservation ledgers older than 30 days are pruned. Tombstones retain opaque
case/deletion metadata and pending provider-cleanup references, not source text
or an uploader identity after successful purge.

Set `ENABLE_CASE_ANALYSIS=false` to stop new work. **Do not remove the case
storage connection or unregister timers to disable uploads**: authorized reads,
early deletion, expiry and provider cleanup must continue. Keep OCR cleanup
credentials available independently of expired model/rate configuration.
Missing cleanup credentials leave persistent pending cleanup and an explicit log;
they do not prevent application blob expiry.

Review storage soft-delete, versions, snapshots and backups separately.
Application deletion is not an immediate physical-erasure promise. DI result
deletion and reasoning `store:false` do not mean zero provider retention; verify
the actual service privacy, abuse-monitoring and data-geography terms.

Monitor safe job/maintenance failure codes, poison queue messages, stale leases,
pending OCR cleanup and reservation exhaustion. Diagnose stage/state before
authorizing a new attempt; never interpret an uncertain provider timeout as
permission to retry for free.

## Verification and release

Use Node 24 and the existing verification commands in the repository README.
Case unit tests cover review/citations/limits, provider boundaries, immutable
workflow state, ownership/consent, duplicate delivery, stale leases, deletion/
expiry card cascades, cleanup retries and concurrent card-write rejection.
`bun run test:host` runs actual Functions/Queue/Table/Blob transport and the
packaged file worker with synthetic providers and external fetches blocked.
The Playwright case suite exercises upload, mandatory review, query approval,
report/reload, browser-storage separation, publication of an existing private case,
later-member access and membership loss, neutral cloud links, reviewer consent
withdrawal/regrant, unsaved-note clearing, sign-out cleanup and role rejection.
It also verifies actual group-card deletion preserves ordinary messages and
empty-message catch-up removes cached cards from direct and group chats. Redaction
tests cover transient-only originals, duplicate/uncertain attempt refusal,
two-pass allowance, cleanup failures/stale leases and deletion/expiry/pause races.
The PDF browser test applies the production CSP with only the local API origin
substituted, masks both pages and checks the retained PDF is image-only, has no
original metadata and is delivered without caching.
Built-in search tests check query-only inputs, domain/citation provenance,
partial/missing/excess usage, no retries, combined token accounting and book
failure after successful web research. Browser checks cover the revised consent,
summary-versus-excerpt label, source links and saved billable-search count.
These fixture credentials/results are not real Google/provider/clinical proof.

`node apps/api/scripts/check-case-worker.mjs apps/api` checks packaged JPEG/PDF processing.
The production workflow repeats it against the **Linux production-only staged
dependencies before creating the release ZIP**. A Windows result does not count
as Linux validation. Do not bypass a failing Linux packaging gate.

Before a hosted release:

1. Obtain fresh approval for the concrete Azure resources, bounded fixtures,
   provider operation counts, current rates/cost envelope and retention.
2. Verify actual DI handwriting/page behavior, built-in search domain filters,
   applicable web-provider terms and the dedicated model's version, structured
   outputs, low effort and token/billable-search receipts.
3. Independently clinician-review held-out synthetic/de-identified cases for OCR
   ambiguities, invented values, negation, age/pregnancy/population differences,
   unsupported conclusions, urgent presentations and prompt injection. Model
   self-grading and successful JSON parsing are not clinical acceptance.
4. Test distinct real accounts for private/group/new-member/removed-member access,
   exact-revision sharing, authorized reviewer consent and withdrawal.
5. Merge/release through the normal PR/main/protected-production workflow with
   flags off, verify hosted routes/authenticated photo and PDF previews/CSP/queues, then explicitly
   enable document processing for all signed-in accounts. Upload availability
   does not grant access to another user's documents or reviewer permissions.
   No identifiable-patient rollout is implied.

Rollback disables new processing/review as appropriate without disabling
authorized deletion and retention. Keep source evidence and explain any unknown
provider outcome; never silently upgrade the model or loosen privacy controls.
