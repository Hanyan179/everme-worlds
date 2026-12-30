#!/usr/bin/env python3
"""Local, private source snapshots. This CLI has no site credentials or write path."""

import argparse
import collections
import hashlib
import json
import os
import re
import sys
from datetime import datetime
from pathlib import Path
from urllib.parse import urlsplit

SCHEMA = "everme.sources/1"
KINDS = {"document", "thought", "project", "asset", "track", "playlist", "event", "message", "link"}
STATES = {"candidate", "review", "reference", "matched"}
SECRET = re.compile(
    r"-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:gh[pousr]_|github_pat_|sk-(?:proj-)?|AKIA|ASIA|xox[baprs]-)"
    r"[a-z0-9_-]{14,}|\bBearer\s+\S{12,}|\beyJ[\w-]{10,}\.[\w-]{10,}\.[\w-]+"
    r"""|(?:password|api[_-]?key|client[_-]?secret|access[_-]?token|密码|密钥)\s*['"]?\s*[=:：]\s*\S{4,}"""
    r"|[?&](?:key|token|access_token|password|signature|sign|x-amz-signature)=|://[^/\s]*:[^/\s]+@",
    re.I,
)
BAD_KEY = re.compile(
    r"^(?:authorization|cookie|set-cookie|api_?key|password|private_?key|(?:client_?)?secret|(?:access_?|refresh_?)?token)$",
    re.I,
)


class Invalid(ValueError):
    """A fixed error message that contains no raw input."""


def require(ok, reason):
    if not ok:
        raise Invalid(reason)


def encoded(obj):
    try:
        return json.dumps(
            obj, ensure_ascii=False, sort_keys=True, separators=(",", ":"), allow_nan=False
        ).encode()
    except (UnicodeError, ValueError) as err:
        raise Invalid("invalid characters or non-finite number") from err


def digest(obj):
    return hashlib.sha256(encoded(obj)).hexdigest()


def unique_pairs(pairs):
    values = dict(pairs)
    require(len(values) == len(pairs), "duplicate JSON field")
    return values


def parse(line):
    try:
        return json.loads(line, object_pairs_hook=unique_pairs)
    except (UnicodeError, json.JSONDecodeError, RecursionError) as e:
        raise Invalid("invalid JSON") from e


def safe(obj):
    if isinstance(obj, dict):
        return all(not BAD_KEY.fullmatch(k) and safe(k) and safe(v) for k, v in obj.items())
    if isinstance(obj, list):
        return all(safe(v) for v in obj)
    if isinstance(obj, str):
        return "\0" not in obj and not SECRET.search(obj)
    return True


def text(value, limit):
    return (
        isinstance(value, str) and 0 < len(value) <= limit and value.strip() == value and value.isprintable()
    )


def normalize(row):
    required = {"source", "kind", "title", "state", "data"}
    optional = {"tags", "category", "target", "reason", "relations"}
    require(
        isinstance(row, dict) and required <= row.keys() <= required | optional,
        "unexpected or missing fields",
    )
    source = row["source"]
    identity = {"provider", "scope", "id"}
    require(
        isinstance(source, dict) and identity <= source.keys() <= identity | {"url", "version", "at"},
        "source fields",
    )
    require(all(text(source[k], 512) for k in identity), "source identity")
    require(re.fullmatch("[a-z][a-z0-9_-]{0,63}", source["provider"]), "provider")
    require(re.fullmatch("[a-zA-Z0-9._-]{1,96}", source["scope"]), "use a stable, non-secret scope alias")
    if "url" in source:
        require(text(source["url"], 4096), "source link")
        url = urlsplit(source["url"])
        require(
            url.scheme == "https"
            and url.hostname
            and url.username is None
            and not url.password
            and "\\" not in source["url"]
            and not url.query
            and not url.fragment,
            "use a clean HTTPS permalink",
        )
    if "at" in source:
        require(text(source["at"], 64), "source date")
        value = source["at"]
        date = datetime.fromisoformat(value.replace("Z", "+00:00"))
        require(
            date.tzinfo or re.fullmatch(r"\d{4}-\d{2}-\d{2}", value),
            "date or timestamp with timezone required",
        )
    if "version" in source:
        require(text(source["version"], 256), "source revision")
    require(
        row["kind"] in KINDS and row["state"] in STATES and text(row["title"], 512), "kind, state or title"
    )
    require(isinstance(row["data"], dict) and row["data"], "missing source data")
    tags = row.get("tags", [])
    require(isinstance(tags, list) and len(tags) <= 100 and all(text(t, 200) for t in tags), "invalid tag")
    if "category" in row:
        require(text(row["category"], 200), "single category required")
    if "reason" in row:
        require(text(row["reason"], 512), "invalid note")
    if "relations" in row:
        require(
            isinstance(row["relations"], list) and all(isinstance(v, dict) for v in row["relations"]),
            "relations",
        )
    if "target" in row:
        target = row["target"]
        require(
            isinstance(target, dict)
            and {"kind", "id"} <= target.keys() <= {"kind", "id", "revision"}
            and target["kind"] in {"document", "thought", "product", "image", "resource"}
            and (text(target["id"], 128) or (type(target["id"]) is int and target["id"] > 0)),
            "existing reference",
        )
        if "revision" in target:
            require(type(target["revision"]) is int and target["revision"] >= 0, "existing revision")
    require(("target" in row) == (row["state"] == "matched"), "only matched records have a verified target")
    require(safe(row), "possible credential, omit or redact before preparing")
    content = dict(row, tags=sorted(set(tags)))
    key = digest({k: source[k] for k in identity})
    return dict(content, key=key, fingerprint=digest(content), visibility="private")


