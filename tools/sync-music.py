#!/usr/bin/env python3
"""Regenerate js/music-data.js from MP3 ID3 tags in assets/audio.

Usage (from the redward-online folder):
    py -3 tools/sync-music.py

Each immediate subfolder of assets/audio is treated as one release. MP3s are
sorted by their ID3 track number (TRCK), and titles/album names come from the
ID3 tags (TIT2/TALB). Releases are sorted newest-first by release date:
RELEASE_DATES below pinpoints releases whose ID3 tags only carry a year
(TYER); anything not listed falls back to its ID3 TDRC/TYER year, then to
its album title. Filenames are URL-escaped automatically.
"""

from pathlib import Path
from urllib.parse import quote
import json
import re
import struct

SITE = Path(__file__).resolve().parent.parent
AUDIO_DIR = SITE / "assets" / "audio"
DATA_FILE = SITE / "js" / "music-data.js"

# Newest-first release dates. TYER only stores a year, which cannot order
# releases from the same year, so existing releases use their first public
# upload date. Add entries here (ISO YYYY-MM-DD) when a release needs finer
# ordering than its year tag; otherwise the TDRC/TYER tag is used.
RELEASE_DATES = {
    "the-twelve": "2026-08-30",
    "the-beast-ep": "2026-07-05",
    "dichotomy-ep": "2025-12-27",
    "ricinus-communis-l": "2024-05-17",
    "strength-and-fear": "2024-04-04",
    "ipseity-disturbance": "2023-05-27",
    "cute-and-quirky-beats": "2023-05-14",
}


def synchsafe(value):
    return (value[0] << 21) | (value[1] << 14) | (value[2] << 7) | value[3]


def decode_text(body):
    if not body:
        return ""
    encoding, data = body[0], body[1:]
    try:
        if encoding == 0:
            raw = data.decode("latin-1")
        elif encoding == 1:
            raw = data.decode("utf-16")
        elif encoding == 2:
            raw = data.decode("utf-16-be")
        else:
            raw = data.decode("utf-8")
        return raw.strip("\x00").strip()
    except Exception:
        return ""


def read_tags(path):
    with open(path, "rb") as handle:
        header = handle.read(10)
        if header[:3] != b"ID3":
            return {}
        version = header[3]
        size = synchsafe(header[6:10])
        data = handle.read(size)
    tags = {}
    offset = 0
    while offset + 10 <= len(data):
        frame_id = data[offset : offset + 4]
        if frame_id[0:1] == b"\x00" or not frame_id.strip(b"\x00"):
            break
        frame_size = struct.unpack(">I", data[offset + 4 : offset + 8])[0]
        if version == 4:
            frame_size = synchsafe(data[offset + 4 : offset + 8])
        key = frame_id.decode("latin-1", errors="replace")
        body = data[offset + 10 : offset + 10 + frame_size]
        if key.startswith("T") and key not in tags:
            tags[key] = decode_text(body)
        offset += 10 + frame_size
    return tags


def slugify(value):
    value = value.lower().replace("&", " and ").replace("'", "").replace("\u2019", "")
    value = re.sub(r"[^a-z0-9]+", "-", value).strip("-")
    return value or "release"


def main():
    albums = {}
    album_dates = {}
    artist = ""

    folders = sorted(
        (path for path in AUDIO_DIR.iterdir() if path.is_dir()),
        key=lambda path: path.name.lower(),
    )

    for folder in folders:
        files = sorted(folder.glob("*.mp3"))
        if not files:
            continue
        album_id = slugify(folder.name)
        album_title = None
        tracks = []
        date_tag = ""

        for path in files:
            tags = read_tags(path)
            title = tags.get("TIT2") or path.stem
            album_title = album_title or tags.get("TALB") or folder.name
            artist = artist or tags.get("TPE1") or ""
            date_tag = date_tag or tags.get("TDRC") or tags.get("TYER") or ""
            match = re.match(r"\s*(\d+)", tags.get("TRCK", ""))
            track_no = int(match.group(1)) if match else 999
            tracks.append((track_no, title.lower(), title, path))

        tracks.sort(key=lambda item: (item[0], item[1]))
        album_tracks = []
        for _, _, title, path in tracks:
            relative = path.relative_to(SITE).as_posix()
            encoded = "/".join(quote(part) for part in relative.split("/"))
            album_tracks.append({"title": title, "src": encoded})

        albums[album_id] = {
            "id": album_id,
            "title": album_title,
            "tracks": album_tracks,
        }

        date_match = re.match(r"\s*(\d{4})(?:-(\d{2})-(\d{2}))?", date_tag)
        if date_match and date_match.group(2) and date_match.group(3):
            tag_date = f"{date_match.group(1)}-{date_match.group(2)}-{date_match.group(3)}"
        elif date_match:
            tag_date = date_match.group(1) + "-01-01"
        else:
            tag_date = ""
        album_dates[album_id] = RELEASE_DATES.get(album_id, tag_date)

    ordered_ids = sorted(albums, key=lambda a_id: albums[a_id]["title"].lower())
    ordered_ids.sort(key=lambda a_id: album_dates.get(a_id, ""), reverse=True)

    payload = {
        "artist": artist or "BRAINROT",
        "albums": [albums[album_id] for album_id in ordered_ids],
    }

    output = "// Generated from the MP3 ID3 tags in assets/audio. Keep in sync when adding tracks.\n"
    output += "window.MUSIC_LIBRARY = " + json.dumps(payload, ensure_ascii=False, indent=2) + ";\n"
    DATA_FILE.write_text(output, encoding="utf-8")

    track_count = sum(len(album["tracks"]) for album in payload["albums"])
    print(f"Wrote {DATA_FILE.relative_to(SITE)}: {len(payload['albums'])} releases, {track_count} tracks")


if __name__ == "__main__":
    main()
