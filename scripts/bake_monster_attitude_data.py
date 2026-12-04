from __future__ import annotations

import json
import re
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
CONTENT_DIR = ROOT / "S3_content"
SOURCE = CONTENT_DIR / "data" / "monster-names-alphabetical.txt"


def normalize_name(value: str) -> str:
    text = re.sub(r"[^a-z0-9 ]", " ", value.lower())
    text = re.sub(r"\bthe\b", " ", text)
    return " ".join(part for part in text.split() if part)


def candidate_keys(name: str) -> set[str]:
    # Full names only. A shared suffix such as "Giant" is not an identity.
    return {" ".join(sorted(normalize_name(name).split()))}


def parse_source() -> dict[str, dict[str, object]]:
    records = {}
    current_name = None
    current = None
    def store():
        if current_name:
            for key in candidate_keys(current_name):
                records[key] = dict(current)
    for raw in SOURCE.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line:
            continue
        if line.lower().startswith("tags:"):
            if current is not None:
                current["tags"] = [tag.strip() for tag in line.split(":", 1)[1].split(",") if tag.strip()]
        elif line.lower().startswith("diplomacy:"):
            if current is not None:
                current["diplomacy"] = "Y" if line.split(":", 1)[1].strip().lower().startswith("y") else "N"
        else:
            store()
            current_name = line
            current = {"tags": [], "diplomacy": "N"}
    store()
    return records


def main() -> None:
    records = parse_source()
    updated = 0
    matched = 0
    for path in sorted(CONTENT_DIR.glob("monsters-*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        if not isinstance(data, list):
            continue
        changed = False
        for monster in data:
            if not isinstance(monster, dict):
                continue
            name = str(monster.get("Monster Name") or monster.get("name") or "").strip()
            record = next((records[key] for key in candidate_keys(name) if key in records), None)
            if record:
                matched += 1
                if record["tags"]:
                    monster["tags"] = record["tags"]
                monster["diplomacy"] = record["diplomacy"]
                changed = True
            elif "diplomacy" not in monster:
                monster["diplomacy"] = "N"
                changed = True
        if changed:
            path.write_text(json.dumps(data, indent=4, ensure_ascii=True), encoding="utf-8")
            updated += 1
    print(f"Updated {updated} monster tables; matched {matched} monster records.")


if __name__ == "__main__":
    main()
