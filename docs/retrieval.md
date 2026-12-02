# Medical retrieval and conversation context

## What this release changes

The runtime uses the source-controlled [book catalogue](../api/src/server/book-catalog.ts) to enrich retrieved chunks by normalized **exact filename/title**, including case, punctuation and `.pdf` normalization. It does not guess a book from a partial title. Each catalogue entry contains the exact blob filename, stable book ID, specialties, broad population scope, verification status and public bibliographic references. Unknown/new filenames remain `unknown` rather than being classified automatically.

**This release does not change Azure index fields, blobs, the indexer, access permissions or production settings.** Catalogue enrichment works with the existing `chunk_id`, `parent_id`, `title`, `chunk` and `text_vector` schema. The same catalogue can drive a separately reviewed ingestion migration later.

### Source inventory

The `medicinebooks` container contains these 24 PDFs. The catalogue holds their full exact filenames and source URLs; shortened titles below are for readability. Publisher/library descriptions verify a title's subject, **not the uploaded PDF's identity, exact edition, extraction quality or every passage's patient population**. A page for a newer edition does not establish that edition is uploaded. Training level (MBBS, USMLE, board review) is not patient age.

| Source | Subjects | Broad scope |
| --- | --- | --- |
| Fitzpatrick's Dermatology in General Medicine | Dermatology | Mixed |
| 100 Cases in Clinical Medicine | Clinical medicine | Mixed |
| 100 Cases in Surgery | Surgery | Mixed |
| A Practical Guide to Obstetrics & Gynecology, Richa Saxena | Obstetrics, gynecology | Obstetric/reproductive |
| A Short Course in Psychiatry | Psychiatry (filename only) | Unknown; exact title unresolved |
| Anesthesiology Examination and Board Review, 7E | Anesthesiology | Mixed; filename year unverified |
| BRS Gross Anatomy, Chung, 7E | Anatomy, basic science | Mixed |
| Bailey & Love's Short Practice of Surgery, 25E | Surgery | Mixed |
| Case Files: Critical Care | Critical care | Mixed |
| ECG Problems (150) | Cardiology, ECG | Unknown; likely title match, PDF identity unverified |
| First Aid Q&A for the USMLE Step 1 | Basic science, exam review | Mixed |
| Ghai Essential Pediatrics | Pediatrics, neonatology, adolescent health | Pediatric |
| Goljan High Yield Questions for USMLE | Exam review (filename only) | Unknown; exact publication unresolved |
| Harrison's Principles of Internal Medicine, 19E | Internal medicine | Adult-focused, not adult-exclusive |
| Illustrated Synopsis of Dermatology and STDs, Neena Khanna | Dermatology, sexually transmitted infections | Mixed |
| Kanski's Clinical Ophthalmology, 8E | Ophthalmology | Mixed |
| Lippincott Biochemistry, 6E | Biochemistry, basic science | Mixed |
| McGraw-Hill Specialty Board Review: Dermatology, Asra Ali | Dermatology, exam review | Mixed; includes pediatric dermatology |
| Pathoma: Fundamentals of Pathology | Pathology, basic science | Mixed; educational review, not patient-care instructions |
| Review of Medical Microbiology, 13E | Microbiology, immunology, infectious disease | Mixed |
| Robbins & Cotran Pathologic Basis of Disease, 9E | Pathology, basic science | Mixed |
| Rosen's Emergency Medicine, 8E | Emergency medicine | Mixed |
| USMLE Road Map: Emergency Medicine | Emergency medicine, exam review | Mixed |
| Williams Obstetrics | Obstetrics | Maternal/fetal; may also discuss newborns |

`mixed` means no exclusive patient population was established, **not** that each passage is age-neutral. `adult-focused` is an orientation, not a hard pediatric exclusion. `obstetric` does not mean every gynecology passage concerns pregnancy. No numeric age range is assigned to a book from its title. The three filename-only entries are deliberately not used to invent an exclusive population.

## Retrieval and evidence selection

