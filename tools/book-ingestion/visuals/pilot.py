"""Assemble a tiny reviewed image-only pilot without modifying its source release."""

import argparse
import copy
import json
from pathlib import Path
import re
import subprocess
import sys

import all_books
import pipeline


def validate_questions(questions, records):
    if set(questions) != {"prompts", "app_question", "app_expected_id"}:
        raise ValueError("Unexpected question-set fields")
    prompts = questions["prompts"]
    if not isinstance(prompts, list) or len(prompts) != 14:
        raise ValueError("Exactly 14 frozen retrieval prompts are required")
    identities = {record["id"] for record in records}
    seen = set()
    counts = {}
    covered = set()
    for prompt in prompts:
        if set(prompt) != {"id", "split", "kind", "question", "expected_id"}:
            raise ValueError("Unexpected retrieval prompt fields")
        identity = prompt["id"]
        if not isinstance(identity, str) or not all_books.BOOK_ID.fullmatch(identity) or identity in seen:
            raise ValueError("Invalid or duplicate prompt ID")
        seen.add(identity)
        pipeline.clean_text(prompt["question"], 1000)
        if prompt["split"] not in {"calibration", "check"} or prompt["kind"] not in {"positive", "paraphrase", "no-match"}:
            raise ValueError("Invalid prompt category")
        expected = prompt["expected_id"]
        if (prompt["kind"] == "no-match" and expected is not None) or (
            prompt["kind"] != "no-match" and expected not in identities
        ):
            raise ValueError("Prompt gold ID is absent or invalid")
        if expected:
            covered.add(expected)
        key = (prompt["split"], prompt["kind"])
        counts[key] = counts.get(key, 0) + 1
    expected_counts = {
        ("calibration", "positive"): 1, ("calibration", "paraphrase"): 1,
        ("calibration", "no-match"): 2, ("check", "positive"): 4,
        ("check", "paraphrase"): 4, ("check", "no-match"): 2,
    }
    if counts != expected_counts or covered != identities:
        raise ValueError("Calibration/check split or source coverage differs")
    pipeline.clean_text(questions["app_question"], 1000)
    if questions["app_expected_id"] not in identities:
        raise ValueError("App question gold ID is absent")


