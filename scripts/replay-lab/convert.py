#!/usr/bin/env python3
"""Turns uploaded replay-lab clips into bundles the viewer can open.

Run by replay-lab-convert.path whenever inbox/ has something in it. The work
happens on the dev box (~/replay-lab there); this only moves files. Every clip
leaves the inbox, converted or marked as failed, or the path unit would spin.

Afterwards the render machines are started (worker/), which make a video of
every clip that has none and stop themselves when there is nothing left.
`convert.py --wake` only does that part.
"""
import gzip
import json
import os
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ARGS = [a for a in sys.argv[1:] if not a.startswith("--")]
LAB = Path(ARGS[0] if ARGS else "/var/www/droptracker-replay-lab")
# {"app": "...", "token": "...", "machines": ["id", ...]}; only this account may read it.
RENDER = Path.home() / ".config" / "replay-render.json"
# Clips one machine gets through in a few minutes; more than that wakes the next one too.
PER_MACHINE = 12
KEEP = 100
ID = re.compile(r"\d{14}-[0-9a-f]{8}")
SSH = ["ssh", "-o", "BatchMode=yes", "-o", "ConnectTimeout=15", "dtdev"]


def dev(command, **kwargs):
    return subprocess.run(SSH + [command], capture_output=True, timeout=300, **kwargs)


def convert(clip_id, source):
    sent = dev(f"cat > replay-lab/in/{clip_id}.json.gz", input=source.read_bytes())
    if sent.returncode:
        raise ConnectionError("the converter could not be reached")
    try:
        out = dev(f"replay-lab/bake.sh in/{clip_id}.json.gz in/{clip_id}.bundle")
        log = out.stdout.decode(errors="replace")
        done = re.search(r"^clip .* from (\d+) ms.*$", log, re.M)
        if out.returncode or not done:
            print(log[-3000:], flush=True)
            why = re.findall(r"(?:Exception|Error): (.+)", log)
            raise ValueError(why[-1][:200] if why else "the converter failed")
        bundle = dev(f"cat replay-lab/in/{clip_id}.bundle.gz")
        if bundle.returncode or bundle.stdout[:2] != b"\x1f\x8b":
            raise ConnectionError("the finished clip could not be fetched")
        print(clip_id, done.group(0), flush=True)
        return int(done.group(1)), bundle.stdout
    finally:
        dev(f"rm -f replay-lab/in/{clip_id}.*")


def player(source):
    """Whose clip it is. The plugin writes the name first, so the start is enough."""
    try:
        with gzip.open(source) as f:
            found = re.search(rb'"name":("(?:[^"\\]|\\.){1,40}")', f.read(300))
        return json.loads(found.group(1)).replace("\u00a0", " ") if found else None
    except (OSError, EOFError, ValueError):
        return None


def moments(source):
    """What the clip shows, as [type, name, submission id, ms after its moment]. Written right after the name."""
    try:
        with gzip.open(source) as f:
            text = f.read(20_000).decode("utf-8", "replace")
        at = text.index('"moments":')
        found = json.JSONDecoder().raw_decode(text, at + len('"moments":'))[0]
        return [[str(kind)[:40], str(name)[:120], str(guid)[:80], int(ms)] for kind, name, guid, ms in found[:20]]
    except (OSError, EOFError, ValueError, TypeError):
        return []


def write(path, data):
    part = path.with_name(path.name + ".part")
    part.write_bytes(data)
    part.replace(path)


def prune(folder, suffix):
    for old in sorted(folder.glob("*" + suffix))[:-KEEP]:
        for f in folder.glob(old.name[:23] + ".*"):
            f.unlink()


def wake():
    """Starts as many render machines as the clips without a video call for. Never raises."""
    try:
        fly = json.loads(RENDER.read_text())
    except (OSError, ValueError):
        return  # Not set up: clips simply get no video.
    names = {f.name for f in (LAB / "clips").iterdir()}
    todo = sum(1 for n in names if n.endswith(".bundle.gz")
               and n[:23] + ".mp4" not in names and n[:23] + ".try2" not in names)
    token = fly["token"]
    auth = token if token.startswith("FlyV1 ") else "Bearer " + token
    for machine in fly["machines"][:-(-todo // PER_MACHINE)]:
        url = f"https://api.machines.dev/v1/apps/{fly['app']}/machines/{machine}/start"
        try:
            urllib.request.urlopen(urllib.request.Request(url, data=b"", headers={"Authorization": auth}), timeout=20)
            print(f"render machine {machine} started for {todo} clips", flush=True)
        except urllib.error.HTTPError as e:
            print(f"render machine {machine} did not start: {e.code} {e.read()[:200]!r}", flush=True)
        except OSError as e:
            print(f"render machine {machine} did not start: {e}", flush=True)


def main():
    if "--wake" in sys.argv:
        return wake()
    for name in ("clips", "raw"):
        (LAB / name).mkdir(exist_ok=True)
    for source in sorted((LAB / "inbox").iterdir()):
        clip_id = source.name.removesuffix(".json.gz")
        if not ID.fullmatch(clip_id):
            source.unlink()
            continue
        meta = {"name": player(source), "moments": moments(source)}
        for attempt in range(3):
            try:
                meta["from"], bundle = convert(clip_id, source)
                write(LAB / "clips" / f"{clip_id}.bundle.gz", bundle)
                meta["bytes"] = len(bundle)
                meta.pop("error", None)
                break
            except (ConnectionError, subprocess.TimeoutExpired) as e:
                meta["error"] = str(e)[:200]
                time.sleep(10)
            except Exception as e:  # A bad clip will not get better by retrying.
                meta["error"] = str(e)[:200]
                break
        write(LAB / "clips" / f"{clip_id}.json", json.dumps(meta).encode())
        # May hold names and chat, which only the player's own clan may ever see.
        source.chmod(0o600)
        source.replace(LAB / "raw" / source.name)
    prune(LAB / "clips", ".json")
    prune(LAB / "raw", ".json.gz")
    wake()


if __name__ == "__main__":
    os.umask(0o022)
    sys.exit(main())
