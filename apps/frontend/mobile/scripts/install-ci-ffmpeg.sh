#!/usr/bin/env bash
# Installs ffmpeg on a GitHub runner. Its package list is often recent enough, and refreshing it takes longer.
set -euo pipefail

install() { sudo apt-get install -y -qq --no-install-recommends ffmpeg > /dev/null; }
install 2> /dev/null || { sudo apt-get update -qq && install; }
