#!/usr/bin/env python3
"""Build a local profile from evidence-backed facts. Does not publish or call a site."""

import argparse
import collections
import os
import re
import sys
from datetime import date
from pathlib import Path

from intake import Invalid, digest, encoded, load, parse, require, safe, text

# IDs are stable. Labels, descriptions, grouping and order can differ per installation.
AUDIENCES = ("visitor", "friends")
FACT_STATES = {"verified", "self_report", "historical", "plan", "interpretation", "uncertain"}
IDENTIFIER = re.compile(r"[a-z][a-z0-9_-]{0,90}")


def unique_index(rows):
    result = {}
    for row in rows:
        key = row["id"]
        require(IDENTIFIER.fullmatch(key) and key not in result, "invalid or duplicate ID")
        result[key] = row
    require(result, "empty list")
    return result


def memberships(value, dimensions):
    require(
        isinstance(value, list)
        and value
        and set(value) <= dimensions.keys()
        and len(set(value)) == len(value),
        "unknown or duplicate dimension",
    )


def preview_text(value):
    return not re.search(r"(?i)(?:https?://|file://|/(?:Users|home)/|@|[a-f0-9-]{28,})", str(value))


def validate(model, sources):
    require(
        model["schema"] == "everme.person/1" and model["visibility"] == "private", "private profile required"
    )
    date.fromisoformat(model["as_of"])
    require(safe(model), "remove credentials before indexing")
    dims = unique_index(model["dimensions"])
    facts = unique_index(model["facts"])
    for d in dims.values():
        require(text(d["label"], 80) and preview_text(d["label"]), "invalid dimension")
    edges = collections.defaultdict(set)
    for fact in facts.values():
        require(fact.get("visibility") == "private", "profile facts must remain private")
        require(text(fact["title"], 180) and fact["status"] in FACT_STATES, "missing title or status")
        require(
            text(fact["type"], 80) and isinstance(fact["fields"], dict) and fact["fields"], "empty fields"
        )
        memberships(fact["dimensions"], dims)
        require(
            isinstance(fact["evidence"], list)
            and fact["evidence"]
            and set(fact["evidence"]) <= sources.keys(),
            "missing source evidence",
        )
        for key in fact["evidence"]:
            edges[key].add(fact["id"])
        require(set(fact.get("related", [])) <= facts.keys(), "unknown related fact")
        require(fact["id"] not in fact.get("related", []), "self reference")
        require(set(fact.get("preview", {})) <= set(AUDIENCES), "unknown preview")
        # No automatic propagation from a project, date or tag to its attachments.
        for spec in fact.get("preview", {}).values():
            require(
                fact["status"] not in ("uncertain", "interpretation"),
                "unverified inference must stay private",
            )
            require(
                {"title", "fields"} <= spec.keys() <= {"title", "fields", "dimensions"}
                and text(spec["title"], 180)
                and preview_text(spec["title"]),
                "explicit preview title required",
            )
            if "dimensions" in spec:
                memberships(spec["dimensions"], dims)
                require(set(spec["dimensions"]) <= set(fact["dimensions"]), "unrelated preview dimension")
            chosen = spec["fields"]
            require(
                chosen and isinstance(chosen, list) and set(chosen) <= fact["fields"].keys(),
                "select fields explicitly",
            )
            for field in chosen:
                value = fact["fields"][field]
                require(
                    text(field, 80)
                    and preview_text(field)
                    and isinstance(value, (str, int, float, bool))
                    and preview_text(value),
                    "preview must use simple values without internal locators",
                )
    for year, entries in model.get("year_index", {}).items():
        require(re.fullmatch(r"[0-9]{4}", year) and isinstance(entries, list), "invalid timeline year")
        ids = [entry["id"] for entry in entries]
        require(
            len(set(ids)) == len(ids) and set(ids) <= facts.keys(), "unknown or repeated timeline reference"
        )
    for key, fingerprint in model.get("evidence_fingerprints", {}).items():
        if key in edges:
            require(sources[key]["fingerprint"] == fingerprint, "source changed; review linked facts")
    for key, selected in model.get("assignments", {}).items():
        require(key in sources, "unknown source assignment")
        memberships(selected, dims)
    return dims, facts, edges


def project(model, audience):
    # Construct from an allowlist. No source text, links, file paths, private IDs or nested objects.
    require(audience in AUDIENCES, "unknown preview")
    rows = []
    for fact in model["facts"]:
        spec = fact.get("preview", {}).get(audience)
        if spec:
            rows.append(
                {
                    "title": spec["title"],
                    "fields": {k: fact["fields"][k] for k in spec["fields"]},
                    "dimensions": spec.get("dimensions", fact["dimensions"][:1]),
                    "status": fact["status"],
                }
            )
    used = {key for row in rows for key in row["dimensions"]}
    labels = [{"id": d["id"], "label": d["label"]} for d in model["dimensions"] if d["id"] in used]
    return {
        "schema": "everme.person.preview/1",
        "audience": audience,
        "as_of": model["as_of"],
        "visibility": "private",
        "dimensions": labels,
        "facts": rows,
    }


def build(model, sources, dest):
    dims, facts, edges = validate(model, sources)
    counts = collections.Counter()
    assignments = []
    for k in sorted(sources):
        linked = sorted(edges.get(k, []))
        attributed = {d for f in linked for d in facts[f]["dimensions"]}
        suggested = set(model.get("assignments", {}).get(k, []))
        assigned = sorted(attributed | suggested)
        counts.update(assigned)
        assignments.append(
            {
                "key": k,
                "fingerprint": sources[k]["fingerprint"],
                "fact_ids": linked,
                "dimensions": assigned,
                "suggested_only": sorted(suggested - attributed),
            }
        )
    views = {a: project(model, a) for a in AUDIENCES}
    person = {k: v for k, v in model.items() if k != "assignments"}
    # A change to the evidence must not silently reinterpret an existing profile or share candidate.
    person["evidence_fingerprints"] = {k: sources[k]["fingerprint"] for k in edges}
    person["dimension_counts"] = {
        d: {"facts": sum(d in f["dimensions"] for f in facts.values()), "materials": counts[d]} for d in dims
    }
    person["source_index"] = {
        "count": len(sources),
        "sha256": digest(assignments),
        "unclassified": sum(not a["dimensions"] for a in assignments),
    }
    require(
        not any((d / ".git").exists() for d in (dest.resolve(), *dest.resolve().parents)),
        "keep profile outside Git",
    )
    dest.mkdir(mode=0o700, parents=True, exist_ok=False)
    for name, doc in [("person", person), *views.items()]:
        (dest / (name + ".json")).write_bytes(encoded(doc) + b"\n")
    with (dest / "materials.jsonl").open("xb") as fp:
        for row in assignments:
            fp.write(encoded(row) + b"\n")
    return {
        "dimensions": len(dims),
        "facts": len(facts),
        "sources": len(sources),
        "unclassified": person["source_index"]["unclassified"],
        **{a: len(obj["facts"]) for a, obj in views.items()},
    }


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("model", type=Path)
    parser.add_argument("--snapshot", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    require(args.model.is_file() and not args.model.is_symlink(), "expected a regular profile file")
    model = parse(args.model.read_bytes())
    sources = {x["key"]: x for x in load(args.snapshot)}
    print(encoded(build(model, sources, args.out)).decode())


if __name__ == "__main__":
    try:
        main()
    except (ValueError, TypeError, KeyError, AttributeError, OSError, RecursionError) as e:
        print(
            str(e) if isinstance(e, Invalid) else "Check fields, sources and the private output path.",
            file=sys.stderr,
        )
        sys.exit(1)
