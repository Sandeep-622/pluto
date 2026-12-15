import importlib.util
import json
import os
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

ROOT = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("visual_pipeline", ROOT / "pipeline.py")
pipeline = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pipeline)


class GeometryTests(unittest.TestCase):
    def test_tiling_covers_edges_within_engine_bound(self):
        tiles = pipeline.tiles(5301, 3147, 2600)
        self.assertTrue(all(t[2] - t[0] <= 2600 and t[3] - t[1] <= 2600 for t in tiles))
        self.assertEqual(max(t[2] for t in tiles), 5301)
        self.assertEqual(max(t[3] for t in tiles), 3147)
        for x in range(0, 5301, 17):
            for y in range(0, 3147, 19):
                self.assertTrue(any(t[0] <= x < t[2] and t[1] <= y < t[3] for t in tiles))

    def test_invalid_boxes_and_tile_parameters_fail(self):
        for box in ([0, 0, 0, 2], [-2, 0, 1, 1], [0, 0, float("nan"), 1], [0, 0, 11, 1]):
            with self.assertRaises(ValueError):
                pipeline.checked_box(box, [0, 0, 10, 10])
        with self.assertRaises(ValueError):
            pipeline.tiles(100, 100, 20)

    def test_word_geometry_retains_tile_offset_and_scale(self):
        result = {"width": 100, "height": 100, "textAngle": None,
                  "lines": [{"words": [{"text": "dose", "rect": [10, 20, 30, 10]}]}]}
        words, warning = pipeline.mapped_words(result, [100, 200, 200, 300], 2)
        self.assertIsNone(warning)
        self.assertEqual(words[0]["bbox"], [55, 110, 70, 115])
        result["textAngle"] = 4
        self.assertEqual(pipeline.mapped_words(result, [0, 0, 100, 100], 1),
                         ([], "ocr_rotation_review"))

    def test_tile_overlap_does_not_duplicate_or_collapse_distinct_words(self):
        word = {"text": "no", "bbox": [1, 1, 21, 11]}
        duplicate = {"text": "no", "bbox": [2, 1, 22, 11]}
        distinct = {"text": "no", "bbox": [30, 1, 50, 11]}
        self.assertEqual(pipeline.deduplicate_words([word, duplicate, distinct]), [word, distinct])

    def test_regions_merge_fragments_without_page_background(self):
        prior = {"image_regions": [[20, 20, 50, 50], [48, 20, 80, 50], [0, 0, 200, 200]],
                 "table_regions": [], "vector_regions": [[100, 100, 150, 150]]}
        regions, rejected = pipeline.regions(prior, [0, 0, 200, 200])
        self.assertEqual(len(regions), 2)
        self.assertEqual(regions[0]["bbox"], [20, 20, 80, 50])
        self.assertEqual(rejected[0]["reason"], "page_background_or_composition_review")

    def test_invalid_prior_regions_are_explicitly_quarantined_not_clipped(self):
        prior = {"image_regions": [[-5, 20, 50, 50]], "table_regions": [], "vector_regions": []}
        regions, rejected = pipeline.regions(prior, [0, 0, 200, 200])
        self.assertEqual(regions, [])
        self.assertEqual(rejected[0]["bbox"], prior["image_regions"][0])
        self.assertEqual(rejected[0]["reason"], "invalid_source_rectangle_review")

    def test_actual_pdf_region_rendering_is_bounded_and_immutable(self):
        import pymupdf
        with tempfile.TemporaryDirectory() as folder, pymupdf.open() as document:
            page = document.new_page(width=400, height=600)
            page.insert_text((30, 50), "Synthetic fixture only")
            path = Path(folder) / "crop.jpg"
            asset = pipeline.render_asset(page, [20, 20, 200, 200], path, 144, 200, 100000)
            self.assertLessEqual(asset["width"], 200)
            self.assertGreaterEqual(asset["width"], 198)
            self.assertEqual(asset["sha256"], pipeline.file_hash(path))
            with self.assertRaises(ValueError):
                pipeline.render_asset(page, [20, 20, 210, 210], path, 144, 200, 100000)

    def test_rotated_native_regions_and_text_do_not_double_rotate_tables(self):
        import pymupdf
        for angle in (90, 180, 270):
            with self.subTest(rotation=angle), pymupdf.open() as document:
                page = document.new_page(width=200, height=300)
                for x in (20, 70, 120):
                    page.draw_line((x, 30), (x, 130))
                for y in (30, 80, 130):
                    page.draw_line((20, y), (120, y))
                for x, y, text in ((25, 50, "A"), (75, 50, "B"), (25, 100, "C"), (75, 100, "D")):
                    page.insert_text((x, y), text)
                page.set_rotation(angle)
                box = [20, 30, 120, 130]
                tables = [list(table.bbox) for table in page.find_tables().tables]
                self.assertEqual(len(tables), 1)
                prior = {"blocks": [{"bbox": box, "text": "Fig. 1",
                                    "lines": [{"bbox": box, "direction": [1, 0]}]}],
                         "image_regions": [box], "vector_regions": [box], "table_regions": tables}
                witness = pipeline.canonical(prior)
                mapped = pipeline.displayed_prior(prior, pipeline.page_geometry(page))
                expected = list(pymupdf.Rect(box) * page.rotation_matrix)
                self.assertEqual(mapped["image_regions"], [expected])
                self.assertEqual(mapped["vector_regions"], [expected])
                self.assertEqual(mapped["blocks"][0]["bbox"], expected)
                self.assertEqual(mapped["blocks"][0]["lines"][0]["bbox"], expected)
                self.assertEqual(mapped["table_regions"], tables)
                self.assertEqual(tables, [expected])
                self.assertEqual(pipeline.canonical(prior), witness)

    def test_rotated_crop_with_offset_cropbox_preserves_actual_image_pixels(self):
        import pymupdf
        for angle in (90, 180, 270):
            with self.subTest(rotation=angle), tempfile.TemporaryDirectory() as folder, pymupdf.open() as document:
                page = document.new_page(width=400, height=600)
                page.set_cropbox(pymupdf.Rect(50, 70, 250, 370))
                box = pymupdf.Rect(20, 30, 80, 90)
                page.draw_rect(box, color=None, fill=(1, 0, 0))
                page.set_rotation(angle)
                displayed = box * page.rotation_matrix
                path = Path(folder) / "rotated.jpg"
                pipeline.render_asset(page, list(displayed), path, 72, 2400, 100000)
                pixmap = pymupdf.Pixmap(path)
                samples = pixmap.samples
                red = sum(samples[i] > 200 and samples[i + 1] < 50 and samples[i + 2] < 50
                          for i in range(0, len(samples), pixmap.n))
                self.assertGreater(red / (pixmap.width * pixmap.height), 0.98)
                self.assertEqual(list(displayed * page.derotation_matrix), list(box))


