#!/bin/bash
# Builds the render worker's image with the page and viewer the site serves
# right now, and pushes it to Fly. Run on the dev box (it has Docker and fly):
#   build.sh <fly app> <tag>      with the lab's files in ./site
# The clip converter and the game cache come from ~/replay-lab. Build again after
# a game update that adds things players can be recorded next to: clips are
# prepared with the cache that is in the image.
# The machines keep running the old image until they are updated:
#   fly machine update <machine id> -a <app> --image registry.fly.io/<app>:<tag> --skip-start
set -euo pipefail
cd "$(dirname "$0")"
for f in index.html mp4.js viewer.js viewer.wasm runtime.js; do test -s "site/$f" || { echo "site/$f is missing"; exit 1; }; done
lab="${LAB:-$HOME/replay-lab}"
mkdir -p baker
rsync -a --delete "$lab/classes" "$lab/cache" baker/
rsync -a --delete --delete-excluded --exclude '*-sources.jar' "$lab/lib" baker/
fly auth docker
docker build -t "registry.fly.io/$1:$2" .
docker push "registry.fly.io/$1:$2"
