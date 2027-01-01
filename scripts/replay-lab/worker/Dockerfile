# The render worker (worker.py). Build it in a folder that also has video/, the
# classes of java/, and baker/, the lab's engine and clip converter with the game
# cache: see build.sh. The fonts are for the key names shown in a video.
FROM debian:bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg python3 openjdk-17-jre-headless fontconfig fonts-dejavu-core ca-certificates && rm -rf /var/lib/apt/lists/*
# The cache is 450 MB and rarely changes, so it gets a layer of its own.
COPY baker /w/baker
COPY video /w/video
COPY worker.py /w/
WORKDIR /w
CMD ["python3", "-u", "worker.py"]
