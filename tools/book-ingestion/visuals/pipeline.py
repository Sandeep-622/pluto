"""Local, source-bound OCR/visual preparation. Never connects to Azure."""

import argparse
import copy
import hashlib
import html
import json
import math
import os
from pathlib import Path
import re
import subprocess
import tempfile
import unicodedata


VERSION = "book-supplements-v1"
HERE = Path(__file__).resolve().parent
SHA = re.compile(r"^[0-9a-f]{64}$")
CAPTION = re.compile(r"^\s*(?:fig(?:ure)?\.?\s*\d|table\s*\d|flow\s*chart)", re.I)


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode("utf-8")


def digest(value):
    return hashlib.sha256(canonical(value)).hexdigest()


def file_hash(path):
    with Path(path).open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def read_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8-sig"))


def write_json(path, value):
    write_bytes(path, canonical(value) + b"\n")


def write_bytes(path, content):
    path = Path(path)
    if path.exists():
        if path.read_bytes() != content:
            raise ValueError(f"Refusing to overwrite a different immutable record: {path.name}")
        return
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
        temporary.rename(path)
    finally:
        temporary.unlink(missing_ok=True)


def checked_box(value, bounds):
    if not isinstance(value, list) or len(value) != 4 or any(
        not isinstance(n, (int, float)) or not math.isfinite(n) for n in value
    ):
        raise ValueError("Invalid source rectangle")
    x0, y0, x1, y1 = value
    if x0 < bounds[0] - 0.1 or y0 < bounds[1] - 0.1 or x1 > bounds[2] + 0.1 or y1 > bounds[3] + 0.1 or x1 <= x0 or y1 <= y0:
        raise ValueError("Rectangle is empty or outside its source page")
    return [float(n) for n in value]


def area(box):
    return (box[2] - box[0]) * (box[3] - box[1])


def union(boxes):
    return [min(b[0] for b in boxes), min(b[1] for b in boxes),
            max(b[2] for b in boxes), max(b[3] for b in boxes)]


def intersection(left, right):
    return max(0, min(left[2], right[2]) - max(left[0], right[0])) * max(
        0, min(left[3], right[3]) - max(left[1], right[1]))


def tiles(width, height, maximum, overlap=48):
    if maximum <= overlap or min(width, height) <= 0:
        raise ValueError("Invalid OCR tile dimensions")
    def starts(length):
        if length <= maximum:
            return [0]
        result = list(range(0, length - maximum + 1, maximum - overlap))
        if result[-1] != length - maximum:
            result.append(length - maximum)
        return result
    return [[x, y, min(x + maximum, width), min(y + maximum, height)]
            for y in starts(height) for x in starts(width)]


def mapped_words(result, tile, scale):
    # Windows reports rotated-image coordinates when TextAngle is nonzero.
    # Preserve that raw result, but never invent unrotated source witnesses.
    if result.get("textAngle") is not None and abs(result["textAngle"]) > 0.25:
        return [], "ocr_rotation_review"
    words = []
    for line_index, line in enumerate(result["lines"]):
        for word_index, word in enumerate(line["words"]):
            x, y, width, height = word["rect"]
            box = [x, y, x + width, y + height]
            checked_box(box, [0, 0, result["width"], result["height"]])
            words.append({"text": word["text"], "bbox": [
                (box[0] + tile[0]) / scale, (box[1] + tile[1]) / scale,
                (box[2] + tile[0]) / scale, (box[3] + tile[1]) / scale],
                "line": line_index, "word": word_index})
    return words, None


def deduplicate_words(words):
    result = []
    for word in words:
        if any(other["text"] == word["text"] and
               intersection(other["bbox"], word["bbox"]) / min(area(other["bbox"]), area(word["bbox"])) > 0.65
               for other in result):
            continue
        result.append(word)
    return result


