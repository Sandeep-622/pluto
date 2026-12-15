"""Prepare all supported books locally; package only explicitly reviewed images."""

import argparse
from contextlib import contextmanager
import hashlib
import html
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

import pipeline
import review


HERE = Path(__file__).resolve().parent
BOOK_ID = re.compile(r"^[a-z0-9][a-z0-9-]+$")


def atomic_write(path, content):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(dir=path.parent, prefix=path.name + ".", suffix=".tmp", delete=False) as stream:
        temporary = Path(stream.name)
        try:
            stream.write(content)
        except BaseException:
            stream.close()
            temporary.unlink()
            raise
    try:
        os.replace(temporary, path)
    finally:
        temporary.unlink(missing_ok=True)


def atomic_json(path, value):
    atomic_write(path, pipeline.canonical(value) + b"\n")


def private_output(output, *inputs):
    output = Path(output).resolve()
    if any((parent / ".git").exists() for parent in (output, *output.parents)):
        raise ValueError("Private book output must be outside a Git working tree")
    for value in inputs:
        source = Path(value).resolve()
        if output == source or source in output.parents or output in source.parents:
            raise ValueError("Output must not overlap a source/native input directory")
    return output


@contextmanager
def library_lock(output):
    lock = Path(output) / ".library.lock"
    with lock.open("x", encoding="ascii") as stream:
        stream.write(str(os.getpid()))
    try:
        yield
    finally:
        lock.unlink()


def load_catalogue(path=None):
    if path:
        value = pipeline.read_json(path)
    else:
        process = subprocess.run(["node", str(HERE / "export-catalogue.mjs")],
                                 capture_output=True, text=True, encoding="utf-8", timeout=60)
        if process.returncode:
            raise RuntimeError(f"Application catalogue export failed: {process.stderr.strip()[:500]}")
        value = json.loads(process.stdout)
    if value.get("schema_version") != 1 or not isinstance(value.get("books"), list):
        raise ValueError("Invalid application catalogue")
    result = {}
    required = {"population_scope", "specialties", "keywords", "source_type", "metadata_version", "metadata_status"}
    for book in value["books"]:
        identity, metadata = book["book_id"], book["metadata"]
        if not BOOK_ID.fullmatch(identity) or identity in result or set(metadata) != required:
            raise ValueError("Invalid or duplicate catalogue metadata")
        if metadata["metadata_version"] != "1" or metadata["metadata_status"] != "reviewed":
            raise ValueError("Catalogue metadata is not reviewed")
        if metadata["population_scope"] not in {"mixed", "adult-focused", "adult-only", "pediatric", "obstetric", "unknown"}:
            raise ValueError("Invalid catalogue population")
        if metadata["source_type"] not in {"textbook", "review", "casebook", "unknown"}:
            raise ValueError("Invalid catalogue source type")
        for key in ("specialties", "keywords"):
            if not isinstance(metadata[key], list) or not metadata[key] or any(
                not isinstance(item, str) or not item.strip() for item in metadata[key]
            ):
                raise ValueError("Invalid catalogue discovery metadata")
        result[identity] = metadata
    return result


