#!/usr/bin/env python3
"""Read selected, user-authorized sources. Write private staging JSONL, never a site."""

import argparse
import hashlib
import json
import mimetypes
import os
import re
import subprocess
import sys
import unicodedata
from pathlib import Path
from urllib.parse import urlsplit

from intake import Invalid, digest, encoded, normalize, parse, require, text


def cli_json(argv):
    run = subprocess.run(argv, capture_output=True, timeout=90, check=False)
    require(run.returncode == 0, "source unavailable; check the local CLI and account")
    return parse(run.stdout)


def github(repo, scope):
    name = repo["full_name"]
    require(re.fullmatch(r"[\w.-]+/[\w.-]+", name) and type(repo["id"]) is int, "invalid repository")
    return {
        "source": {
            "provider": "github",
            "id": f"repo:{repo['id']}",
            "scope": scope,
            "url": "https://github.com/" + name,
            "at": repo["updated_at"],
        },
        "kind": "project",
        "state": "review",
        "title": name.split("/")[-1],
        "tags": [repo["language"]] if repo.get("language") else [],
        "data": {
            k: repo.get(k)
            for k in (
                "full_name",
                "description",
                "visibility",
                "fork",
                "archived",
                "language",
                "topics",
                "default_branch",
                "created_at",
                "pushed_at",
            )
        },
    }


def own_repos(scope):
    # No local git remote or project path goes to the provider.
    rows = cli_json(
        [
            "gh",
            "api",
            "--hostname",
            "github.com",
            "--paginate",
            "--slurp",
            "/user/repos?affiliation=owner&per_page=100",
        ]
    )
    owners = set()
    for page in rows:
        for repo in page:
            owners.add(repo["owner"]["id"])
            require(len(owners) == 1, "unexpected account change")
            yield github(repo, scope)


def feishu(url, scope):
    u = urlsplit(url)
    require(
        u.scheme == "https"
        and (u.hostname or "").endswith((".feishu.cn", ".larksuite.com"))
        and not u.username
        and not u.password
        and not u.query
        and not u.fragment
        and not u.port
        and re.fullmatch(r"/(?:docx|wiki)/[A-Za-z0-9]+", u.path),
        "use the original document permalink",
    )
    result = cli_json(
        [
            "lark-cli",
            "docs",
            "+fetch",
            "--doc",
            url,
            "--as",
            "user",
            "--doc-format",
            "markdown",
            "--format",
            "json",
        ]
    )
    require(result.get("ok") and result.get("identity") == "user", "cannot verify Feishu user access")
    d = result["data"]["document"]
    require(
        d.get("document_id") and d.get("revision_id") is not None and d["content"].strip(),
        "incomplete document",
    )
    return {
        "source": {
            "provider": "feishu",
            "scope": scope,
            "id": "docx:" + d["document_id"],
            "url": url,
            "version": str(d["revision_id"]),
        },
        "title": d["content"].strip().splitlines()[0].lstrip("# ").strip()[:180] or "文档",
        "kind": "document",
        "state": "review",
        "data": {"format": "markdown", "body": d["content"]},
    }


def asset(path, scope, asset_id):
    require(
        path.is_file() and not path.is_symlink() and not path.name.startswith("."),
        "select a regular media file",
    )
    mime = mimetypes.guess_type(path.name)[0] or ""
    require(mime.startswith(("image/", "video/", "audio/")) and mime != "image/svg+xml", "unsupported asset")
    before = path.stat()
    with path.open("rb") as fp:
        content_hash = hashlib.file_digest(fp, "sha256").hexdigest()
    after = path.stat()
    require(
        before.st_size
        and (before.st_size, before.st_mtime_ns, before.st_ino)
        == (after.st_size, after.st_mtime_ns, after.st_ino),
        "file changed while hashing",
    )
    return {
        "source": {"provider": "local", "scope": scope, "id": "asset:" + asset_id, "version": content_hash},
        "kind": "asset",
        "state": "reference",
        "title": path.name,
        "data": {"sha256": content_hash, "bytes": before.st_size, "mime": mime},
    }


def message(m, scope):
    require(m["provider"] in ("chatgpt", "codex") and m["role"] == "user", "expected a user message")
    require(m.get("origin") == "user" and not m.get("truncated"), "unverified message origin or excerpt")
    require(all(text(m[k], 192) and ":" not in m[k] for k in ("thread_id", "message_id")), "message identity")
    require(isinstance(m["text"], str) and m["text"].strip(), "empty message")
    return {
        "source": {
            "provider": m["provider"],
            "scope": scope,
            "id": f"message:{m['thread_id']}:{m['message_id']}",
            "at": m["time"],
        },
        "kind": "message",
        "title": m["title"],
        "state": "reference",
        "data": {
            "body": m["text"],
            "role": "user",
            "thread_id": m["thread_id"],
            "message_id": m["message_id"],
        },
    }