def page_geometry(page):
    return {"frame": "displayed-pdf-page-v1", "rotation": page.rotation,
            "native_to_display": list(page.rotation_matrix),
            "display_to_native": list(page.derotation_matrix),
            "native_bounds": list(page.rect * page.derotation_matrix),
            "display_bounds": list(page.rect),
            "prior_frames": {"blocks": "native", "image_regions": "native",
                             "vector_regions": "native", "table_regions": "display"}}


def displayed_prior(prior, geometry):
    import pymupdf
    result = copy.deepcopy(prior)
    matrix = pymupdf.Matrix(*geometry["native_to_display"])
    def mapped_box(box):
        if not isinstance(box, list) or len(box) != 4 or any(
            not isinstance(n, (int, float)) or not math.isfinite(n) for n in box
        ) or box[2] <= box[0] or box[3] <= box[1]:
            return box
        return list(pymupdf.Rect(box) * matrix)
    for field in ("image_regions", "vector_regions"):
        result[field] = [mapped_box(box) for box in prior[field]]
    # PyMuPDF find_tables returns displayed coordinates; rotating them again is wrong.
    direction_matrix = pymupdf.Matrix(matrix.a, matrix.b, matrix.c, matrix.d, 0, 0)
    for block in result["blocks"]:
        block["bbox"] = mapped_box(block["bbox"])
        for line in block.get("lines", []):
            line["bbox"] = mapped_box(line["bbox"])
            line["direction"] = list(pymupdf.Point(*line["direction"]) * direction_matrix)
    return result


def regions(prior, bounds):
    accepted, rejected = [], []
    for field in ("image_regions", "table_regions", "vector_regions"):
        for index, value in enumerate(prior[field]):
            try:
                box = checked_box(value, bounds)
            except ValueError:
                rejected.append({"field": field, "index": index, "bbox": value,
                                 "reason": "invalid_source_rectangle_review"})
                continue
            source = {"field": field, "index": index, "bbox": box}
            fraction = area(box) / area(bounds)
            if fraction > 0.8:
                rejected.append({**source, "reason": "page_background_or_composition_review"})
            elif area(box) < 400:
                rejected.append({**source, "reason": "small_component_review"})
            else:
                accepted.append({"bbox": box, "components": [source]})
    # Merge overlapping fragments, but never merge a page-wide background.
    changed = True
    while changed:
        changed = False
        for i, left in enumerate(accepted):
            for j in range(i + 1, len(accepted)):
                right = accepted[j]
                a, b = left["bbox"], right["bbox"]
                expanded = [a[0] - 3, a[1] - 3, a[2] + 3, a[3] + 3]
                box = union([a, b])
                if intersection(expanded, b) > 0 and area(box) / area(bounds) <= 0.8:
                    accepted[i] = {"bbox": box, "components": left["components"] + right["components"]}
                    accepted.pop(j)
                    changed = True
                    break
            if changed:
                break
    return sorted(accepted, key=lambda x: (x["bbox"][1], x["bbox"][0])), rejected


def ocr_command(language, *arguments):
    if os.name != "nt":
        raise RuntimeError("The selected OCR adapter requires Windows; no automatic cloud fallback exists")
    exe = Path(os.environ["SystemRoot"]) / "System32" / "WindowsPowerShell" / "v1.0" / "powershell.exe"
    process = subprocess.run([str(exe), "-NoProfile", "-NonInteractive", "-File",
                              str(HERE / "ocr-windows.ps1"), "-Language", language, *arguments],
                             capture_output=True, text=True, encoding="utf-8", timeout=120)
    if process.returncode:
        raise RuntimeError(f"Offline OCR failed with exit {process.returncode}: {process.stderr.strip()[:500]}")
    return process.stdout


def validate_profile(profile):
    development, held_out = profile["development_pages"], profile["held_out_pages"]
    pages = development + held_out
    if not SHA.fullmatch(profile["source_sha256"]) or len(set(pages)) != len(pages):
        raise ValueError("Invalid source hash or duplicate/split-leaking pages")
    if not pages or any(type(n) is not int or n < 1 or n > profile["page_count"] for n in pages):
        raise ValueError("Page outside source")
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]+", profile["book_id"]):
        raise ValueError("Invalid canonical book ID")
    if not 72 <= profile["ocr_dpi"] <= 300 or not 72 <= profile["display_dpi"] <= 300:
        raise ValueError("Unbounded rendering resolution")
    return sorted(pages)


