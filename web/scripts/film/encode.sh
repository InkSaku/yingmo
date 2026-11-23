#!/bin/sh
# Encode the rendered frames and the synthesized foley into web-ready files.
#   sh web/scripts/film/encode.sh    (after render.mjs --all and sound.py)
set -eu
cd "$(dirname "$0")/../../../qa-output/brand-film"

COLOR="-color_primaries bt709 -color_trc bt709 -colorspace bt709 -color_range tv"
SCALE="scale=out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+full_chroma_int,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv"

# H.264 High profile; faststart lets the page begin playback before the download finishes
ffmpeg -y -loglevel error -framerate 60 -i frames/%04d.png -i sound.wav \
  -vf "$SCALE" $COLOR -c:v libx264 -preset slower -crf 19 -maxrate 12M -bufsize 24M \
  -profile:v high -level 4.2 -g 120 -movflags +faststart \
  -c:a aac -b:a 160k -shortest yingmo-film.mp4

# VP9 + Opus for browsers that prefer WebM
ffmpeg -y -loglevel error -framerate 60 -i frames/%04d.png -i sound.wav \
  -vf "$SCALE" $COLOR -c:v libvpx-vp9 -b:v 0 -crf 33 -row-mt 1 -deadline good -cpu-used 1 -g 120 \
  -c:a libopus -b:a 128k -shortest yingmo-film.webm

# poster: the settled lockup
cp frames/0929.png yingmo-film-poster.png
ls -lh yingmo-film.mp4 yingmo-film.webm yingmo-film-poster.png
