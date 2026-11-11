#!/usr/bin/env bash
# Nightly backup: PostgreSQL dump + uploaded files, 14-day rotation.
# Installed as a systemd timer (see deploy/oagitech-backup.timer). Run manually: sudo -u oagitech deploy/backup.sh
set -euo pipefail

ENV_FILE="${ENV_FILE:-/etc/oagitech/oagitech.env}"
set -a; . "$ENV_FILE"; set +a

DEST="${BACKUP_DIR:-/var/backups/oagitech}"
KEEP_DAYS="${KEEP_DAYS:-14}"
ts="$(date +%Y%m%d-%H%M%S)"

umask 077
mkdir -p "$DEST"

pg_dump --format=custom --file="$DEST/db-$ts.dump" "$DATABASE_OWNER_URL"

if [ -n "${FILE_STORAGE_DIR:-}" ] && [ -d "$FILE_STORAGE_DIR" ]; then
  tar -C "$(dirname "$FILE_STORAGE_DIR")" -czf "$DEST/files-$ts.tar.gz" "$(basename "$FILE_STORAGE_DIR")"
fi

find "$DEST" -type f \( -name 'db-*.dump' -o -name 'files-*.tar.gz' \) -mtime +"$KEEP_DAYS" -delete

echo "Backup complete: $DEST (stamp $ts)"
echo "REMINDER: copy $DEST to a second machine before production go-live; a backup on the same server is not disaster protection."