def render_asset(page, box, path, dpi, maximum, max_bytes):
    import pymupdf
    scale = min(dpi / 72, (maximum - 2) / max(box[2] - box[0], box[3] - box[1]))
    pixmap = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), clip=pymupdf.Rect(box), alpha=False)
    content = pixmap.tobytes("jpeg", jpg_quality=90)
    if len(content) > max_bytes:
        raise ValueError("Rendered asset exceeds the frozen byte limit")
    write_bytes(path, content)
    return {"file": path.name, "sha256": hashlib.sha256(content).hexdigest(),
            "bytes": len(content), "width": pixmap.width, "height": pixmap.height}


def prepare(source, prior_pages, profile, output, resume=False):
    import pymupdf
    pages = validate_profile(profile)
    source, prior_pages, output = Path(source), Path(prior_pages), Path(output)
    if any((parent / ".git").exists() for parent in (output.resolve(), *output.resolve().parents)):
        raise ValueError("Private book artifacts must be outside a Git working tree")
    if file_hash(source) != profile["source_sha256"]:
        raise ValueError("Source PDF hash does not match the approved profile")
    runtime = json.loads(ocr_command(profile["ocr_language"], "-Capabilities"))
    prior_hashes = {str(n): file_hash(prior_pages / f"{n:05}.json") for n in pages}
    with pymupdf.open(source) as document:
        if document.page_count != profile["page_count"]:
            raise ValueError("Source page count differs")
        geometries = {str(n): page_geometry(document[n - 1]) for n in pages}
    binding = {"version": VERSION, "profile": profile, "prior_pages": prior_hashes,
               "implementation": file_hash(__file__), "adapter": file_hash(HERE / "ocr-windows.ps1"),
               "pymupdf": pymupdf.VersionBind, "ocr_runtime": runtime, "page_geometry": geometries}
    release = digest(binding)
    if output.exists() and not resume:
        raise ValueError("Output already exists; use --resume with identical inputs")
    output.mkdir(parents=True, exist_ok=True)
    lock = output / ".prepare.lock"
    with lock.open("x", encoding="utf-8") as stream:
        stream.write(str(os.getpid()))
    try:
        write_json(output / "binding.json", binding)
        write_bytes(output / "pipeline-snapshot.py", Path(__file__).read_bytes())
        write_bytes(output / "ocr-windows-snapshot.ps1", (HERE / "ocr-windows.ps1").read_bytes())
        document = pymupdf.open(source)
        try:
            if document.page_count != profile["page_count"]:
                raise ValueError("Source page count differs")
            for number in pages:
                page_file = output / "pages" / f"{number:05}.json"
                if page_file.exists():
                    validate_page(read_json(page_file), output, binding, release)
                    continue
                page = document[number - 1]
                geometry = page_geometry(page)
                if geometry != geometries[str(number)]:
                    raise ValueError("Source page geometry changed during preparation")
                prior = read_json(prior_pages / f"{number:05}.json")
                if prior["page"] != number:
                    raise ValueError("Prior page identity mismatch")
                if page.rotation:
                    prior = displayed_prior(prior, geometry)
                assets = output / "assets"
                assets.mkdir(exist_ok=True)
                bounds = list(page.rect)
                preview = render_asset(page, bounds, assets / f"page-{number:05}.jpg", 90, 1600, profile["max_asset_bytes"])
                scale = profile["ocr_dpi"] / 72
                full = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), alpha=False)
                raw, words, warnings = [], [], []
                raw_folder = output / "ocr"
                raw_folder.mkdir(exist_ok=True)
                for tile_index, tile in enumerate(tiles(full.width, full.height, runtime["maxImageDimension"])):
                    name = f"page-{number:05}-tile-{tile_index:03}"
                    input_file, result_file = raw_folder / f"{name}.png", raw_folder / f"{name}.json"
                    tilemap = pymupdf.Pixmap(full, full.width, full.height, pymupdf.IRect(tile))
                    image_bytes = tilemap.tobytes("png")
                    if input_file.exists() and input_file.read_bytes() != image_bytes:
                        raise ValueError("Cached OCR input differs")
                    write_bytes(input_file, image_bytes)
                    if not result_file.exists():
                        ocr_command(profile["ocr_language"], "-InputPath", str(input_file),
                                    "-OutputPath", str(result_file))
                    result = read_json(result_file)
                    if result["runtime"] != runtime or result["width"] != tile[2] - tile[0] or result["height"] != tile[3] - tile[1]:
                        raise ValueError("OCR runtime or tile geometry differs")
                    mapped, warning = mapped_words(result, tile, scale)
                    words.extend({**word, "tile": tile_index} for word in mapped)
                    if warning:
                        warnings.append(warning)
                    raw.append({"file": result_file.name, "sha256": file_hash(result_file),
                                "input_file": input_file.name, "input_sha256": file_hash(input_file),
                                "tile": tile, "scale": scale})
                words = deduplicate_words(words)
                candidates, rejected = regions(prior, bounds)
                visuals = []
                for region in candidates:
                    box = region["bbox"]
                    identity = {"source": profile["source_sha256"], "page": number, "bbox": box}
                    visual_id = digest(identity)
                    variants = {}
                    for variant, dpi, maximum in (
                        ("display", profile["display_dpi"], profile["max_display_dimension"]),
                        ("thumbnail", 96, profile["thumbnail_width"])
                    ):
                        variants[variant] = render_asset(page, box, assets / f"{visual_id}-{variant}.jpg",
                                                         dpi, maximum, profile["max_asset_bytes"])
                    caption_candidates = [b for b in prior["blocks"] if CAPTION.match(b["text"]) and
                                          b["bbox"][1] >= box[3] - 12 and b["bbox"][1] <= box[3] + 100 and
                                          min(b["bbox"][2], box[2]) > max(b["bbox"][0], box[0])]
                    labels = [word for word in words if intersection(word["bbox"], box) / area(word["bbox"]) > 0.5]
                    visuals.append({"id": visual_id, **region, "variants": variants,
                                    "source_bbox": list(pymupdf.Rect(box) * page.derotation_matrix),
                                    "caption_candidates": caption_candidates, "labels": labels,
                                    "review_status": "unreviewed"})
                record = {"release_id": release, "page": number, "bounds": bounds,
                          "geometry": geometry,
                          "split": "held-out" if number in profile["held_out_pages"] else "development",
                          "preview": preview, "ocr": raw, "words": words, "warnings": sorted(set(warnings)),
                          "visuals": visuals, "rejected_regions": rejected,
                          "native_blocks": prior["blocks"],
                          "review_status": "unreviewed"}
                write_json(page_file, record)
                print(json.dumps({"page": number, "visual_candidates": len(visuals),
                                  "rejected_regions": len(rejected),
                                  "ocr_words": len(words), "warnings": record["warnings"]}), flush=True)
        finally:
            document.close()
        report(output)
    finally:
        lock.unlink()
    return release


