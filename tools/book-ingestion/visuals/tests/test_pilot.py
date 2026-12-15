import copy
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import pilot

pipeline = pilot.pipeline


class PilotTests(unittest.TestCase):
    def setUp(self):
        import pymupdf
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.root = Path(self.temporary.name)
        source = self.root / "synthetic.pdf"
        with pymupdf.open() as document:
            for number in (1, 2):
                page = document.new_page(width=400, height=400)
                page.draw_rect(pymupdf.Rect(40, 40, 220, 180), fill=(0.1, 0.3, 0.5))
                page.insert_text((40, 205), f"Fig {number}. Synthetic caption")
            document.save(source)
        profile = pipeline.read_json(Path(pilot.__file__).parent / "khanna-pilot.json")
        profile.update(source_sha256=pipeline.file_hash(source), page_count=2, development_pages=[1], held_out_pages=[2])
        prior = self.root / "prior"
        for number in (1, 2):
            pipeline.write_json(prior / f"{number:05}.json", {
                "page": number, "blocks": [], "image_regions": [[40, 40, 220, 180]],
                "vector_regions": [], "table_regions": []})
        def ocr(language, *arguments):
            if arguments == ("-Capabilities",):
                return json.dumps({"maxImageDimension": 10000})
            image = pymupdf.Pixmap(arguments[1])
            pipeline.write_json(arguments[3], {
                "width": image.width, "height": image.height, "textAngle": None,
                "runtime": {"maxImageDimension": 10000},
                "lines": [{"words": [{"text": text, "rect": [100 + index * 75, 490, 65, 30]}
                                     for index, text in enumerate(("Fig", "1.", "Synthetic", "caption"))]}]})
        self.source = self.root / "pilot"
        with patch.object(pipeline, "ocr_command", side_effect=ocr):
            release = pipeline.prepare(source, prior, profile, self.source)
        page = pipeline.read_json(self.source / "pages" / "00001.json")
        visual = page["visuals"][0]
        self.selection = {
            "release_id": release, "rights": {"all_authenticated": True, "basis": "Synthetic fixture only"},
            "prose": [], "visuals": [{
                "id": visual["id"], "page": 1, "preview_sha256": page["preview"]["sha256"],
                "record_sha256": pipeline.digest(visual), "status": "retrieval-approved",
                "kind": "figure", "caption": "Fig 1. Synthetic caption",
                "caption_word_indices": list(range(len(page["words"]))),
                "raw_caption_sha256": pipeline.digest(" ".join(word["text"] for word in page["words"])),
                "source_review_note": "Checked synthetic source and crop"
            }]
        }
        categories = [("calibration", "positive"), ("calibration", "paraphrase")] + [("calibration", "no-match")] * 2
        categories += [("check", "positive")] * 4 + [("check", "paraphrase")] * 4 + [("check", "no-match")] * 2
        self.questions = {
            "prompts": [{"id": f"prompt-{index}", "split": split, "kind": kind, "question": f"Synthetic question {index}",
                         "expected_id": None if kind == "no-match" else visual["id"]}
                        for index, (split, kind) in enumerate(categories)],
            "app_question": "Show the synthetic figure", "app_expected_id": visual["id"]}
        self.output = self.root / "package"
        self.names = ("pluto-book-supplements-khanna-test-1234abcd", "pluto-book-assets-khanna-test-1234abcd")

    def assemble(self):
        return pilot.assemble(self.source, self.selection, self.questions, self.output, *self.names)

    def test_subset_preserves_source_and_binds_decisions_questions_assets_and_schemas(self):
        before = {str(path.relative_to(self.source)): pipeline.file_hash(path) for path in self.source.rglob("*") if path.is_file()}
        result = self.assemble()
        self.assertEqual(len(result["documents"]), 1)
        self.assertEqual(result["selected_pages"], [1])
        self.assertNotIn("chunk", result["documents"][0])
        self.assertEqual(result["network_requests"], 0)
        self.assertFalse(result["deployment_ready"])
        self.assertEqual(len(result["assets"]), 2)
        for asset in result["assets"]:
            self.assertEqual(pipeline.file_hash(self.output / "assets" / asset["path"]), asset["sha256"])
        decisions = pipeline.read_json(self.output / "source-review.json")
        self.assertEqual([page["disposition"] for page in decisions["pages"]], ["reviewed", "quarantined"])
        self.assertEqual(sum(review["status"] == "retrieval-approved" for review in decisions["visuals"]), 1)
        identity = result.pop("package_id")
        self.assertEqual(pipeline.digest(result), identity)
        self.assertEqual(before, {str(path.relative_to(self.source)): pipeline.file_hash(path) for path in self.source.rglob("*") if path.is_file()})
        with self.assertRaisesRegex(ValueError, "new private output"):
            self.assemble()

    def test_source_mutation_or_incorrect_review_witness_fails_before_output(self):
        self.selection["visuals"][0]["raw_caption_sha256"] = "0" * 64
        with self.assertRaisesRegex(ValueError, "Caption witness"):
            self.assemble()
        self.assertFalse(self.output.exists())
        page_path = self.source / "pages" / "00001.json"
        page = pipeline.read_json(page_path)
        page["visuals"][0]["bbox"][0] += 1
        page_path.write_text(json.dumps(page), encoding="utf-8")
        with self.assertRaises(ValueError):
            self.assemble()
        self.assertFalse(self.output.exists())

    def test_held_out_selection_is_not_admitted(self):
        page = pipeline.read_json(self.source / "pages" / "00002.json")
        self.selection["visuals"][0]["id"] = page["visuals"][0]["id"]
        with self.assertRaisesRegex(ValueError, "Held-out"):
            self.assemble()
        self.assertFalse(self.output.exists())

    def test_empty_oversized_unreviewed_prose_and_rights_fail_closed(self):
        original = copy.deepcopy(self.selection)
        for change in ("empty", "oversized", "unreviewed", "prose", "rights"):
            self.selection = copy.deepcopy(original)
            if change == "empty":
                self.selection["visuals"] = []
            elif change == "oversized":
                self.selection["visuals"] *= 6
            elif change == "unreviewed":
                self.selection["visuals"][0]["status"] = "unreviewed"
            elif change == "prose":
                self.selection["prose"] = [{"status": "evidence-approved"}]
            else:
                self.selection["rights"]["all_authenticated"] = False
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.assemble()
            self.assertFalse(self.output.exists())

    def test_frozen_split_unknown_gold_and_duplicate_questions_are_rejected(self):
        original = copy.deepcopy(self.questions)
        for change in ("split", "gold", "duplicate", "count"):
            self.questions = copy.deepcopy(original)
            if change == "split":
                self.questions["prompts"][0]["split"] = "check"
            elif change == "gold":
                self.questions["prompts"][0]["expected_id"] = "0" * 64
            elif change == "duplicate":
                self.questions["prompts"][1]["id"] = self.questions["prompts"][0]["id"]
            else:
                self.questions["prompts"].pop()
            with self.subTest(change=change), self.assertRaises(ValueError):
                self.assemble()
            self.assertFalse(self.output.exists())

    def test_reused_or_mismatched_names_and_source_output_are_rejected(self):
        for names in (("native-library", self.names[1]), (self.names[0], self.names[1][:-1] + "z")):
            self.names = names
            with self.assertRaises(ValueError):
                self.assemble()
        self.output = self.source / "package"
        with self.assertRaisesRegex(ValueError, "overlap"):
            self.assemble()


if __name__ == "__main__":
    unittest.main()