def music(lists, scope):
    """Preserve positions without inferring plays, timestamps, ownership or removals."""
    tracks = {}
    seen = set()
    for group in lists:
        group_id = group["id"]
        group_type = group["type"]
        require(
            group_type in ("favorites", "recent", "playlist")
            and text(group_id, 180)
            and group_id not in seen
            and text(group["name"], 180),
            "invalid or repeated list",
        )
        seen.add(group_id)
        total = group["total"]
        require(type(total) is int and total >= len(group["items"]) and group["items"], "invalid list size")
        for rank, it in enumerate(group["items"], 1):
            require(type(it["rank"]) is int and it["rank"] == rank, "missing or duplicate position")
            require(
                text(it["title"], 512)
                and all(it.get(k) is None or text(it[k], 512) for k in ("artist", "album")),
                "invalid music fields",
            )
            ms = it.get("duration_ms")
            require(ms is None or (type(ms) is int and ms >= 0), "invalid duration")
            values = [it.get(k) for k in ("title", "artist", "album", "duration_ms")]
            stable = it.get("external_id")
            require(stable is None or text(stable, 190), "invalid track ID")
            # Only align exact display metadata. Missing identity remains explicitly provisional.
            norm = [unicodedata.normalize("NFC", s) if isinstance(s, str) else s for s in values]
            if not stable and (not it.get("artist") or ms is None):
                norm += [group_id, rank]
            sid = "track:" + stable if stable else "candidate:" + digest(norm)
            data = {k: it.get(k) for k in ("external_id", "artist", "album", "duration_ms")}
            data["identity_confidence"] = "stable" if stable else "provisional"
            data["title"] = it["title"]
            row = tracks.setdefault(
                sid,
                {
                    "source": {"provider": "qqmusic", "scope": scope, "id": sid},
                    "kind": "track",
                    "title": it["title"],
                    "tags": ["音乐"],
                    "state": "candidate" if stable else "review",
                    "data": data,
                    "relations": [],
                },
            )
            require(row["data"] == data, "track metadata conflict")
            rel = {
                "type": group_type,
                "list_id": group_id,
                "name": group["name"],
                "rank": rank,
                "observed_count": len(group["items"]),
                "reported_total": total,
            }
            if group_type == "recent":
                rel["played_at"] = None
            if "like_indicator" in it:
                require(it["like_indicator"] in ("liked", "not_liked", "unknown"), "invalid like indicator")
                rel["like_indicator"] = it["like_indicator"]
            row["relations"].append(rel)
    for row in tracks.values():
        row["relations"].sort(key=lambda r: (r["list_id"], r["rank"]))
        yield row


def collect(args):
    if args.provider == "github":
        yield from own_repos(args.scope)
    elif args.provider == "feishu":
        for url in args.doc:
            yield feishu(url, args.scope)
    elif args.provider == "asset":
        yield asset(args.file, args.scope, args.asset_id)
    else:
        require(args.file.is_file() and not args.file.is_symlink(), "expected a regular JSON file")
        batch = parse(args.file.read_bytes())
        if args.provider == "messages":
            for item in batch:
                yield message(item, args.scope)
        else:
            yield from music(batch, args.scope)


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="provider", required=True)
    for name in ("github", "feishu", "messages", "qqmusic", "asset"):
        cmd = sub.add_parser(name)
        cmd.add_argument("--scope", required=True)
        cmd.add_argument("--out", required=True, type=Path)
        if name == "feishu":
            cmd.add_argument("--doc", action="append", required=True)
        if name in ("messages", "qqmusic", "asset"):
            cmd.add_argument("--file", type=Path, required=True)
        if name == "asset":
            cmd.add_argument("--asset-id", required=True)
    args = parser.parse_args()
    path = args.out
    require(
        not path.exists()
        and not path.is_symlink()
        and not any((p / ".git").exists() for p in path.resolve().parents),
        "choose a new private file outside Git",
    )
    rows = list(collect(args))
    require(rows, "no rows received")
    for row in rows:
        normalize(row)
    path.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with path.open("xb") as fp:
        for row in rows:
            fp.write(encoded(row) + b"\n")
    print(json.dumps({"records": len(rows)}))


if __name__ == "__main__":
    try:
        main()
    except (
        ValueError,
        TypeError,
        KeyError,
        AttributeError,
        OSError,
        RecursionError,
        subprocess.SubprocessError,
    ) as e:
        print(
            str(e) if isinstance(e, Invalid) else "Source read failed; check selection and authorization.",
            file=sys.stderr,
        )
        sys.exit(1)