1. Construct one bounded query from the current question. For explicit follow-ups (for example, "why?", "explain the second point", "what about a 40-year-old?"), add recent user questions back to the latest standalone topic, within the supplied six-entry history. Assistant text is never included in the retrieval query. A fresh standalone question does not automatically inherit earlier topics or patient ages.
2. Run hybrid text/vector search over `chunk,title`, with vector `k: 50` and `top: 50`. Query vectorization uses the existing vectorizer; no separate planner or embedding call is added by the application.
3. If at least five of the first ten candidates come from a catalogued pediatric book for an adult/unspecified question, run one supplemental query excluding those titles. If an explicitly pediatric question has no catalogued pediatric source in its first ten candidates, run one supplemental query restricted to pediatric titles. The supplemental query returns at most 30 candidates, uses `preFilter`, and shares the original 45-second deadline. Filters use the documented `search.ismatch` function on the **existing searchable `title`** field; the title need not be filterable. Unknown titles remain eligible in the broad query.
4. Fuse broad/scoped result positions using reciprocal rank fusion, deduplicating chunk IDs. Never compare raw scores from different query pools as if they were clinical confidence. A supplemental request failure is a retrieval error, not a successful no-evidence answer.
5. Reject unreadable text; label book scope and explicit passage population cues; apply bounded rank penalties to mismatched narrow populations. Prefer suitable evidence without hard-deleting all population-specific material. Penalize repeated selection from the same book, cap each book at three passages, remove exact/near-duplicate excerpts, and admit at most eight excerpts of 4,000 characters, 32,000 characters total. Diversity only reorders retrieved candidates; it does not fetch arbitrary unrelated books or establish that a passage supports an answer.

The deterministic follow-up/population rules are deliberately conservative and are not an LLM query planner or clinical classifier. Explicit numeric ages in `year/month/week/day/hour old` and `age/aged` forms are recognized; under 18 versus 18+ is only a **retrieval preference convention**, not a universal clinical pediatric boundary. Comparisons, negations, ranges, or unsupported wording can stay mixed/unspecified. The model still receives the original question, exact age/unit and evidence and must state applicability limits. The reader's onboarding age band is never used as a patient's age. If context is ambiguous, ask for clarification rather than silently selecting a patient population.

### Optional semantic reranking

Leave `AZURE_SEARCH_SEMANTIC_CONFIGURATION` **absent** to preserve non-semantic hybrid search. To opt in later, verify semantic-ranker availability and pricing for the existing Search service, then set it to the actual semantic configuration name (the inspected index has `rag-1795508603194-semantic-configuration`). This adds `queryType: semantic`; `k: 50` supplies the semantic candidate pool. An existing semantic configuration does not by itself mean the app was using it, or that requests are free. Misconfiguration is surfaced as a retrieval failure, not silently downgraded.

No additional Azure resource is necessary. However, a supplemental query can incur another Search/query-vectorization operation, and larger evidence/history/output budgets can increase model tokens and latency. Optional semantic ranking can incur its own charges. No new deployment correctness jobs or automatic billable evaluations are added.

## History and answer behavior

Browser persistence stays `pluto-chats-v1`: up to 30 conversations, 100 messages each, no server database or cross-device synchronization. Each request includes up to three recent user turns and their completed, cited, notice-free **book** answer sections, at most six entries. User text is clipped to 2,000 characters and book-answer context to 4,000; serialized history is capped at 50,000 UTF-8 bytes to leave room for the current question and request metadata under the existing HTTP body limit. Partial/stopped/uncited/unverified sections and web sections are excluded. For a combined answer, only its book section is included, with `includeWeb: false` describing that sanitized history entry's content, not the original UI mode.

Previous assistant text helps resolve pronouns and references such as "the second point", but **is not medical evidence**. Old citation IDs cannot be reused as sources for a new answer. The current book evidence must support every factual paragraph. A new conversation sends empty history. The web branch still gets only user-authored context; neither retrieved book excerpts nor earlier generated book/web answers are sent to public web search.