def inventory(native_root, sources, catalogue):
    import pymupdf
    native_root, sources = Path(native_root).resolve(), Path(sources).resolve()
    manifest = pipeline.read_json(native_root / "manifest.json")
    batch = pipeline.read_json(native_root / "batch-status.json")
    if batch["fingerprint"] != manifest["fingerprint"] or pipeline.digest(manifest["contract"]) != manifest["fingerprint"]:
        raise ValueError("Native selection and batch status do not match")
    descriptors = {}
    for book in manifest["contract"]["selection"]["books"]:
        identity = book["book_id"]
        if not BOOK_ID.fullmatch(identity) or identity in descriptors:
            raise ValueError("Invalid or duplicate native book identity")
        descriptors[identity] = book
    statuses = {}
    for book in batch["books"]:
        identity = book["book_id"]
        if identity not in descriptors or identity in statuses:
            raise ValueError("Unexpected or duplicate native book status")
        statuses[identity] = book["status"]
    if set(statuses) != set(descriptors):
        raise ValueError("Native book status is incomplete")
    books, excluded, hashes = [], [], set()
    for identity in sorted(descriptors):
        if statuses[identity] != "prepared":
            excluded.append({"book_id": identity, "status": statuses[identity]})
            continue
        book = descriptors[identity]
        if identity not in catalogue:
            raise ValueError(f"Supported book is missing from the application catalogue: {identity}")
        filename = book["filename"]
        if Path(filename).name != filename or "/" in filename or "\\" in filename or not filename.lower().endswith(".pdf"):
            raise ValueError("Invalid source filename")
        if not pipeline.SHA.fullmatch(book["source_sha256"]) or book["source_sha256"] in hashes:
            raise ValueError("Invalid or ambiguous duplicate source PDF hash")
        hashes.add(book["source_sha256"])
        if type(book["page_count"]) is not int or book["page_count"] <= 0:
            raise ValueError("Invalid source page count")
        source = sources / filename
        if pipeline.file_hash(source) != book["source_sha256"]:
            raise ValueError(f"Source PDF hash differs: {identity}")
        with pymupdf.open(source) as document:
            if document.is_encrypted or document.page_count != book["page_count"]:
                raise ValueError(f"Unreadable source or page count differs: {identity}")
        folder = native_root / identity
        state_path = folder / "state.json"
        state = pipeline.read_json(state_path)
        if state["complete"] is not True or state["fingerprint"] != manifest["fingerprint"] or state["book"] != book:
            raise ValueError(f"Native source preparation is incomplete or mismatched: {identity}")
        witnesses = state["pages"]
        if len(witnesses) != book["page_count"] or sorted(w["page"] for w in witnesses) != list(range(1, book["page_count"] + 1)):
            raise ValueError(f"Native page witnesses are incomplete: {identity}")
        for witness in witnesses:
            if type(witness["page"]) is not int or not pipeline.SHA.fullmatch(witness["sha256"]):
                raise ValueError("Invalid native page witness")
            if pipeline.file_hash(folder / "pages" / f"{witness['page']:05}.json") != witness["sha256"]:
                raise ValueError(f"Native page witness changed: {identity}, page {witness['page']}")
        books.append({**book, "source": str(source), "prior_pages": str(folder / "pages"),
                      "native_state_sha256": pipeline.file_hash(state_path), "metadata": catalogue[identity]})
    if not books:
        raise ValueError("The native selection contains no prepared supported books")
    return {"schema_version": 1, "native_fingerprint": manifest["fingerprint"],
            "native_manifest_sha256": pipeline.file_hash(native_root / "manifest.json"),
            "native_status_sha256": pipeline.file_hash(native_root / "batch-status.json"),
            "catalogue_sha256": pipeline.digest(catalogue), "books": books, "excluded": excluded}


def profiles_for(books, selection=None):
    defaults = pipeline.read_json(HERE / "khanna-pilot.json")
    if selection is None:
        selection = {}
    if not isinstance(selection, dict):
        raise ValueError("Page selection must be a per-book JSON object")
    if set(selection) - {book["book_id"] for book in books}:
        raise ValueError("Page selection names an unsupported book")
    profiles = {}
    for book in books:
        identity = book["book_id"]
        held_out = defaults["held_out_pages"] if identity == defaults["book_id"] and book["source_sha256"] == defaults["source_sha256"] else []
        pages = {"development_pages": [n for n in range(1, book["page_count"] + 1) if n not in held_out],
                 "held_out_pages": held_out}
        if identity in selection:
            pages = selection[identity]
            if set(pages) != {"development_pages", "held_out_pages"}:
                raise ValueError("Explicit selection requires development_pages and held_out_pages")
        profile = {**defaults, "book_id": identity, "source_sha256": book["source_sha256"],
                   "page_count": book["page_count"], "title": book["filename"][:-4],
                   "edition": book["edition"], "metadata": book["metadata"], **pages,
                   "selection_reason": "Full-book local preparation; source review and independent retrieval evaluation remain required."}
        pipeline.validate_profile(profile)
        if len(pages["development_pages"]) + len(pages["held_out_pages"]) != book["page_count"]:
            profile["selection_reason"] = "Explicit bounded selection; not full-book recovery or evaluation approval."
        profiles[identity] = profile
    return profiles


def chosen_books(books, requested):
    identities = {book["book_id"] for book in books}
    if requested and (len(set(requested)) != len(requested) or set(requested) - identities):
        raise ValueError("Duplicate or unsupported --book selection")
    return [book for book in books if not requested or book["book_id"] in requested]


