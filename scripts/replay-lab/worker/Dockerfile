# The render worker (worker.py). Build it in a folder that also has site/, a copy
# of the lab's page and viewer (index.html, mp4.js, viewer.js, viewer.wasm,
# runtime.js): see build.sh.
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends chromium ffmpeg python3 ca-certificates && rm -rf /var/lib/apt/lists/*
COPY . /w
WORKDIR /w
CMD ["python3", "-u", "worker.py"]
