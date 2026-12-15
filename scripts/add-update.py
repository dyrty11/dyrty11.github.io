#!/usr/bin/env python3
"""Добавляет запись в updates.json: бот пришлёт её владельцу и подписчикам.

python3 scripts/add-update.py "Проект" "Что изменилось" [--version 1.2] [--url страница.html]
"""
import argparse
import json
import pathlib

path = pathlib.Path(__file__).resolve().parent.parent / "updates.json"
parser = argparse.ArgumentParser()
parser.add_argument("project")
parser.add_argument("text")
parser.add_argument("--version", default="")
parser.add_argument("--url", default="")
args = parser.parse_args()

items = json.loads(path.read_text(encoding="utf-8")) if path.exists() else []
entry = {"id": max([u["id"] for u in items], default=0) + 1, "project": args.project, "text": args.text}
if args.version:
    entry["version"] = args.version
if args.url:
    entry["url"] = args.url
items.append(entry)
path.write_text(json.dumps(items[-50:], ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print("добавлено", entry["id"])
