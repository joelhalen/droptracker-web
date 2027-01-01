#!/bin/bash
# Builds the render worker's image and pushes it to Fly. Run on the dev box (it
# has Docker, a JDK and fly):
#   build.sh <fly app> <tag>      PUSH=0 only builds
# The engine that draws, the clip converter and the game cache come from
# ~/replay-lab, which must match the viewer the site serves. Build again after
# a game update that adds things players can be recorded next to: clips are
# prepared with the cache that is in the image.
# The machines keep running the old image until they are updated:
#   fly machine update <machine id> -a <app> --image registry.fly.io/<app>:<tag> --skip-start
set -euo pipefail
cd "$(dirname "$0")"
lab="${LAB:-$HOME/replay-lab}"
mkdir -p baker
rsync -a --delete "$lab/classes" "$lab/cache" baker/
rsync -a --delete --delete-excluded --exclude '*-sources.jar' "$lab/lib" baker/
rm -rf video && mkdir video
javac -nowarn -d video -cp "baker/classes:baker/lib/*" java/*.java
docker build -t "registry.fly.io/$1:$2" .
[ "${PUSH:-1}" = 0 ] && exit 0
fly auth docker
docker push "registry.fly.io/$1:$2"
