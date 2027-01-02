#!/usr/bin/env bash
# Installs a fixed, checked ffmpeg on a GitHub Linux runner. Ubuntu's own package takes ten times longer to install.
set -euo pipefail

folder="$RUNNER_TEMP/ffmpeg"
npm install --silent --no-save --prefix "$folder" @ffmpeg-installer/linux-x64@4.1.0 @ffprobe-installer/linux-x64@5.2.0
cd "$folder/node_modules"
sha256sum --check --quiet <<'SUMS'
6d0c625dbd3f604ed2618981ba6fee7e29678855ab741d654cfc9effb0226624  @ffmpeg-installer/linux-x64/ffmpeg
576c21674291ec1948d507ea8ab0d78eb6621a0be8c6f1a6db0f50c5fcb1e0f9  @ffprobe-installer/linux-x64/ffprobe
SUMS
sudo install -m 755 @ffmpeg-installer/linux-x64/ffmpeg @ffprobe-installer/linux-x64/ffprobe /usr/local/bin/
