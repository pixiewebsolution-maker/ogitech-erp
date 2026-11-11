#!/usr/bin/env bash
# Build and release the app from this repository checkout on the Ubuntu server.
#   1. install + build   2. apply SQL migrations + reference seed   3. assemble a release directory
#   4. switch the `current` symlink   5. restart   6. health check, and roll the symlink back if it fails
# Migrations are forward-only: a rollback restores the previous CODE; schema changes stay (they are written to be backward compatible).
# Run as the deploy user from the repo root:  deploy/release.sh
set -euo pipefail

APP_ROOT="${APP_ROOT:-/opt/oagitech}"
ENV_FILE="${ENV_FILE:-/etc/oagitech/oagitech.env}"
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:3000/healthz}"
STAMP="$(date +%Y%m%d-%H%M%S)"
RELEASE="$APP_ROOT/releases/$STAMP"

set -a; . "$ENV_FILE"; set +a

echo "==> Installing dependencies and building"
npm ci
npm run build

echo "==> Applying migrations and reference seed"
npm run db:migrate
npm run db:seed

echo "==> Assembling $RELEASE"
mkdir -p "$RELEASE"
cp -a .next/standalone/. "$RELEASE/"
rm -f "$RELEASE"/.env "$RELEASE"/.env.*      # Next copies any build-time .env; runtime settings come only from $ENV_FILE
mkdir -p "$RELEASE/.next"
cp -a .next/static "$RELEASE/.next/static"
[ -d public ] && cp -a public "$RELEASE/public"

PREVIOUS="$(readlink -f "$APP_ROOT/current" 2>/dev/null || true)"
ln -sfn "$RELEASE" "$APP_ROOT/current"

echo "==> Restarting"
sudo systemctl restart oagitech

for i in $(seq 1 20); do
  if curl -fsS "$HEALTH_URL" >/dev/null 2>&1; then
    echo "==> Healthy. Release $STAMP is live."
    ls -1dt "$APP_ROOT"/releases/* | tail -n +6 | xargs -r rm -rf   # keep the 5 newest releases
    exit 0
  fi
  sleep 2
done

echo "==> Health check FAILED" >&2
if [ -n "$PREVIOUS" ] && [ -d "$PREVIOUS" ]; then
  echo "==> Rolling back to $PREVIOUS" >&2
  ln -sfn "$PREVIOUS" "$APP_ROOT/current"
  sudo systemctl restart oagitech
fi
exit 1
