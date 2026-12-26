#!/usr/bin/env python3
"""Create and query compact, local Wiktionary indexes from Kaikki data."""
import argparse
import fcntl
import gzip
import json
import os
from pathlib import Path
import sqlite3
import tempfile
import unicodedata
from urllib.request import Request, urlopen


EDITIONS = {code: code for code in (
    "cs", "de", "el", "es", "fr", "id", "it", "ja", "ko", "ms", "nl", "pl", "pt", "ru", "th", "tr", "vi", "zh"
)}
# The compact Simple English edition keeps the first local English index small.
EDITIONS["en"] = "simple"
AGENT = "Lingva-Translate/0.3 (https://github.com/Thana-Teros/lingva-translate)"


def key(word):
    return unicodedata.normalize("NFC", word).casefold()


def strings(values, limit=12):
    return [value[:1000] for value in values if isinstance(value, str) and value.strip()][:limit]


def words(values, limit=20):
    return strings([item.get("word") for item in values if isinstance(item, dict)], limit)


def trim_entry(entry):
    senses = []
    for sense in (entry.get("senses") or [])[:15]:
        if not isinstance(sense, dict):
            continue
        glosses = strings(sense.get("glosses") or [], 5)
        if not glosses:
            continue
        senses.append({
            "glosses": glosses,
            "examples": strings([example.get("text") for example in (sense.get("examples") or []) if isinstance(example, dict)], 3),
            "synonyms": words(sense.get("synonyms") or []),
        })
    if not senses:
        return None
    return {
        "pos": entry.get("pos", "word"),
        "senses": senses,
        "synonyms": words(entry.get("synonyms") or []),
        "ipa": strings([sound.get("ipa") for sound in (entry.get("sounds") or []) if isinstance(sound, dict)], 2),
        "translations": [
            {"code": item.get("code"), "word": item.get("word")[:150], "sense": str(item.get("sense", ""))[:400]}
            for item in (entry.get("translations") or [])
            if isinstance(item, dict) and isinstance(item.get("word"), str) and isinstance(item.get("code"), str)
        ][:300],
    }


def install(directory, language):
    if language not in EDITIONS:
        print(f"No local dictionary edition for {language}", flush=True)
        return
    edition = EDITIONS[language]
    directory.mkdir(parents=True, exist_ok=True)
    destination = directory / f"{language}.sqlite3"
    with (directory / f"{language}.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if destination.is_file():
            return
        filename = None
        try:
            with tempfile.NamedTemporaryFile(prefix=f"{language}-", suffix=".sqlite3.tmp", dir=directory, delete=False) as temporary:
                filename = temporary.name
            url = f"https://kaikki.org/dictionary/downloads/{edition}/{edition}-extract.jsonl.gz"
            print(f"Installing local dictionary {language} ({url})", flush=True)
            with sqlite3.connect(filename) as db, urlopen(Request(url, headers={"User-Agent": AGENT}), timeout=90) as response, gzip.GzipFile(fileobj=response) as data:
                db.execute("PRAGMA journal_mode=OFF")
                db.execute("PRAGMA synchronous=OFF")
                db.execute("CREATE TABLE entries (word TEXT NOT NULL, payload TEXT NOT NULL)")
                batch = []
                count = 0
                for line in data:
                    entry = json.loads(line)
                    if entry.get("lang_code") != language or not isinstance(entry.get("word"), str):
                        continue
                    item = trim_entry(entry)
                    if item is None:
                        continue
                    batch.append((key(entry["word"]), json.dumps(item, ensure_ascii=False, separators=(",", ":"))))
                    if len(batch) >= 5000:
                        db.executemany("INSERT INTO entries VALUES (?, ?)", batch)
                        count += len(batch)
                        batch.clear()
                db.executemany("INSERT INTO entries VALUES (?, ?)", batch)
                count += len(batch)
                if not count:
                    raise ValueError("No dictionary entries were downloaded")
                db.execute("CREATE INDEX entry_word ON entries(word)")
                db.commit()
            os.replace(filename, destination)
            print(f"Local dictionary {language} ready ({count} entries)", flush=True)
        finally:
            if filename and os.path.exists(filename):
                os.unlink(filename)


def lookup(directory, language, word):
    if language not in EDITIONS:
        return None
    destination = directory / f"{language}.sqlite3"
    if not destination.is_file():
        return None
    with sqlite3.connect(destination.resolve().as_uri() + "?mode=ro", uri=True) as db:
        rows = db.execute("SELECT payload FROM entries WHERE word=? LIMIT 20", (key(word),))
        return {"edition": EDITIONS[language], "entries": [json.loads(row[0]) for row in rows]}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("operation", choices=["install", "lookup"])
    parser.add_argument("directory", type=Path)
    parser.add_argument("language")
    parser.add_argument("word", nargs="?")
    args = parser.parse_args()
    if args.operation == "install":
        for language in dict.fromkeys(args.language.split(",")):
            try:
                install(args.directory, language.strip())
            except Exception as error:
                print(f"Local dictionary {language} installation failed: {error}", flush=True)
    else:
        print(json.dumps(lookup(args.directory, args.language, args.word or ""), ensure_ascii=False))


if __name__ == "__main__":
    main()