def validate_page(page, output, binding, release):
    if page["release_id"] != release or page["page"] not in validate_profile(binding["profile"]):
        raise ValueError("Page belongs to another source/release")
    if "page_geometry" in binding:
        geometry = binding["page_geometry"][str(page["page"])]
        if page.get("geometry") != geometry or page.get("bounds") != geometry["display_bounds"]:
            raise ValueError("Page coordinate transform differs from its source binding")
    for item in [page["preview"], *(v for visual in page["visuals"] for v in visual["variants"].values())]:
        path = output / "assets" / item["file"]
        if path.name != item["file"] or file_hash(path) != item["sha256"] or path.stat().st_size != item["bytes"]:
            raise ValueError("Asset integrity mismatch")
    for item in page["ocr"]:
        for name, key in (("file", "sha256"), ("input_file", "input_sha256")):
            path = output / "ocr" / item[name]
            if path.name != item[name] or file_hash(path) != item[key]:
                raise ValueError("OCR witness integrity mismatch")
    for visual in page["visuals"]:
        checked_box(visual["bbox"], page["bounds"])
        if "page_geometry" in binding:
            import pymupdf
            source_box = list(pymupdf.Rect(visual["bbox"]) * pymupdf.Matrix(*geometry["display_to_native"]))
            if visual.get("source_bbox") != source_box:
                raise ValueError("Visual source rectangle differs from its coordinate transform")
        if visual["id"] != digest({"source": binding["profile"]["source_sha256"],
                                  "page": page["page"], "bbox": visual["bbox"]}):
            raise ValueError("Visual source identity mismatch")


