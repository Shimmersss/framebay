"""Build the private media index from a local pack. No network access."""
import csv
import hashlib
import json
import sys
from pathlib import Path

def build(root):
    root = root.resolve(strict=True)
    items = []
    seen = set()
    labels = root / "来源与许可/检索词.json"
    tags = json.loads(labels.read_text(encoding="utf-8")) if labels.is_file() else {}
    with (root / "素材清单.csv").open(encoding="utf-8-sig", newline="") as f:
        for row in csv.DictReader(f):
            path = Path(row["相对路径"])
            file = (root / path).resolve(strict=True)
            if path.is_absolute() or not file.is_relative_to(root) or not file.is_file():
                raise ValueError("素材路径越界")
            digest = hashlib.sha256(file.read_bytes()).hexdigest()
            if digest != row["SHA256"]:
                raise ValueError(f"校验不一致 {path}")
            if digest in seen:
                continue
            seen.add(digest)
            items.append(dict(file=str(path), id=digest, group=row["分类"], kind=row["类型"],
                              sub=path.parts[1], name=path.stem, source=row["原始链接"],
                              license=row["许可说明"], size=file.stat().st_size,
                              keywords=tags.get(digest, row.get("关键词", ""))))
    return dict(root=str(root), items=items)

if __name__ == "__main__":
    data = build(Path(sys.argv[1]))
    target = Path(__file__).resolve().parent / "data/library.json"
    target.parent.mkdir(exist_ok=True)
    tmp = target.with_suffix(".json.next")
    tmp.write_text(json.dumps(data, ensure_ascii=False), encoding="utf-8")
    tmp.replace(target)
    print(len(data["items"]), "项已索引")