Answers aim for a helpful 400-800 words when warranted by the question and supporting evidence, with supported structure rather than padding. Narrow follow-ups, definitions, requested brevity and insufficient evidence stay shorter. Maximum output tokens are 4,800 for books and 3,200 for web, including reasoning tokens; these are ceilings, not guaranteed lengths. Model calls retain the existing 90-second branch deadlines and no automatic retries.

When population is unspecified, answers must remain general, explicitly label pediatric/adult/pregnancy-specific material and ask for age when it matters. Pediatric-only evidence must not become an unlabeled general recommendation. More detailed prompts do not authorize invented doses, diagnoses, clinical recommendations or general-knowledge fallback.

## Separate future index-metadata migration (not applied here)

Before uploads or filtering by new fields, review the following as a separate cloud change:

1. Export the existing index, skillset/projections, indexer and blob metadata for rollback, retaining all permission-related settings. Inventory indexed titles/counts and resolve filename mismatches; a blob inventory alone is not proof of indexed coverage.
2. Add retrievable/filterable `book_id` (`Edm.String`), `population_scope` (`Edm.String`) and `specialties` (`Collection(Edm.String)`) fields, plus a catalogue-version marker. Preserve existing fields, vector dimensions/profiles and permission controls. Do not query/filter new fields before verifying them.
3. Choose a tested metadata source for ingestion and project it into **every child chunk**. The inspected skillset projects `/document/pages/*` into the chunk index with `skipIndexingParentDocuments`; tagging a blob or mapping a parent field alone does not populate child documents. Inspect the actual enrichment-tree paths and collection encoding rather than guessing them. Preserve the existing chunk/vector/title and `RbacScope` mappings. Keep unknown books explicitly unknown and retain unrelated blob metadata.
4. For existing chunks, an approved paginated metadata-only `merge` using the exact current `chunk_id` can avoid re-embedding. It must handle batch/document failures explicitly, verify the existing indexer can preserve those same values on subsequent runs, and record rollback values/counts. Do not upload empty text/vectors, use `mergeOrUpload` to create partial chunks, reset the indexer or rebuild embeddings just to attach metadata. Editing blob metadata can itself mark documents changed and trigger enrichment; assess schedules, caching and costs first.
5. Verify per-book/chunk coverage, sampled labels, filter recall and a normal authorized indexer refresh before switching application filters to new fields. Use a reviewed versioned index/alias migration only if required by schema constraints; keep a rollback path. Do not delete the current index or weaken access controls.

This procedure is a design/runbook, not an executed or validated migration tool. Until such a migration, the checked-in catalogue is the runtime metadata authority and the existing schema remains sufficient.

## Validation and limitations

Offline regression tests cover general/adult/child selection, explicit ages and conflicts, supplemental-query construction/failures, duplicate/source crowding, chained follow-ups, topic switches, bounded history, and book/web provenance. A browser regression covers follow-up payloads after reload and isolation after New conversation. These tests use synthetic passages and mocked provider responses, not a medical quality benchmark or a live-index evaluation.

The original corpus had 32,862 chunks. Rosen's Emergency Medicine and Williams Obstetrics exceeded extraction limits; sampled Fitzpatrick text was garbled. A catalogue entry is not proof its PDF was successfully indexed. Metadata, larger candidate pools and prompts cannot recover text that was never extracted, validate OCR or guarantee clinical correctness. PDF repair/re-ingestion and a reviewed clinical retrieval benchmark remain separate work. There is no added pre-retrieval LLM call; revisit query rewriting only if measured failures warrant it.

References: [hybrid queries](https://learn.microsoft.com/azure/search/hybrid-search-how-to-query), [full-text filter functions](https://learn.microsoft.com/azure/search/search-query-odata-full-text-search-functions), [child index projections](https://learn.microsoft.com/azure/search/search-how-to-define-index-projections), [semantic ranking billing](https://learn.microsoft.com/azure/search/semantic-search-overview#availability-and-pricing).