def validate(output):
    output = Path(output)
    binding = read_json(output / "binding.json")
    release = digest(binding)
    expected = validate_profile(binding["profile"])
    actual = sorted(int(p.stem) for p in (output / "pages").glob("*.json"))
    if actual != expected:
        raise ValueError("Missing or unexpected page records")
    for number in expected:
        validate_page(read_json(output / "pages" / f"{number:05}.json"), output, binding, release)
    return {"release_id": release, "pages": len(actual), "integrity": "verified",
            "source_review": "not_implied", "network_requests": 0}


def clean_text(text, maximum=4000):
    if not isinstance(text, str) or not text.strip() or len(text) > maximum or any(
        unicodedata.category(c) in ("Co", "Cs") or c == "\ufffd" or
        (unicodedata.category(c) == "Cc" and c not in "\n\t\r") for c in text
    ):
        raise ValueError("Text is empty, oversized or contains unresolved glyph/control damage")
    return text.strip()


def witnessed_words(page, indices):
    if not isinstance(indices, list) or not indices or len(set(indices)) != len(indices) or any(
        type(i) is not int or i < 0 or i >= len(page["words"]) for i in indices
    ):
        raise ValueError("Missing or invalid OCR word witnesses")
    return [page["words"][i] for i in indices]


def build_release(output, decisions):
    """Validate explicit source-review decisions; never auto-promote OCR."""
    output = Path(output)
    integrity = validate(output)
    release = integrity["release_id"]
    binding = read_json(output / "binding.json")
    profile = binding["profile"]
    if decisions.get("release_id") != release:
        raise ValueError("Review belongs to another release")
    rights = decisions.get("rights", {})
    if rights.get("all_authenticated") is not True:
        raise ValueError("Publication rights for the selected audience have not been confirmed")
    clean_text(rights.get("basis"), 1000)
    pages = {n: read_json(output / "pages" / f"{n:05}.json") for n in validate_profile(profile)}
    reviews = decisions.get("pages", [])
    if len(reviews) != len(pages) or {r["page"] for r in reviews} != set(pages):
        raise ValueError("Every pilot page needs an explicit source-review disposition")
    for review in reviews:
        page = pages[review["page"]]
        if review.get("preview_sha256") != page["preview"]["sha256"] or review.get("disposition") not in ("reviewed", "quarantined"):
            raise ValueError("Page review is missing or bound to another rendering")
    allowed_pages = {r["page"] for r in reviews if r["disposition"] == "reviewed"}
    candidates = {v["id"]: (page, v) for page in pages.values() for v in page["visuals"]}
    visual_reviews = decisions.get("visuals", [])
    if len(visual_reviews) != len(candidates) or {v["id"] for v in visual_reviews} != set(candidates):
        raise ValueError("Every visual candidate needs an explicit review disposition")
    records = []
    visual_boxes = {number: [v["bbox"] for v in page["visuals"]] for number, page in pages.items()}
    common = {"release_id": release, "source_sha256": profile["source_sha256"],
              "book_id": profile["book_id"], "title": profile["title"], "edition": profile["edition"],
              **profile["metadata"], "allowed_audience": "all_authenticated"}
    for review in visual_reviews:
        page, visual = candidates[review["id"]]
        if review.get("record_sha256") != digest(visual):
            raise ValueError("Visual review is not bound to the exact candidate")
        if review.get("status") == "quarantined":
            clean_text(review.get("reason"), 1000)
            continue
        if review.get("status") != "retrieval-approved" or page["page"] not in allowed_pages:
            raise ValueError("An unreviewed visual cannot be published")
        if review.get("kind") not in ("figure", "table", "flowchart", "diagram", "clinical-photo"):
            raise ValueError("Unreviewed visual kind")
        caption = clean_text(review.get("caption"), 1000)
        clean_text(review.get("source_review_note"), 1000)
        words = witnessed_words(page, review.get("caption_word_indices"))
        raw_caption = " ".join(w["text"] for w in words)
        if review.get("raw_caption_sha256") != digest(raw_caption):
            raise ValueError("Caption witness differs")
        discovery = [caption]
        if "label_word_indices" in review:
            labels = witnessed_words(page, review["label_word_indices"])
            if any(intersection(w["bbox"], visual["bbox"]) / area(w["bbox"]) < 0.5 for w in labels):
                raise ValueError("Label witness is outside its visual")
            if review.get("raw_labels_sha256") != digest(" ".join(w["text"] for w in labels)):
                raise ValueError("Label witness differs")
            discovery.append("Source-reviewed labels (discovery only): " + clean_text(review.get("label_text"), 2000))
        if "context_native_block_indices" in review:
            indices = review["context_native_block_indices"]
            if not isinstance(indices, list) or not indices or len(set(indices)) != len(indices) or any(
                type(i) is not int or i < 0 or i >= len(page["native_blocks"]) for i in indices
            ):
                raise ValueError("Missing or invalid native context witnesses")
            blocks = [page["native_blocks"][i] for i in indices]
            if any(b["role"] != "retained" for b in blocks) or review.get("context_sha256") != digest(blocks):
                raise ValueError("Native context is unapproved or differs")
            clean_text(review.get("context_review_note"), 1000)
            discovery.append("Source-reviewed nearby context (discovery only): " + clean_text(
                "\n".join(b["text"] for b in blocks), 3000))
        variants = visual["variants"]
        records.append({**common, "id": visual["id"], "record_type": "visual",
                        "physical_page": page["page"], "kind": review["kind"], "caption": caption,
                        "retrieval_text": "\n".join(discovery), "review_status": "retrieval-approved",
                        "bbox": visual["bbox"], "thumbnail_sha256": variants["thumbnail"]["sha256"],
                        "display_sha256": variants["display"]["sha256"],
                        "thumbnail_bytes": variants["thumbnail"]["bytes"],
                        "display_bytes": variants["display"]["bytes"]})
    for review in decisions.get("prose", []):
        if review.get("status") != "evidence-approved" or review.get("page") not in allowed_pages:
            raise ValueError("Only individually evidence-approved prose may be published")
        page = pages[review["page"]]
        if page["warnings"] or review.get("preview_sha256") != page["preview"]["sha256"]:
            raise ValueError("OCR geometry needs review or rendering witness differs")
        words = witnessed_words(page, review.get("word_indices"))
        raw_text = " ".join(w["text"] for w in words)
        if review.get("raw_text_sha256") != digest(raw_text):
            raise ValueError("Prose OCR witness differs")
        if any(intersection(w["bbox"], box) / area(w["bbox"]) > 0.1
               for w in words for box in visual_boxes[page["page"]]):
            raise ValueError("Visual labels/cells cannot be promoted as prose")
        clean_text(review.get("source_review_note"), 1000)
        text = clean_text(review.get("text"))
        identity = {"release": release, "page": page["page"], "word_indices": review["word_indices"],
                    "text_sha256": digest(text)}
        records.append({**common, "id": digest(identity), "record_type": "ocr_passage",
                        "physical_page": page["page"], "retrieval_text": text, "chunk": text,
                        "review_status": "evidence-approved", "bbox": union([w["bbox"] for w in words])})
    if not records or len({r["id"] for r in records}) != len(records):
        raise ValueError("Empty release or duplicate records")
    for record in records:
        record["embedding_input"] = f"{record['title']}\nPhysical PDF page {record['physical_page']}\n{record['retrieval_text']}"
        record["embedding_input_sha256"] = hashlib.sha256(record["embedding_input"].encode("utf-8")).hexdigest()
    records.sort(key=lambda r: r["id"])
    return {"schema_version": 1, "release_id": release, "records": records,
            "review_sha256": digest(decisions), "records_sha256": digest(records),
            "cloud_approval": "required", "network_requests": 0}