def read_rows(path, prepared=False):
    require(path.is_file() and not path.is_symlink(), "expected a regular file")
    with path.open("rb") as fp:
        for i, line in enumerate(fp, 1):
            try:
                require(len(line) <= 2_000_000, "record over 2 MB")
                raw = parse(line)
                require(isinstance(raw, dict), "expected an object")
                value = normalize(
                    {k: v for k, v in raw.items() if k not in {"key", "fingerprint", "visibility"}}
                    if prepared
                    else raw
                )
                require(len(encoded(value)) < 2_000_000, "prepared record over 2 MB")
                if prepared:
                    require(raw == value, "record has changed")
                yield value
            except (ValueError, TypeError, RecursionError, OverflowError) as err:
                # Never echo a rejected value or a private file name.
                msg = str(err) if isinstance(err, Invalid) else ""
                raise Invalid(f"row {i}: {msg or 'invalid field'}") from None


def summarize(rows):
    result = {"schema": SCHEMA, "count": len(rows)}
    for field in ("provider", "kind", "state"):
        result[field] = dict(
            collections.Counter((r["source"] if field == "provider" else r)[field] for r in rows)
        )
    return result


def load(root):
    require(not root.is_symlink(), "snapshot directory is a link")
    manifest = root / "manifest.json"
    require(manifest.is_file() and not manifest.is_symlink(), "missing manifest")
    rows = list(read_rows(root / "records.jsonl", prepared=True))
    require(rows and len({r["key"] for r in rows}) == len(rows), "empty or repeated key")
    require(parse(manifest.read_bytes()) == {**summarize(rows), "sha256": digest(rows)}, "manifest mismatch")
    return rows


def classify(row, previous):
    old = previous.get(row["key"])
    if old:
        return "same" if old["fingerprint"] == row["fingerprint"] else "changed_review"
    return {"matched": "reuse", "reference": "index", "review": "review", "candidate": "prepare"}[
        row["state"]
    ]


def plan(files, out, previous=None):
    items = {}
    duplicates = 0
    for path in files:
        for row in read_rows(path):
            key = row["key"]
            if key in items:
                require(items[key] == row, "same source ID with different content in one batch")
                duplicates += 1
            items[key] = row
    require(items, "empty batch")
    rows = sorted(items.values(), key=lambda r: r["key"])
    old = {r["key"]: r for r in load(previous)} if previous else {}
    counts = collections.Counter(classify(r, old) for r in rows)
    summary = summarize(rows)
    # Missing upstream records are never translated into deletes.
    require(
        not any((d / ".git").exists() for d in (out.resolve(), *out.resolve().parents)),
        "place private data outside Git",
    )
    out.mkdir(mode=0o700, parents=True, exist_ok=False)
    with (out / "records.jsonl").open("xb") as fp:
        for row in rows:
            fp.write(encoded(row) + b"\n")
    with (out / "manifest.json").open("xb") as fp:
        fp.write(encoded({**summary, "sha256": digest(rows)}) + b"\n")
    return {
        **summary,
        "duplicates": duplicates,
        "plan": dict(counts),
        "absent_untouched": len(old.keys() - items.keys()),
    }


def main():
    os.umask(0o077)
    cli = argparse.ArgumentParser(description=__doc__)
    sub = cli.add_subparsers(dest="cmd", required=True)
    prep = sub.add_parser("plan")
    prep.add_argument("files", nargs="+", type=Path)
    prep.add_argument("--out", type=Path, required=True)
    prep.add_argument("--previous", type=Path)
    sub.add_parser("check").add_argument("snapshot", type=Path)
    diff = sub.add_parser("diff")
    diff.add_argument("previous", type=Path)
    diff.add_argument("snapshot", type=Path)
    diff.add_argument(
        "--keys", action="store_true", help="Include changed and new keys; never emit source text"
    )
    args = cli.parse_args()
    if args.cmd == "plan":
        result = plan(args.files, args.out, args.previous)
    else:
        rows = load(args.snapshot)
        result = summarize(rows)
        if args.cmd == "diff":
            old = {r["key"]: r for r in load(args.previous)}
            actions = {r["key"]: classify(r, old) for r in rows}
            result.update(
                plan=dict(collections.Counter(actions.values())),
                absent_untouched=len(old.keys() - actions.keys()),
            )
            if args.keys:
                result["changes"] = {k: a for k, a in actions.items() if a != "same"}
    print(json.dumps(result, ensure_ascii=False, sort_keys=True))


if __name__ == "__main__":
    try:
        main()
    except (TypeError, OSError, ValueError, RecursionError) as error:
        print(
            str(error)
            if isinstance(error, Invalid)
            else "Check the private directory, files and field types.",
            file=sys.stderr,
        )
        sys.exit(1)
