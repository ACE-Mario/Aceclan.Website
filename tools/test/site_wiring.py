"""aceclan.lol's own wiring checks: the places a page or download is listed by hand all agree.

    python -I tools/test/site_wiring.py        (exit 1 if anything is out of step)

  - games.json: every game's "path" and every "pages" path is a folder with an index.html, and ids are unique.
  - Every page (a folder with an index.html, except the redirect-only ones) has the shared header
    (<header id="ace-nav"> + /nav.js) and an og:image link preview (OVERVIEW.md "New page").
  - 404.html knows every page, so a hand-typed /Valorant or /valorant/dan still lands on it.
  - OVERVIEW.md mentions every page folder (its "Keep it current" rule).
  - download/overlay.json matches ACE-Overlay.exe (size + sha256): the overlay's update check downloads the exe and
    compares them, so a mismatch means nobody can update. Also remote-app.json points at a file that's there.
"""
import hashlib
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
# Pages that only send you elsewhere, or that are deliberately standalone (unlisted downloads, keep noindex).
REDIRECT_ONLY = {"downloads", "clashroyale"}
# garfield = the hidden comic gallery: link only, no links in or out, so no shared header and no og: preview.
# admin = the host's own page: unlisted, no public header.
NO_HEADER = {"download", "garfield", "admin"}


def read(rel):
    with open(os.path.join(ROOT, rel), encoding="utf-8") as f:
        return f.read()


def main():
    problems = []
    pages = sorted(d for d in os.listdir(ROOT)
                   if os.path.isfile(os.path.join(ROOT, d, "index.html")) and not d.startswith("."))

    # games.json
    games = json.loads(read("games.json"))["games"]
    ids = [g["id"] for g in games]
    for dup in {i for i in ids if ids.count(i) > 1}:
        problems.append(f"games.json: id {dup!r} is used twice")
    for g in games:
        if not isinstance(g.get("on"), bool):
            problems.append(f"games.json: {g['id']} needs \"on\": true or false (Jerry's Site pages tab edits that key)")
        for p in [g.get("path")] + [x.get("path") for x in g.get("pages", [])]:
            if p and not os.path.isfile(os.path.join(ROOT, p, "index.html")):
                problems.append(f"games.json: {g['id']} links {p}, which has no index.html")
    # Jerry's Site pages tab edits one game per line, so each game object must stay on its own line(s) with "on".
    for line in read("games.json").splitlines():
        if line.count('"id"') > 1:
            problems.append("games.json: two games on one line (Jerry's Site pages tab edits one game per line)")

    # shared header + link preview on every page
    for d in ["."] + pages:
        if d in REDIRECT_ONLY or d in NO_HEADER:
            continue
        rel = "index.html" if d == "." else f"{d}/index.html"
        html = read(rel)
        if 'id="ace-nav"' not in html or 'src="/nav.js' not in html:
            problems.append(f"{rel}: missing the shared header (<header id=\"ace-nav\"> and <script src=\"/nav.js\">)")
        if 'property="og:image"' not in html:
            problems.append(f"{rel}: no og:image link preview (copy the og: block from a sibling page)")

    # 404.html knows every page
    nf = read("404.html")
    m = re.search(r"var PAGES = \[(.*?)\];", nf)
    known = set(re.findall(r'"([^"]+)"', m.group(1))) if m else set()
    aliases = set(re.findall(r'(\w+): "', nf[nf.find("var ALIAS"):nf.find("};", nf.find("var ALIAS"))]))
    for d in pages:
        if d not in REDIRECT_ONLY and d not in known and d != "garfield":   # hidden page: 404 must not point at it
            problems.append(f"404.html: PAGES doesn't list {d!r}, so a hand-typed /{d.capitalize()} won't find it")
    for d in REDIRECT_ONLY:
        if d not in aliases:
            problems.append(f"404.html: ALIAS doesn't list the old address {d!r}")

    # OVERVIEW.md
    overview = read("OVERVIEW.md")
    for d in pages:
        if f"`{d}/`" not in overview:
            problems.append(f"OVERVIEW.md doesn't mention the {d}/ page")

    # downloads
    ov = json.loads(read("download/overlay.json"))
    exe = os.path.join(ROOT, "download", os.path.basename(ov.get("url", "")))
    if not os.path.isfile(exe):
        problems.append(f"download/overlay.json points at {ov.get('url')}, which isn't in download/")
    else:
        if os.path.getsize(exe) != ov.get("size"):
            problems.append(f"download/overlay.json size {ov.get('size')} != ACE-Overlay.exe's {os.path.getsize(exe)}")
        h = hashlib.sha256()
        with open(exe, "rb") as f:
            for chunk in iter(lambda: f.read(1 << 20), b""):
                h.update(chunk)
        if h.hexdigest() != ov.get("sha256"):
            problems.append("download/overlay.json sha256 doesn't match ACE-Overlay.exe (the overlay's update check would refuse it)")
    ra = json.loads(read("download/remote-app.json"))
    if not os.path.isfile(os.path.join(ROOT, "download", os.path.basename(ra.get("url", "")))):
        problems.append(f"download/remote-app.json points at {ra.get('url')}, which isn't in download/")

    for p in problems:
        print("FAIL " + p)
    print(f"{len(problems)} problem(s)" if problems else f"site wiring OK ({len(pages)} pages, {len(games)} games)")
    sys.exit(1 if problems else 0)


if __name__ == "__main__":
    main()