def report(output):
    output = Path(output)
    binding = read_json(output / "binding.json")
    cards, candidates, words, complete = [], 0, 0, []
    for path in sorted((output / "pages").glob("*.json")):
        page = read_json(path)
        complete.append(page["page"])
        candidates += len(page["visuals"])
        words += len(page["words"])
        visuals = "".join(
            '<figure><img loading="lazy" src="assets/' + html.escape(v["variants"]["thumbnail"]["file"], quote=True)
            + '"><figcaption>' + html.escape(v["id"]) + '<br>Unreviewed region '
            + html.escape(str(v["bbox"])) + '</figcaption></figure>' for v in page["visuals"])
        ocr = " ".join(w["text"] for w in page["words"])
        cards.append(f'<section><h2>Physical PDF page {page["page"]} ({html.escape(page["split"])})</h2>'
                     f'<a href="assets/{page["preview"]["file"]}">Full local page preview</a>'
                     f'<div class="visuals">{visuals}</div><details><summary>Unreviewed OCR</summary>'
                     f'<p>{html.escape(ocr)}</p></details></section>')
    template = ('<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" '
                'content="default-src \'none\'; img-src \'self\' data:; style-src \'unsafe-inline\'">'
                '<title>Private book supplement review</title><style>body{font:16px system-ui;max-width:1200px;'
                'margin:auto;padding:20px}.visuals{display:flex;flex-wrap:wrap}figure{width:260px;'
                'overflow-wrap:anywhere}img{max-width:100%}section{border-bottom:1px solid;padding:20px 0}</style>'
                '<h1>Private, unreviewed book supplement candidates</h1>'
                '<p>This catalogue is not publication approval or clinical validation. No remote assets.</p>')
    (output / "review.html").write_text(template + "".join(cards), encoding="utf-8")
    summary = {"release_id": digest(binding), "book_id": binding["profile"]["book_id"],
               "expected_pages": validate_profile(binding["profile"]), "completed_pages": complete,
               "visual_candidates": candidates, "ocr_words": words, "approved_records": 0,
               "status": "needs_source_review", "network_requests": 0}
    (output / "summary.json").write_bytes(canonical(summary) + b"\n")
    return summary


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("command", choices=["prepare", "validate", "report", "package"])
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--source", type=Path)
    parser.add_argument("--prior-pages", type=Path)
    parser.add_argument("--profile", type=Path, default=HERE / "khanna-pilot.json")
    parser.add_argument("--resume", action="store_true")
    parser.add_argument("--decisions", type=Path)
    args = parser.parse_args()
    if args.command == "prepare":
        if not args.source or not args.prior_pages:
            parser.error("prepare requires --source and --prior-pages")
        result = {"release_id": prepare(args.source, args.prior_pages, read_json(args.profile), args.output, args.resume)}
    elif args.command == "package":
        if not args.decisions:
            parser.error("package requires --decisions")
        result = build_release(args.output, read_json(args.decisions))
        write_json(args.output / "approved-review.json", read_json(args.decisions))
        write_json(args.output / "approved-release.json", result)
        result = {k: v for k, v in result.items() if k != "records"}
    else:
        result = validate(args.output) if args.command == "validate" else report(args.output)
    print(json.dumps(result, ensure_ascii=True))


if __name__ == "__main__":
    main()