def caption_proposals(page):
    lines = {}
    for index, word in enumerate(page["words"]):
        lines.setdefault((word.get("tile", 0), word.get("line", index)), []).append(index)
    result = []
    for visual in page["visuals"]:
        candidates = []
        box = visual["bbox"]
        def nearby(rect):
            return box[3] - 12 <= rect[1] <= box[3] + 100 and min(rect[2], box[2]) > max(rect[0], box[0])
        for index, block in enumerate(page["native_blocks"]):
            if pipeline.CAPTION.match(block["text"]) and nearby(block["bbox"]):
                indices = [i for i, word in enumerate(page["words"]) if
                           pipeline.intersection(word["bbox"], block["bbox"]) / pipeline.area(word["bbox"]) > 0.5]
                raw = " ".join(page["words"][i]["text"] for i in indices)
                candidates.append({"origin": "native-block", "native_block_index": index,
                                   "text": block["text"], "word_indices": indices,
                                   "raw_caption_sha256": pipeline.digest(raw) if indices else None})
        for indices in lines.values():
            words = [page["words"][i] for i in indices]
            raw = " ".join(word["text"] for word in words)
            if pipeline.CAPTION.match(raw) and nearby(pipeline.union([word["bbox"] for word in words])):
                candidates.append({"origin": "ocr-start-line", "text": raw, "word_indices": indices,
                                   "raw_caption_sha256": pipeline.digest(raw)})
        result.append({"id": visual["id"], "page": page["page"], "status": "unreviewed",
                       "candidates": candidates,
                       "review_note": "Check the full source, continuation lines, panels and association. These are proposals, never approved captions."})
    return result


def prepare_review(folder):
    folder = Path(folder)
    integrity = pipeline.validate(folder)
    proposals = [item for path in sorted((folder / "pages").glob("*.json"))
                 for item in caption_proposals(pipeline.read_json(path))]
    pipeline.write_json(folder / "review" / "caption-proposals.json",
                        {"release_id": integrity["release_id"], "visuals": proposals, "source_review": "not_implied"})
    summary_path = folder / "review" / "review-summary.json"
    receipt_path = folder / "review" / "all-books-review-complete.json"
    if receipt_path.exists():
        receipt = pipeline.read_json(receipt_path)
        summary = pipeline.read_json(summary_path)
        if receipt["release_id"] != integrity["release_id"] or receipt["summary_sha256"] != pipeline.digest(summary):
            raise ValueError("Review completion receipt differs from the source release")
        for asset in receipt["sheets"]:
            path = folder / "review" / asset["file"]
            if path.name != asset["file"] or pipeline.file_hash(path) != asset["sha256"]:
                raise ValueError("Review contact sheet is missing or changed")
        return summary
    summary = review.contact_sheets(folder)
    sheets = sorted([*(folder / "review").glob("pages-*.png"), *(folder / "review").glob("visuals-*.png")])
    expected = (summary["pages"] + 7) // 8 + (summary["visuals"] + 15) // 16
    if len(sheets) != expected:
        raise ValueError("Review contact sheets are incomplete")
    pipeline.write_json(receipt_path, {"release_id": integrity["release_id"],
                                      "summary_sha256": pipeline.digest(summary),
                                      "sheets": [{"file": path.name, "sha256": pipeline.file_hash(path)} for path in sheets]})
    return summary


def save_status(output, binding, state):
    atomic_json(output / "state.json", state)
    rows = []
    for book in binding["inventory"]["books"]:
        identity = book["book_id"]
        profile = binding["profiles"][identity]
        rows.append({"book_id": identity, "source_pages": book["page_count"],
                     "selected_pages": len(pipeline.validate_profile(profile)), **state["books"][identity]})
    report = {"books": rows, "all_books_prepared": all(row["status"] == "prepared" for row in rows),
              "all_pages_selected": all(row["source_pages"] == row["selected_pages"] for row in rows),
              "source_review": "required", "cloud_approval": "required", "deployment_ready": False, "network_requests": 0}
    atomic_json(output / "library-report.json", report)
    links = "".join(f'<li>{html.escape(row["book_id"])}: {html.escape(row["status"])}'
                    + (f' - <a href="books/{row["book_id"]}/review.html">unreviewed images and OCR</a>'
                       if row["status"] == "prepared" else "") + "</li>" for row in rows)
    atomic_write(output / "review.html", (
        '<!doctype html><meta charset="utf-8"><title>Private all-book visual review</title>'
        '<h1>Private all-book visual preparation</h1><p>Not publication approval, clinical validation or deployment readiness.</p>'
        + "<ul>" + links + "</ul>").encode("utf-8"))
    return report


