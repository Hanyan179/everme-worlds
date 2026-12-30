#!/usr/bin/env python3
"""Offline behavior checks. No user data, live accounts or site access."""

import json
import os
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import connect
import intake
import portrait as person


class IntakeTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.root = Path(temp.name)
        self.row = {
            "source": {"provider": "example", "scope": "owner", "id": "doc:21"},
            "kind": "document",
            "title": "Sketch",
            "state": "candidate",
            "tags": ["photo", "game", "photo"],
            "data": {"body": "v1"},
        }

    def prepare(self, rows, name, prev=None):
        file = self.root / (name + ".jsonl")
        file.write_text("".join(json.dumps(r) + "\n" for r in rows))
        return intake.plan([file], self.root / name, prev)

    def test_private_replay_and_changes(self):
        other = dict(self.row, source={**self.row["source"], "scope": "another"})
        stats = self.prepare([other, self.row, dict(self.row, tags=["game", "photo"])], "a")
        self.assertEqual((stats["duplicates"], stats["count"]), (1, 2))
        a = self.root / "a"
        rows = intake.load(a)
        self.assertTrue(all(r["visibility"] == "private" for r in rows))
        self.assertEqual(self.prepare([self.row], "b", a)["plan"], {"same": 1})
        delta = self.prepare([dict(self.row, data={"body": "v2"})], "c", a)
        self.assertEqual(delta["plan"], {"changed_review": 1})
        self.assertEqual(delta["absent_untouched"], 1)
        with self.assertRaises(FileExistsError):
            self.prepare([self.row], "a")
        with self.assertRaises(intake.Invalid):
            self.prepare([self.row, dict(self.row, title="diff")], "d")

    def test_invalid_secret_and_tamper(self):
        for row in [
            dict(self.row, visibility="public"),
            dict(self.row, state="matched"),
            dict(self.row, data={"nested": [{"authorization": "no"}]}),
            dict(self.row, data={"body": "password=" + "example123"}),
            dict(self.row, source={**self.row["source"], "url": "https://example.org/a?auth=1"}),
        ]:
            with self.assertRaises(ValueError):
                intake.normalize(row)
        self.prepare([self.row], "a")
        path = self.root / "a/records.jsonl"
        path.write_text(path.read_text().replace("v1", "v2"))
        with self.assertRaises(ValueError):
            intake.load(path.parent)
        with self.assertRaises(ValueError):
            intake.parse('{"a":1,"a":2}')

    def test_refuse_repository_output(self):
        (self.root / ".git").mkdir()
        with self.assertRaises(intake.Invalid):
            self.prepare([self.row], "inside")

    def test_music_order_without_fabricated_history(self):
        track = {"rank": 1, "title": "Day", "artist": "Artist", "album": "Light", "duration_ms": 40000}
        liked = {"id": "liked", "type": "favorites", "name": "Likes", "total": 1, "items": [track]}
        recent = {
            "id": "recent",
            "type": "recent",
            "name": "Recent",
            "total": 3000,
            "items": [track, dict(track, rank=2, album="Night")],
        }
        songs = list(connect.music([liked, recent], "owner"))
        self.assertEqual(len(songs), 2)
        self.assertEqual(songs[0]["state"], "review")
        self.assertEqual([r["type"] for r in songs[0]["relations"]], ["favorites", "recent"])
        self.assertIsNone(songs[0]["relations"][1]["played_at"])
        self.assertEqual(songs[0]["relations"][1]["observed_count"], 2)
        with self.assertRaises(ValueError):
            list(connect.music([dict(recent, items=[dict(track, rank=3)])], "owner"))

    def test_author_and_material_boundaries(self):
        msg = {
            "thread_id": "a",
            "message_id": "1",
            "title": "Talk",
            "text": "quoted",
            "role": "user",
            "provider": "chatgpt",
            "origin": "user",
            "time": "2026-01-01",
        }
        self.assertEqual(intake.normalize(connect.message(msg, "owner"))["state"], "reference")
        for change in [{"role": "assistant"}, {"origin": "automation"}, {"truncated": True}]:
            with self.assertRaises(ValueError):
                connect.message(dict(msg, **change), "owner")
        path = self.root / "example.jpg"
        path.write_bytes(b"synthetic fixture")
        row = connect.asset(path, "home", "sample")
        self.assertNotIn(str(self.root), str(row))
        self.assertEqual(row["state"], "reference")
        self.assertEqual(row["data"]["bytes"], path.stat().st_size)

    def test_source_identity(self):
        repo = {"id": 1, "full_name": "owner/project", "updated_at": "2026-01-01T00:00:00Z"}

        def key(row):
            return intake.normalize(row)["key"]

        self.assertEqual(
            key(connect.github(repo, "me")), key(connect.github(dict(repo, full_name="owner/new"), "me"))
        )
        result = {
            "ok": True,
            "identity": "user",
            "data": {"document": {"document_id": "source1", "revision_id": 2, "content": "# Title\nText"}},
        }
        with patch.object(connect, "cli_json", return_value=result):
            a = connect.feishu("https://sample.feishu.cn/wiki/wiki1", "team")
            b = connect.feishu("https://sample.feishu.cn/docx/source1", "team")
            self.assertEqual(key(a), key(b))
            self.assertEqual(a["source"]["version"], "2")
            with self.assertRaises(ValueError):
                connect.feishu("https://example.org/docx/source1", "team")

    def test_projection_is_not_a_copy(self):
        source = intake.normalize(self.row)
        fact = {
            "id": "trip",
            "dimensions": ["travel", "life"],
            "title": "Private place",
            "type": "trip",
            "status": "self_report",
            "visibility": "private",
            "fields": {"public": "Island", "owner": "private companion"},
            "preview": {"friends": {"title": "Weekend", "fields": ["public"]}},
            "evidence": [source["key"]],
        }
        model = {
            "schema": "everme.person/1",
            "visibility": "private",
            "as_of": "2026-01-01",
            "dimensions": [{"id": "travel", "label": "Places"}, {"id": "life", "label": "Life"}],
            "facts": [fact],
        }
        stats = person.build(model, {source["key"]: source}, self.root / "profile")
        self.assertEqual((stats["visitor"], stats["friends"], stats["unclassified"]), (0, 1, 0))
        projected = json.loads((self.root / "profile/friends.json").read_text())
        self.assertEqual(projected["facts"][0]["dimensions"], ["travel"])
        self.assertNotIn("life", str(projected))
        self.assertEqual(projected["facts"][0]["fields"], {"public": "Island"})
        self.assertNotIn("Private place", str(projected))
        self.assertNotIn(source["key"], str(projected))
        self.assertNotIn("companion", str(projected))
        previous = json.loads((self.root / "profile/person.json").read_text())
        changed = intake.normalize(dict(self.row, data={"body": "corrected"}))
        self.assertEqual(source["key"], changed["key"])
        with self.assertRaisesRegex(intake.Invalid, "source changed"):
            person.validate(previous, {changed["key"]: changed})
        with self.assertRaises(ValueError):
            person.validate(model, {})
        fact["status"] = "uncertain"
        with self.assertRaises(ValueError):
            person.validate(model, {source["key"]: source})


if __name__ == "__main__":
    os.umask(0o077)
    unittest.main()
