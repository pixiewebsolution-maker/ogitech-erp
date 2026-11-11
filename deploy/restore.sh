#!/usr/bin/env bash
# Restore a backup made by backup.sh. DESTRUCTIVE: replaces the current database contents.
# Usage: deploy/restore.sh /var/backups/oagitech/db-YYYYMMDD-HHMMSS.dump [/var/backups/oagitech/files-YYYYMMDD-HHMMSS.tar.gz]
set -euo pipefail

DUMP="${1:?Usage: restore.sh <db-dump> [files-tarball]}"
FILES="${2:-}"
ENV_FILE="${ENV_FILE:-/etc/oagitech/oagitech.env}"
set -a; . "$ENV_FILE"; set +a

[ -f "$DUMP" ] || { echo "No such file: $DUMP" >&2; exit 1; }

echo "This will REPLACE all data in the database used by $ENV_FILE with the contents of:"
echo "  $DUMP"
[ -n "$FILES" ] && echo "and replace uploaded files in $FILE_STORAGE_DIR with:  $FILES"
echo "Stop the app first (sudo systemctl stop oagitech)."
read -r -p "Type RESTORE to continue: " answer
[ "$answer" = "RESTORE" ] || { echo "Cancelled."; exit 1; }

pg_restore --clean --if-exists --no-owner --dbname "$DATABASE_OWNER_URL" "$DUMP"

if [ -n "$FILES" ]; then
  [ -f "$FILES" ] || { echo "No such file: $FILES" >&2; exit 1; }
  mkdir -p "$FILE_STORAGE_DIR"
  tar -C "$(dirname "$FILE_STORAGE_DIR")" -xzf "$FILES"
fi

echo "Restore complete. Start the app: sudo systemctl start oagitech"