class IntegrityTests(unittest.TestCase):
    def test_rotated_preparation_binds_source_geometry_and_preserves_resume(self):
        import pymupdf
        with tempfile.TemporaryDirectory() as folder:
            folder = Path(folder)
            source = folder / "rotated.pdf"
            box = [30, 40, 180, 180]
            with pymupdf.open() as document:
                for angle in (90, 180, 270):
                    page = document.new_page(width=400, height=600)
                    page.draw_rect(pymupdf.Rect(box), color=None, fill=(1, 0, 0))
                    page.set_rotation(angle)
                document.save(source)
            source_hash = pipeline.file_hash(source)
            profile = pipeline.read_json(ROOT / "khanna-pilot.json")
            profile.update(source_sha256=source_hash, page_count=3,
                           development_pages=[1, 2, 3], held_out_pages=[])
            prior = folder / "prior"
            for number in range(1, 4):
                pipeline.write_json(prior / f"{number:05}.json", {
                    "page": number, "blocks": [], "image_regions": [box],
                    "table_regions": [], "vector_regions": []})
            witnesses = {path.name: pipeline.file_hash(path) for path in prior.glob("*.json")}
            calls = []
            runtime = {"maxImageDimension": 10000}
            def ocr(language, *arguments):
                if arguments == ("-Capabilities",):
                    return json.dumps(runtime)
                calls.append(arguments)
                image = pymupdf.Pixmap(arguments[1])
                pipeline.write_json(arguments[3], {"runtime": runtime, "width": image.width,
                                                   "height": image.height, "textAngle": None, "lines": []})
            output = folder / "private"
            with patch.object(pipeline, "ocr_command", side_effect=ocr):
                release = pipeline.prepare(source, prior, profile, output)
                self.assertEqual(pipeline.validate(output)["release_id"], release)
                pipeline.prepare(source, prior, profile, output, resume=True)
            self.assertEqual(len(calls), 3)
            self.assertEqual(pipeline.file_hash(source), source_hash)
            self.assertEqual({path.name: pipeline.file_hash(path) for path in prior.glob("*.json")}, witnesses)
            binding = pipeline.read_json(output / "binding.json")
            for number, angle in enumerate((90, 180, 270), 1):
                page = pipeline.read_json(output / "pages" / f"{number:05}.json")
                self.assertEqual(page["geometry"]["rotation"], angle)
                self.assertEqual(len(page["visuals"]), 1)
                visual = page["visuals"][0]
                self.assertEqual(visual["source_bbox"], box)
                pixmap = pymupdf.Pixmap(output / "assets" / visual["variants"]["display"]["file"])
                samples = pixmap.samples
                red = sum(samples[i] > 200 and samples[i + 1] < 50 and samples[i + 2] < 50
                          for i in range(0, len(samples), pixmap.n))
                self.assertGreater(red / (pixmap.width * pixmap.height), 0.98)
                page["geometry"]["rotation"] = 0
                with self.assertRaisesRegex(ValueError, "coordinate transform"):
                    pipeline.validate_page(page, output, binding, release)
                page["geometry"]["rotation"] = angle
                visual["source_bbox"] = [0, 0, 1, 1]
                with self.assertRaisesRegex(ValueError, "source rectangle"):
                    pipeline.validate_page(page, output, binding, release)

    def test_partial_local_page_resumes_without_repeating_completed_ocr(self):
        import pymupdf
        with tempfile.TemporaryDirectory() as folder:
            folder = Path(folder)
            source = folder / "synthetic.pdf"
            with pymupdf.open() as document:
                page = document.new_page(width=400, height=600)
                page.insert_text((30, 50), "Synthetic fixture only")
                document.save(source)
            profile = pipeline.read_json(ROOT / "khanna-pilot.json")
            profile.update(source_sha256=pipeline.file_hash(source), page_count=1,
                           development_pages=[1], held_out_pages=[])
            prior = folder / "prior"
            pipeline.write_json(prior / "00001.json",
                                {"page": 1, "blocks": [], "image_regions": [], "table_regions": [], "vector_regions": []})
            runtime = {"maxImageDimension": 1000}
            output = folder / "private"
            calls = []

            def ocr(language, *arguments):
                if arguments == ("-Capabilities",):
                    return json.dumps(runtime)
                calls.append(arguments)
                image = pymupdf.Pixmap(arguments[1])
                pipeline.write_json(arguments[3], {"runtime": runtime, "width": image.width,
                                                   "height": image.height, "textAngle": None, "lines": []})
                if len(calls) == 1:
                    raise RuntimeError("Interrupted after completed local OCR")

            with patch.object(pipeline, "ocr_command", side_effect=ocr):
                with self.assertRaisesRegex(RuntimeError, "Interrupted"):
                    pipeline.prepare(source, prior, profile, output)
                self.assertFalse((output / ".prepare.lock").exists())
                release = pipeline.prepare(source, prior, profile, output, resume=True)
                self.assertEqual(len(calls), 2)
                self.assertEqual(pipeline.validate(output)["release_id"], release)
                pipeline.prepare(source, prior, profile, output, resume=True)
                self.assertEqual(len(calls), 2)
                profile["display_dpi"] = 150
                with self.assertRaises(ValueError):
                    pipeline.prepare(source, prior, profile, output, resume=True)

    @unittest.skipUnless(os.name == "nt", "Windows OCR adapter")
    def test_real_windows_adapter_recognizes_synthetic_text_with_geometry(self):
        import pymupdf
        with tempfile.TemporaryDirectory() as folder, pymupdf.open() as document:
            page = document.new_page(width=600, height=200)
            page.insert_text((30, 80), "Synthetic OCR fixture dose 0.5 mg", fontsize=24)
            image, result_file = Path(folder) / "fixture.png", Path(folder) / "fixture.json"
            page.get_pixmap(matrix=pymupdf.Matrix(2, 2), alpha=False).save(image)
            pipeline.ocr_command("en-GB", "-InputPath", str(image), "-OutputPath", str(result_file))
            result = pipeline.read_json(result_file)
            words, warning = pipeline.mapped_words(result, [0, 0, 1200, 400], 2)
            self.assertIsNone(warning)
            self.assertIn("0.5", [word["text"] for word in words])
            self.assertTrue(all(word["bbox"][2] <= 600 for word in words))

    def test_profile_disallows_split_leaks_and_out_of_source_pages(self):
        profile = pipeline.read_json(ROOT / "khanna-pilot.json")
        self.assertEqual(len(pipeline.validate_profile(profile)), 40)
        profile["held_out_pages"][0] = profile["development_pages"][0]
        with self.assertRaises(ValueError):
            pipeline.validate_profile(profile)
        profile["held_out_pages"][0] = 441
        with self.assertRaises(ValueError):
            pipeline.validate_profile(profile)

    def test_immutable_records_allow_only_identical_resume(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "record.json"
            pipeline.write_json(path, {"a": 1})
            pipeline.write_json(path, {"a": 1})
            with self.assertRaises(ValueError):
                pipeline.write_json(path, {"a": 2})

    def test_review_text_preserves_medical_symbols_but_rejects_damage(self):
        self.assertEqual(pipeline.clean_text("Dose \u2265 0.5 mg; \u03b1 signal"), "Dose \u2265 0.5 mg; \u03b1 signal")
        for text in ("", "word\ue123", "word\ufffd", "word\x00"):
            with self.assertRaises(ValueError):
                pipeline.clean_text(text)

    def test_word_witnesses_are_explicit_and_in_range(self):
        page = {"words": [{"text": "do"}, {"text": "not"}]}
        self.assertEqual(pipeline.witnessed_words(page, [1, 0]), [{"text": "not"}, {"text": "do"}])
        for indices in (None, [], [0, 0], [2], [-1], [True]):
            with self.assertRaises(ValueError):
                pipeline.witnessed_words(page, indices)

    def test_page_rejects_wrong_release_and_changed_assets(self):
        profile = pipeline.read_json(ROOT / "khanna-pilot.json")
        binding = {"profile": profile}
        release = pipeline.digest(binding)
        with tempfile.TemporaryDirectory() as folder:
            output = Path(folder)
            (output / "assets").mkdir()
            path = output / "assets" / "fixture.jpg"
            path.write_bytes(b"synthetic")
            page = {"release_id": release, "page": 25, "preview": {
                "file": path.name, "sha256": pipeline.file_hash(path), "bytes": path.stat().st_size},
                "ocr": [], "visuals": []}
            pipeline.validate_page(page, output, binding, release)
            path.write_bytes(b"tampered!")
            with self.assertRaises(ValueError):
                pipeline.validate_page(page, output, binding, release)
            page["release_id"] = "wrong"
            with self.assertRaises(ValueError):
                pipeline.validate_page(page, output, binding, release)


class ReleaseGateTests(unittest.TestCase):
    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.output = Path(self.temporary.name)
        (self.output / "assets").mkdir()
        profile = pipeline.read_json(ROOT / "khanna-pilot.json")
        profile.update(development_pages=[25], held_out_pages=[])
        binding = {"profile": profile}
        self.release = pipeline.digest(binding)
        pipeline.write_json(self.output / "binding.json", binding)
        asset = self.output / "assets" / "fixture.jpg"
        asset.write_bytes(b"synthetic-image")
        variant = {"file": asset.name, "sha256": pipeline.file_hash(asset), "bytes": asset.stat().st_size}
        identity = {"source": profile["source_sha256"], "page": 25, "bbox": [20.0, 20.0, 80.0, 80.0]}
        self.visual = {"id": pipeline.digest(identity), "bbox": identity["bbox"],
                       "variants": {"thumbnail": variant, "display": variant}, "review_status": "unreviewed"}
        self.page = {"release_id": self.release, "page": 25, "preview": variant,
                     "bounds": [0, 0, 200, 200], "visuals": [self.visual], "ocr": [], "warnings": [],
                     "native_blocks": [{"role": "retained", "text": "Synthetic source-reviewed context"}],
                     "words": [{"text": "Synthetic", "bbox": [20, 90, 60, 100]},
                               {"text": "caption", "bbox": [65, 90, 100, 100]},
                               {"text": "prose", "bbox": [20, 130, 60, 140]},
                               {"text": "label", "bbox": [30, 30, 60, 40]}]}
        pipeline.write_json(self.output / "pages" / "00025.json", self.page)
        self.decisions = {
            "release_id": self.release, "rights": {"all_authenticated": True, "basis": "Synthetic fixture"},
            "pages": [{"page": 25, "preview_sha256": variant["sha256"], "disposition": "reviewed"}],
            "visuals": [{"id": self.visual["id"], "record_sha256": pipeline.digest(self.visual),
                         "status": "retrieval-approved", "kind": "figure", "caption": "Synthetic caption",
                         "source_review_note": "Checked synthetic source", "caption_word_indices": [0, 1],
                         "raw_caption_sha256": pipeline.digest("Synthetic caption")}],
            "prose": [{"status": "evidence-approved", "page": 25, "preview_sha256": variant["sha256"],
                       "word_indices": [2], "raw_text_sha256": pipeline.digest("prose"),
                       "text": "Reviewed synthetic prose", "source_review_note": "Checked synthetic source"}]}

    def test_release_separates_discovery_from_answer_evidence(self):
        result = pipeline.build_release(self.output, self.decisions)
        records = {r["record_type"]: r for r in result["records"]}
        self.assertNotIn("chunk", records["visual"])
        self.assertEqual(records["visual"]["review_status"], "retrieval-approved")
        self.assertEqual(records["ocr_passage"]["review_status"], "evidence-approved")
        self.assertEqual(result["cloud_approval"], "required")

    def test_no_implicit_source_or_rights_approval(self):
        self.decisions["rights"]["all_authenticated"] = False
        with self.assertRaises(ValueError):
            pipeline.build_release(self.output, self.decisions)
        self.decisions["rights"]["all_authenticated"] = True
        self.decisions["visuals"][0]["status"] = "unreviewed"
        with self.assertRaises(ValueError):
            pipeline.build_release(self.output, self.decisions)

    def test_missing_candidate_or_changed_witness_is_rejected(self):
        self.decisions["visuals"][0]["raw_caption_sha256"] = "0" * 64
        with self.assertRaises(ValueError):
            pipeline.build_release(self.output, self.decisions)
        self.decisions["visuals"] = []
        with self.assertRaises(ValueError):
            pipeline.build_release(self.output, self.decisions)

    def test_labels_and_unreviewed_ocr_cannot_be_promoted(self):
        self.decisions["prose"][0].update(word_indices=[3], raw_text_sha256=pipeline.digest("label"))
        with self.assertRaisesRegex(ValueError, "labels/cells"):
            pipeline.build_release(self.output, self.decisions)
        self.decisions["prose"][0]["status"] = "retrieval-approved"
        with self.assertRaises(ValueError):
            pipeline.build_release(self.output, self.decisions)

    def test_labels_and_native_context_require_explicit_source_bound_witnesses(self):
        review = self.decisions["visuals"][0]
        review.update(label_word_indices=[3], raw_labels_sha256=pipeline.digest("label"),
                      label_text="Reviewed label", context_native_block_indices=[0],
                      context_sha256=pipeline.digest(self.page["native_blocks"]),
                      context_review_note="Checked context actually describes this synthetic visual")
        record = next(r for r in pipeline.build_release(self.output, self.decisions)["records"] if r["record_type"] == "visual")
        self.assertIn("Reviewed label", record["retrieval_text"])
        self.assertIn("Synthetic source-reviewed context", record["retrieval_text"])
        self.assertNotIn("chunk", record)
        self.assertEqual(record["embedding_input_sha256"],
                         pipeline.hashlib.sha256(record["embedding_input"].encode("utf-8")).hexdigest())
        review["label_word_indices"] = [2]
        with self.assertRaisesRegex(ValueError, "outside"):
            pipeline.build_release(self.output, self.decisions)


if __name__ == "__main__":
    unittest.main()
