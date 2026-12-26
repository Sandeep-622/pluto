#!/usr/bin/env bash
# UI walkthrough tooling. Records feature tours and QA walkthroughs in Chrome, runs Lighthouse and axe,
# composes before/after videos, and publishes them to the pr-assets branch for PR embeds.
#
# Setup (once, or after changing package.json):  run.sh setup
# Typical run for a branch (for example PR #41):
#   1. Put the public build env in apps/frontend/web/.env.local (gitignored; NEXT_PUBLIC_API_BASE_URL, NEXT_PUBLIC_GOOGLE_CLIENT_ID)
#   2. run.sh build                          static export to out/
#   3. run.sh serve                          keep running in its own terminal (https on port 3443)
#   4. run.sh tour production desktop        then: tour production mobile, tour local desktop, tour local mobile
#   5. run.sh compose desktop                then: compose mobile (DELIVER_DIR=<folder> chooses where videos go)
#   6. run.sh publish <pr> <file>...         uploads to pr-assets and prints raw URLs for the PR body
# Other:
#   run.sh qa <local|production> <desktop|mobile>        QA walkthrough with axe checks (NOAXE=1 skips axe)
#   run.sh lighthouse <label> <url> <runs> [127.0.0.1:3443]   desktop and mobile runs, then a summary
#   run.sh axe <label> <url>                             axe scan at desktop and phone sizes
#   run.sh summarize-lighthouse <label>...               medians and failing audits
#   run.sh summarize-qa <report.json>                    step and axe summary of a QA run
#   run.sh pixdiff <a.png> <b.png>                       bounding box of differing pixels (macOS sips)
#   run.sh verify-landing <baseUrl>                      landing checks (no-JS, signed-out, pre-hydration)
#   run.sh grayband <video> [fps] [w] [h]                flags flat gray bands in the bottom of recording frames
#   run.sh pr-embeds <pr> [filenamePattern]              checks a PR's embedded images and MP4 links as an anonymous visitor
#   run.sh widths <production|local> <width...>          header and topbar screenshots, with overflow at each width
#   run.sh ui-audit                                      UI audit: overflow, small text, small targets, contrast, clipping (read-only)
#   run.sh ui-audit-compare <before.json> <after.json>   issue counts per run, before and after
# Environment: APP_DIR (app to build and serve; default: apps/frontend/web in this repo),
#              UI_OUT (output folder; default tools/ui-walkthrough/.out), CHROME_PATH (default: Google Chrome on macOS),
#              DELIVER_DIR (compose output; default $UI_OUT/video), PORT (emulator port; default 3443).
set -euo pipefail

TOOLS_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$TOOLS_DIR/../.." && pwd)"
APP_DIR="${APP_DIR:-$REPO_ROOT/apps/frontend/web}"
export APP_DIR
export UI_OUT="${UI_OUT:-$TOOLS_DIR/.out}"
export CHROME_PATH="${CHROME_PATH:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
HOST="icy-bay-09003b400.8.azurestaticapps.net"
PORT="${PORT:-3443}"
CERT_DIR="$UI_OUT/certs"

die() { echo "error: $*" >&2; exit 1; }

ensure_certs() {
  mkdir -p "$CERT_DIR"
  if [ ! -f "$CERT_DIR/cert.pem" ]; then
    openssl req -x509 -newkey rsa:2048 -nodes -keyout "$CERT_DIR/key.pem" -out "$CERT_DIR/cert.pem" -days 365 \
      -subj "/CN=$HOST" -addext "subjectAltName=DNS:$HOST" >/dev/null 2>&1 \
      || die "could not create a self-signed certificate with openssl"
  fi
}

require_deps() {
  [ -d "$TOOLS_DIR/node_modules/playwright-core" ] || die "dependencies are missing. Run: $0 setup"
}

check_emulator() {
  local code
  code="$(curl -sk --max-time 10 -o /dev/null -w '%{http_code}' --resolve "$HOST:$PORT:127.0.0.1" "https://$HOST:$PORT/" || true)"
  [ "$code" = "200" ] || die "the build is not served on port $PORT (got '$code'). Start it in another terminal: $0 serve"
}

check_target_mode() {
  [[ "$1" =~ ^(production|local)$ ]] || die "target must be production or local"
  [[ "$2" =~ ^(desktop|mobile)$ ]] || die "mode must be desktop or mobile"
}

cmd="${1:-help}"
shift || true