def prepare_library(native_root, sources, output, catalogue, selection=None, requested=None, resume=False, keep_going=False):
    output = private_output(output, native_root, sources)
    if output.exists() and not resume:
        raise ValueError("Library output exists; use --resume with identical inputs")
    discovered = inventory(native_root, sources, catalogue)
    chosen = chosen_books(discovered["books"], requested)
    binding = {"schema_version": 1, "inventory": discovered, "profiles": profiles_for(discovered["books"], selection),
               "runner_sha256": pipeline.file_hash(__file__),
               "pipeline_sha256": pipeline.file_hash(HERE / "pipeline.py"),
               "adapter_sha256": pipeline.file_hash(HERE / "ocr-windows.ps1"),
               "review_sha256": pipeline.file_hash(HERE / "review.py")}
    output.mkdir(parents=True, exist_ok=True)
    with library_lock(output):
        pipeline.write_json(output / "library-binding.json", binding)
        pipeline.write_bytes(output / "all-books-snapshot.py", Path(__file__).read_bytes())
        for identity, profile in binding["profiles"].items():
            pipeline.write_json(output / "profiles" / f"{identity}.json", profile)
        state_path = output / "state.json"
        state = pipeline.read_json(state_path) if state_path.exists() else {
            "binding_sha256": pipeline.digest(binding), "books": {book["book_id"]: {"status": "pending"} for book in discovered["books"]}}
        if state["binding_sha256"] != pipeline.digest(binding) or set(state["books"]) != set(binding["profiles"]):
            raise ValueError("Library checkpoint belongs to different inputs")
        failures = []
        for book in chosen:
            identity = book["book_id"]
            state["books"][identity] = {"status": "preparing"}
            save_status(output, binding, state)
            print(json.dumps({"book_id": identity, "status": "preparing",
                              "selected_pages": len(pipeline.validate_profile(binding["profiles"][identity]))}),
                  flush=True)
            folder = output / "books" / identity
            try:
                release = pipeline.prepare(book["source"], book["prior_pages"], binding["profiles"][identity],
                                           folder, resume=resume and folder.exists())
                summary = prepare_review(folder)
                geometries = pipeline.read_json(folder / "binding.json")["page_geometry"]
                state["books"][identity] = {"status": "prepared", "release_id": release,
                                             "visual_candidates": summary["visuals"], "ocr_words": summary["ocr_words"],
                                             "rotated_pages": sorted(int(n) for n, g in geometries.items() if g["rotation"])}
                print(json.dumps({"book_id": identity, **state["books"][identity]}), flush=True)
            except Exception as error:
                state["books"][identity] = {"status": "failed", "error_type": type(error).__name__,
                                             "error": str(error)[:1000]}
                failures.append(identity)
                save_status(output, binding, state)
                print(json.dumps({"book_id": identity, **state["books"][identity]}), flush=True)
                if not keep_going:
                    raise RuntimeError(f"Book preparation failed: {identity}: {error}") from error
            save_status(output, binding, state)
        if failures:
            raise RuntimeError(f"Preparation failed for {', '.join(failures)}; inspect library-report.json")
        return save_status(output, binding, state)


def search_schema(name):
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{1,127}", name):
        raise ValueError("Invalid supplemental index name")
    fields = [{"name": "id", "type": "Edm.String", "key": True, "filterable": True}]
    for field in ("record_type", "release_id", "source_sha256", "book_id", "review_status", "allowed_audience",
                  "metadata_version", "metadata_status", "population_scope", "source_type"):
        fields.append({"name": field, "type": "Edm.String", "filterable": True})
    for field in ("specialties", "keywords"):
        fields.append({"name": field, "type": "Collection(Edm.String)", "searchable": True, "filterable": True})
    for field in ("title", "caption", "retrieval_text"):
        fields.append({"name": field, "type": "Edm.String", "searchable": True})
    for field in ("edition", "kind", "thumbnail_sha256", "display_sha256"):
        fields.append({"name": field, "type": "Edm.String"})
    fields.append({"name": "physical_page", "type": "Edm.Int32", "filterable": True})
    for field in ("thumbnail_bytes", "display_bytes"):
        fields.append({"name": field, "type": "Edm.Int64"})
    fields.append({"name": "text_vector", "type": "Collection(Edm.Single)", "searchable": True,
                   "retrievable": False, "dimensions": 1536, "vectorSearchProfile": "book-visuals-vector"})
    return {"name": name, "fields": fields, "vectorSearch": {
        "algorithms": [{"name": "book-visuals-hnsw", "kind": "hnsw", "hnswParameters": {"metric": "cosine"}}],
        "profiles": [{"name": "book-visuals-vector", "algorithm": "book-visuals-hnsw"}]}}


