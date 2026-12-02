#!/usr/bin/env bash
#
# Build the website and deploy it to S3 + invalidate CloudFront: the web app at
# the root of skyloom.kylewillett.com, and the privacy and support pages at
# /privacy and /support. See DEPLOY.md.
#
# Hosting: private S3 bucket behind CloudFront (OAC). CloudFront's Origin Path
# points at the "skyloom" prefix, so Vite's base stays "/". A CloudFront
# Function (deploy/index-rewrite.js) serves /privacy from privacy/index.html.
#
# Config can be overridden with environment variables, or by creating a
# gitignored scripts/deploy.config.local. At minimum you must provide
# CLOUDFRONT_DISTRIBUTION_ID.

set -euo pipefail

# ---- Config (env overrides win) --------------------------------------------
BUCKET="${DEPLOY_BUCKET:-kylewillett.com}"
PREFIX="${DEPLOY_PREFIX:-skyloom}"
REGION="${DEPLOY_REGION:-us-east-1}"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
ROOT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

# Load gitignored local overrides (e.g. CLOUDFRONT_DISTRIBUTION_ID) if present.
if [ -f "$SCRIPT_DIR/deploy.config.local" ]; then
  # shellcheck disable=SC1091
  source "$SCRIPT_DIR/deploy.config.local"
fi

# ---- Preconditions ---------------------------------------------------------
command -v aws >/dev/null 2>&1 || {
  echo "error: aws CLI not found. Install and configure it (aws configure)." >&2
  exit 1
}

: "${CLOUDFRONT_DISTRIBUTION_ID:?Set CLOUDFRONT_DISTRIBUTION_ID (env var or scripts/deploy.config.local)}"

DEST="s3://${BUCKET}/${PREFIX}"

cd "$ROOT_DIR"

# ---- Build -----------------------------------------------------------------
echo "==> Building (npm run build)..."
npm run build

# ---- Upload ----------------------------------------------------------------
# 1) assets/: content-hashed filenames, so cache forever. --delete removes
#    stale bundles.
echo "==> Syncing hashed assets to ${DEST}/assets/ (immutable, 1y cache)..."
aws s3 sync dist/assets/ "${DEST}/assets/" \
  --region "$REGION" \
  --delete \
  --cache-control "public, max-age=31536000, immutable"

# 2) Everything else but the HTML pages keeps a fixed name and can change
#    between deploys (the sound loops in samples/, licences.json, the icon),
#    so browsers may keep it for an hour only.
echo "==> Syncing fixed-name files (1h cache)..."
aws s3 sync dist/ "${DEST}/" \
  --region "$REGION" \
  --delete \
  --exclude "assets/*" \
  --exclude "*.html" \
  --cache-control "public, max-age=3600"

# 3) HTML pages (index.html, privacy/index.html, support/index.html): no
#    caching, so a new deploy is picked up immediately.
echo "==> Syncing HTML pages (no-cache)..."
aws s3 sync dist/ "${DEST}/" \
  --region "$REGION" \
  --delete \
  --exclude "*" \
  --include "*.html" \
  --cache-control "no-cache" \
  --content-type "text/html"

# ---- Invalidate CloudFront -------------------------------------------------
# Viewers hit the subdomain root, so the viewer-facing paths are "/*".
echo "==> Invalidating CloudFront (${CLOUDFRONT_DISTRIBUTION_ID})..."
aws cloudfront create-invalidation \
  --distribution-id "$CLOUDFRONT_DISTRIBUTION_ID" \
  --paths "/*" \
  --query 'Invalidation.{Id:Id,Status:Status}' \
  --output table

echo "==> Done. Live once the invalidation completes (usually <1 min):"
echo "    https://skyloom.kylewillett.com/  /privacy  /support"
