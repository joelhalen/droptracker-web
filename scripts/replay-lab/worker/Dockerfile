# The render worker (worker.py). Build it in a folder that also has site/, a copy
# of the lab's page and viewer (index.html, mp4.js, viewer.js, viewer.wasm,
# runtime.js), and baker/, the clip converter with its game cache: see build.sh.
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends chromium ffmpeg python3 openjdk-17-jre-headless ca-certificates && rm -rf /var/lib/apt/lists/*
# The cache is 450 MB and rarely changes, so it gets a layer of its own.
COPY baker /w/baker
COPY *.py export.js still.js /w/
COPY site /w/site
WORKDIR /w
CMD ["python3", "-u", "worker.py"]