def accepted_image(path, expected_hash, expected_bytes):
    if type(expected_bytes) is not int or not 0 < expected_bytes <= 8388608 or not pipeline.SHA.fullmatch(expected_hash):
        raise ValueError("Invalid accepted image manifest")
    with Path(path).open("rb") as stream:
        content = stream.read(expected_bytes + 1)
    if len(content) != expected_bytes or hashlib.sha256(content).hexdigest() != expected_hash:
        raise ValueError("Accepted image size/hash mismatch")
    if content[:3] != b"\xff\xd8\xff" or content[-2:] != b"\xff\xd9":
        raise ValueError("Accepted image is not the required JPEG format")
    return content


def package_library(output, decisions_root, requested=None, index_name="pluto-book-supplements-v1"):
    output = private_output(output)
    decisions_root = Path(decisions_root)
    binding = pipeline.read_json(output / "library-binding.json")
    state = pipeline.read_json(output / "state.json")
    if state["binding_sha256"] != pipeline.digest(binding):
        raise ValueError("Library binding differs from its preparation checkpoint")
    books = binding["inventory"]["books"]
    chosen = chosen_books(books, requested)
    schema = search_schema(index_name)
    with library_lock(output):
        releases, records, assets, inputs, seen = {}, [], {}, [], set()
        reviews = {}
        for book in chosen:
            identity = book["book_id"]
            folder = output / "books" / identity
            if state["books"][identity]["status"] != "prepared":
                raise ValueError(f"Book preparation is incomplete: {identity}")
            decisions = pipeline.read_json(decisions_root / f"{identity}.json")
            if decisions.get("prose"):
                raise ValueError("The all-book visual package is images-only; prose decisions must be empty")
            release = pipeline.build_release(folder, decisions)
            if release["release_id"] != state["books"][identity]["release_id"]:
                raise ValueError("Book release differs from its preparation checkpoint")
            expected = binding["profiles"][identity]
            if pipeline.read_json(folder / "binding.json")["profile"] != expected:
                raise ValueError("Prepared book profile differs from the library binding")
            releases[identity] = {"release_id": release["release_id"], "source_sha256": book["source_sha256"],
                                  "records_sha256": release["records_sha256"], "review_sha256": release["review_sha256"],
                                  "record_count": len(release["records"])}
            reviews[identity] = decisions
            for record in release["records"]:
                if record["record_type"] != "visual" or record["id"] in seen:
                    raise ValueError("Non-visual or duplicate record in the library package")
                seen.add(record["id"])
                fields = {field["name"] for field in schema["fields"]} - {"text_vector"}
                records.append({key: value for key, value in record.items() if key in fields})
                inputs.append({"id": record["id"], "text": record["embedding_input"],
                               "sha256": record["embedding_input_sha256"]})
                page = pipeline.read_json(folder / "pages" / f"{record['physical_page']:05}.json")
                visual = next(v for v in page["visuals"] if v["id"] == record["id"])
                for variant in ("thumbnail", "display"):
                    source = folder / "assets" / visual["variants"][variant]["file"]
                    expected_hash, expected_bytes = record[f"{variant}_sha256"], record[f"{variant}_bytes"]
                    accepted_image(source, expected_hash, expected_bytes)
                    name = f"{record['release_id']}/{expected_hash}.jpg"
                    if name not in assets:
                        assets[name] = {"path": name, "sha256": expected_hash, "bytes": expected_bytes,
                                        "source": source}
        records.sort(key=lambda record: record["id"])
        inputs.sort(key=lambda item: item["id"])
        registry = {"schema_version": 1, "books": releases}
        identity = pipeline.digest({"registry": registry, "records": records, "embedding_inputs": inputs, "search_schema": schema})
        staging = output / "packages" / identity
        for asset in assets.values():
            pipeline.write_bytes(staging / "assets" / asset["path"],
                                 accepted_image(asset["source"], asset["sha256"], asset["bytes"]))
        pipeline.write_json(staging / "active-releases.json", registry)
        pipeline.write_json(staging / "search-schema.json", schema)
        pipeline.write_bytes(staging / "search-documents.jsonl", b"".join(pipeline.canonical(record) + b"\n" for record in records))
        pipeline.write_json(staging / "embedding-inputs.json", inputs)
        for identity_key, decisions in reviews.items():
            pipeline.write_json(staging / "reviews" / f"{identity_key}.json", decisions)
        public_assets = [{key: asset[key] for key in ("path", "sha256", "bytes")}
                         for _, asset in sorted(assets.items())]
        pipeline.write_json(staging / "asset-manifest.json", public_assets)
        handoff = {"schema_version": 1, "package_id": identity, "included_books": sorted(releases),
                   "omitted_books": sorted({book["book_id"] for book in books} - set(releases)),
                   "all_supported_books_included": len(releases) == len(books),
                   "visual_records": len(records), "unique_assets": len(assets),
                   "unique_asset_bytes": sum(asset["bytes"] for asset in assets.values()),
                   "embedding_input_utf8_bytes": sum(len(item["text"].encode("utf-8")) for item in inputs),
                   "embedding_tokens": "not_measured", "embedding_model": "text-embedding-3-small",
                   "vector_dimensions": 1536, "search_index": index_name,
                   "cloud_approval": "required", "embeddings": "not_generated",
                   "publication": "not_performed", "multi_book_runtime": "required_before_deployment",
                   "retrieval_evaluation": "required", "deployment_ready": False, "network_requests": 0}
        pipeline.write_json(staging / "deployment-handoff.json", handoff)
        return {**handoff, "package_directory": str(staging)}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["inventory", "prepare", "review", "package"])
    parser.add_argument("--native-root", type=Path)
    parser.add_argument("--sources", type=Path)
    parser.add_argument("--output", type=Path)
    parser.add_argument("--catalogue", type=Path, help="Optional JSON exported from the application catalogue")
    parser.add_argument("--selection", type=Path, help="Optional per-book development/held-out page lists")
    parser.add_argument("--book", action="append", help="Optional supported book ID; repeat for a subset")
    parser.add_argument("--resume", action="store_true")
    parser.add_argument("--keep-going", action="store_true", help="Continue other books after a failure; exit remains nonzero")
    parser.add_argument("--decisions-root", type=Path)
    parser.add_argument("--index-name", default="pluto-book-supplements-v1")
    args = parser.parse_args()
    if args.command in {"inventory", "prepare"} and (not args.native_root or not args.sources):
        parser.error("inventory/prepare require --native-root and --sources")
    if args.command != "inventory" and not args.output:
        parser.error("prepare/review/package require --output")
    if args.command == "package" and not args.decisions_root:
        parser.error("package requires --decisions-root with one reviewed JSON file per selected book")
    try:
        if args.command == "inventory":
            discovered = inventory(args.native_root, args.sources, load_catalogue(args.catalogue))
            result = {"supported_books": len(discovered["books"]),
                      "physical_pages": sum(book["page_count"] for book in discovered["books"]),
                      "books": [{"book_id": book["book_id"], "pages": book["page_count"]} for book in discovered["books"]],
                      "excluded": discovered["excluded"], "network_requests": 0}
        elif args.command == "prepare":
            result = prepare_library(args.native_root, args.sources, args.output, load_catalogue(args.catalogue),
                                     pipeline.read_json(args.selection) if args.selection else None,
                                     args.book, args.resume, args.keep_going)
        elif args.command == "package":
            result = package_library(args.output, args.decisions_root, args.book, args.index_name)
        else:
            output = private_output(args.output)
            binding = pipeline.read_json(output / "library-binding.json")
            with library_lock(output):
                result = {book["book_id"]: prepare_review(output / "books" / book["book_id"])
                          for book in chosen_books(binding["inventory"]["books"], args.book)}
        print(json.dumps(result, ensure_ascii=True))
    except (OSError, ValueError, RuntimeError, KeyError, TypeError, subprocess.TimeoutExpired) as error:
        print(f"{type(error).__name__}: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
