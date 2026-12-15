"""Render private, local contact sheets without modifying frozen page records."""

import argparse
from collections import Counter
from pathlib import Path

import pymupdf
from pipeline import digest, read_json, validate, write_json


def contact_sheets(output):
    integrity = validate(output)
    pages = [read_json(path) for path in sorted((output / "pages").glob("*.json"))]
    folder = output / "review"
    folder.mkdir(exist_ok=True)
    candidates = [(page, visual) for page in pages for visual in page["visuals"]]
    template = {
        "release_id": integrity["release_id"],
        "rights": {"all_authenticated": False, "basis": ""},
        "pages": [{"page": p["page"], "preview_sha256": p["preview"]["sha256"],
                   "disposition": "unreviewed"} for p in pages],
        "visuals": [{"id": v["id"], "page": p["page"], "record_sha256": digest(v),
                     "status": "unreviewed", "reason": "", "kind": "", "caption": "",
                     "caption_word_indices": [], "raw_caption_sha256": "", "source_review_note": ""}
                    for p, v in candidates],
        "prose": []
    }
    write_json(folder / "decisions-template.json", template)
    assets = {asset["sha256"]: asset["bytes"] for _, visual in candidates
              for asset in visual["variants"].values()}
    summary = {"release_id": integrity["release_id"], "pages": len(pages), "visuals": len(candidates),
               "ocr_words": sum(len(p["words"]) for p in pages),
               "rejected_region_reasons": dict(Counter(r["reason"] for p in pages for r in p["rejected_regions"])),
               "candidate_variant_bytes": sum(a["bytes"] for _, v in candidates for a in v["variants"].values()),
               "candidate_unique_variant_bytes": sum(assets.values()),
               "approved_records": 0, "source_review": "not_implied", "cloud_approval": "not_requested"}
    write_json(folder / "review-summary.json", summary)
    collections = {
        "pages": [(f"PDF page {p['page']} ({p['split']})", p["preview"]["file"]) for p in pages],
        "visuals": [(f"PDF {p['page']} / {v['id'][:12]}", v["variants"]["display"]["file"])
                    for p in pages for v in p["visuals"]]
    }
    for kind, entries in collections.items():
        columns, rows, width, height = (4, 2, 400, 560) if kind == "pages" else (4, 4, 400, 310)
        for start in range(0, len(entries), columns * rows):
            with pymupdf.open() as document:
                sheet = document.new_page(width=columns * width, height=rows * height)
                for index, (label, filename) in enumerate(entries[start:start + columns * rows]):
                    x, y = index % columns * width, index // columns * height
                    sheet.insert_text((x + 8, y + 15), label, fontsize=11)
                    sheet.insert_image(pymupdf.Rect(x + 8, y + 22, x + width - 8, y + height - 8),
                                       filename=str(output / "assets" / filename), keep_proportion=True)
                sheet.get_pixmap(alpha=False).save(folder / f"{kind}-{start // (columns * rows) + 1:02}.png")
    return summary


if __name__ == "__main__":
    import json
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", required=True, type=Path)
    args = parser.parse_args()
    print(json.dumps(contact_sheets(args.output)))