case "$cmd" in
  setup)
    (cd "$TOOLS_DIR" && npm install --no-audit --no-fund)
    if ! (cd "$TOOLS_DIR" && node -e 'process.exit(require("fs").existsSync(require("ffmpeg-static")) ? 0 : 1)'); then
      # npm 11 does not run install scripts unless approved, so fetch the ffmpeg binary explicitly.
      (cd "$TOOLS_DIR" && node node_modules/ffmpeg-static/install.js)
    fi
    # The UI audit renders phones in WebKit. The install is skipped when the build is already present.
    (cd "$TOOLS_DIR" && node node_modules/playwright-core/cli.js install webkit)
    ensure_certs
    echo "setup ok: dependencies, ffmpeg binary, certificate in $CERT_DIR"
    ;;

  build)
    command -v bun >/dev/null || die "bun is required to build this repo (CI pins bun@1.4.0)"
    [ -f "$APP_DIR/package.json" ] || die "no package.json in $APP_DIR"
    [ -f "$APP_DIR/.env.local" ] || echo "warning: $APP_DIR/.env.local is missing; NEXT_PUBLIC_* values will be empty in the build" >&2
    APP_REPO="$(git -C "$APP_DIR" rev-parse --show-toplevel)"
    (cd "$APP_REPO" && bun install --frozen-lockfile)
    (cd "$APP_DIR" && bun run build)
    [ -f "$APP_DIR/out/index.html" ] || die "the build finished but $APP_DIR/out/index.html is missing"
    echo "built $APP_DIR/out at commit $(git -C "$APP_DIR" rev-parse --short HEAD 2>/dev/null || echo unknown)"
    ;;

  serve)
    [ -f "$APP_DIR/out/index.html" ] || die "no build in $APP_DIR/out. Run: $0 build"
    ensure_certs
    echo "serving $APP_DIR/out as https://$HOST:$PORT (stop with Ctrl+C)"
    TLS_CERT="$CERT_DIR/cert.pem" TLS_KEY="$CERT_DIR/key.pem" exec node "$TOOLS_DIR/serve-swa.mjs" "$APP_DIR/out" "$PORT"
    ;;

  tour)
    target="${1:-}"; mode="${2:-}"
    check_target_mode "$target" "$mode"
    require_deps
    [ "$target" != local ] || check_emulator
    out="$UI_OUT/tour/$target-$mode"
    rm -rf "$out"; mkdir -p "$out"
    TARGET="$target" node "$TOOLS_DIR/feature-tour.mjs" "$mode" "$out"
    ;;

  qa)
    target="${1:-local}"; mode="${2:-}"
    check_target_mode "$target" "$mode"
    require_deps
    [ "$target" != local ] || check_emulator
    out="$UI_OUT/qa/$target-$mode"
    rm -rf "$out"; mkdir -p "$out"
    TARGET="$target" node "$TOOLS_DIR/qa-walkthrough.mjs" "$mode" "$out"
    ;;

  compose)
    mode="${1:-}"
    [[ "$mode" =~ ^(desktop|mobile)$ ]] || die "usage: $0 compose <desktop|mobile>"
    require_deps
    for t in production local; do
      [ -f "$UI_OUT/tour/$t-$mode/report.json" ] || die "missing $t-$mode tour. Run: $0 tour $t $mode"
    done
    node "$TOOLS_DIR/compose-tour.mjs" "$mode" \
      "$UI_OUT/tour/production-$mode/report.json" "$UI_OUT/tour/local-$mode/report.json" \
      "${DELIVER_DIR:-$UI_OUT/video}"
    ;;

  publish)
    bash "$TOOLS_DIR/publish-assets.sh" "$@"
    ;;

  lighthouse)
    label="${1:?usage: $0 lighthouse <label> <url> <runs> [mapTo]}"; url="${2:?missing url}"; runs="${3:-3}"; mapTo="${4:-}"
    require_deps
    node "$TOOLS_DIR/lighthouse.mjs" "$label" "$runs" "$url" "$mapTo"
    node "$TOOLS_DIR/summarize-lighthouse.mjs" "$label"
    ;;

  axe)
    label="${1:?usage: $0 axe <label> <url>}"; url="${2:?missing url}"
    require_deps
    node "$TOOLS_DIR/axe-scan.mjs" "$label" "$url" "$UI_OUT/axe"
    ;;

  summarize-lighthouse)
    require_deps
    node "$TOOLS_DIR/summarize-lighthouse.mjs" "$@"
    ;;

  summarize-qa)
    node "$TOOLS_DIR/summarize-qa.mjs" "$@"
    ;;

  pixdiff)
    require_deps
    node "$TOOLS_DIR/pixdiff.mjs" "$@"
    ;;

  verify-landing)
    require_deps
    node "$TOOLS_DIR/verify-landing.mjs" "${1:?usage: $0 verify-landing <baseUrl>}"
    ;;

  grayband)
    require_deps
    node "$TOOLS_DIR/gray-band-scan.mjs" "$@"
    ;;

  pr-embeds)
    require_deps
    node "$TOOLS_DIR/check-pr-embeds.mjs" "$@"
    ;;

  widths)
    target="${1:-}"
    [[ "$target" =~ ^(production|local)$ ]] || die "usage: $0 widths <production|local> <width...>"
    shift
    [ $# -gt 0 ] || die "usage: $0 widths <production|local> <width...>"
    require_deps
    [ "$target" != local ] || check_emulator
    TARGET="$target" node "$TOOLS_DIR/header-widths.mjs" "$UI_OUT/widths/$target" "$@"
    ;;

  ui-audit)
    require_deps
    node "$TOOLS_DIR/ui-audit.mjs" "$@"
    ;;

  ui-audit-compare)
    node "$TOOLS_DIR/ui-audit-compare.mjs" "$@"
    ;;

  help|-h|--help)
    awk 'NR > 1 && /^#/ { sub(/^# ?/, ""); print; next } NR > 1 { exit }' "$0"
    ;;

  *)
    die "unknown command: $cmd (see: $0 help)"
    ;;
esac