def assemble(pilot, selection, questions, output, index_name, container):
    pilot = Path(pilot).resolve()
    output = all_books.private_output(output, pilot)
    if output.exists():
        raise ValueError("A new private output directory is required")
    if not re.fullmatch(r"pluto-book-supplements-khanna-test-[a-z0-9]{8}", index_name):
        raise ValueError("A unique Khanna test index name is required")
    if not re.fullmatch(r"pluto-book-assets-khanna-test-[a-z0-9]{8}", container):
        raise ValueError("A unique private Khanna test container name is required")
    if index_name.rsplit("-", 1)[1] != container.rsplit("-", 1)[1]:
        raise ValueError("Test resource names must share their run identity")
    integrity = pipeline.validate(pilot)
    binding = pipeline.read_json(pilot / "binding.json")
    profile = binding["profile"]
    if profile["book_id"] != "khanna-dermatology-std" or selection["release_id"] != integrity["release_id"]:
        raise ValueError("The selection is not bound to this Khanna release")
    chosen = selection["visuals"]
    if selection.get("prose") or not isinstance(chosen, list) or not 1 <= len(chosen) <= 5:
        raise ValueError("Only one to five reviewed visuals and no prose are permitted")
    chosen_by_id = {review["id"]: review for review in chosen}
    if len(chosen_by_id) != len(chosen):
        raise ValueError("Duplicate selected visual")
    decisions = {"release_id": integrity["release_id"], "rights": selection["rights"],
                 "pages": [], "visuals": [], "prose": []}
    selected_pages = set()
    variants = {}
    for path in sorted((pilot / "pages").glob("*.json")):
        page = pipeline.read_json(path)
        selected_on_page = [visual for visual in page["visuals"] if visual["id"] in chosen_by_id]
        if selected_on_page:
            if page["split"] != "development" or page["warnings"]:
                raise ValueError("Held-out or geometry-warning pages cannot enter this pilot")
            selected_pages.add(page["page"])
        decisions["pages"].append({
            "page": page["page"], "preview_sha256": page["preview"]["sha256"],
            "disposition": "reviewed" if selected_on_page else "quarantined",
        })
        for visual in page["visuals"]:
            review = chosen_by_id.get(visual["id"])
            if review:
                if review["page"] != page["page"] or review["preview_sha256"] != page["preview"]["sha256"]:
                    raise ValueError("Selected source page witness differs")
                if review.get("status") != "retrieval-approved":
                    raise ValueError("Explicit source review is required")
                decisions["visuals"].append(copy.deepcopy(review))
                for variant in visual["variants"].values():
                    variants[variant["sha256"]] = variant
            else:
                decisions["visuals"].append({
                    "id": visual["id"], "record_sha256": pipeline.digest(visual),
                    "status": "quarantined",
                    "reason": "Not selected for this small test; no source approval or held-out inspection is implied.",
                })
    if {review["id"] for review in decisions["visuals"] if review["status"] == "retrieval-approved"} != set(chosen_by_id):
        raise ValueError("A selected visual is absent from the source release")
    release = pipeline.build_release(pilot, decisions)
    if any(record["record_type"] != "visual" for record in release["records"]):
        raise ValueError("Image-only admission failed")
    validate_questions(questions, release["records"])
    schema = all_books.search_schema(index_name)
    provisioning = copy.deepcopy(schema)
    next(field for field in provisioning["fields"] if field["name"] == "text_vector")["retrievable"] = True
    fields = {field["name"] for field in schema["fields"]} - {"text_vector"}
    documents = [{key: value for key, value in record.items() if key in fields} for record in release["records"]]
    inputs = [{"id": record["id"], "text": record["embedding_input"], "sha256": record["embedding_input_sha256"]}
              for record in release["records"]]
    assets = []
    for record in release["records"]:
        for name in ("thumbnail", "display"):
            identity = record[f"{name}_sha256"]
            path = f"{release['release_id']}/{identity}.jpg"
            if any(asset["path"] == path for asset in assets):
                continue
            source = variants[identity]
            content = all_books.accepted_image(pilot / "assets" / source["file"], identity, source["bytes"])
            assets.append({"path": path, "sha256": identity, "bytes": len(content)})
    assets.sort(key=lambda asset: asset["path"])
    manifest = {
        "schema_version": 1, "book_id": profile["book_id"], "release_id": release["release_id"],
        "source_sha256": profile["source_sha256"], "review_sha256": pipeline.digest(decisions),
        "selected_pages": sorted(selected_pages), "index_name": index_name, "container": container,
        "embedding_model": "text-embedding-3-small", "dimensions": 1536,
        "documents": documents, "embedding_inputs": inputs, "assets": assets,
        "questions": questions, "schema": schema, "provisioning_schema": provisioning,
        "network_requests": 0, "deployment_ready": False,
    }
    manifest["package_id"] = pipeline.digest(manifest)
    output.mkdir(parents=True, exist_ok=False)
    for asset in assets:
        source = variants[asset["sha256"]]
        pipeline.write_bytes(output / "assets" / asset["path"], all_books.accepted_image(
            pilot / "assets" / source["file"], asset["sha256"], asset["bytes"]))
    pipeline.write_json(output / "source-review.json", decisions)
    pipeline.write_json(output / "manifest.json", manifest)
    return manifest


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("pilot", "selection", "questions", "output"):
        parser.add_argument(f"--{name}", type=Path, required=True)
    parser.add_argument("--index-name", required=True)
    parser.add_argument("--container", required=True)
    parser.add_argument("--tokenizer-root", type=Path, required=True)
    args = parser.parse_args()
    try:
        manifest = assemble(args.pilot, pipeline.read_json(args.selection), pipeline.read_json(args.questions),
                            args.output, args.index_name, args.container)
        script = Path(__file__).resolve().parents[3] / "apps" / "api" / "scripts" / "book-visual-pilot.mjs"
        result = subprocess.run(["node", str(script), "dry-run", "--package", str(args.output),
                                 "--tokenizer-root", str(args.tokenizer_root)],
                                capture_output=True, text=True, encoding="utf-8", timeout=60)
        if result.returncode:
            raise RuntimeError(f"Package measurement failed: {result.stderr.strip()[:500]}")
        measurements = json.loads(result.stdout)
        pipeline.write_json(args.output / "measurements.json", measurements)
        print(json.dumps({"package_id": manifest["package_id"], **measurements}))
    except (OSError, ValueError, RuntimeError, KeyError, TypeError, subprocess.TimeoutExpired) as error:
        print(f"{type(error).__name__}: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
