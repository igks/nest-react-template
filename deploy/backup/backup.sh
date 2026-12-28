#!/usr/bin/env bash
set -euo pipefail
umask 077

database=${DB_NAME:-app}
folder=${BACKUP_DIR:-/var/backups/app}
key=${BACKUP_KEY:-/etc/app/backup-key.asc}
keep_days=${KEEP_DAYS:-14}
remote=${BACKUP_REMOTE:-}

fail() {
  echo "$*" >&2
  exit 1
}

[[ -f $key ]] || fail "The public key $key is not found."
mkdir -p "$folder"

name="$database-$(date -u +%Y%m%dT%H%M%SZ).sql.gpg"
partial=$(mktemp "$folder/.partial.XXXXXX")
gpg_home=$(mktemp -d)
trap 'rm -rf "$partial" "$gpg_home"' EXIT

mysqldump --single-transaction --routines --events --triggers --hex-blob \
  --no-tablespaces --set-gtid-purged=OFF "$database" |
  gpg --homedir "$gpg_home" --batch --quiet --yes \
    --recipient-file "$key" --encrypt --output "$partial" ||
  fail "The backup of $database failed. Nothing was saved."

sync "$partial"
mv "$partial" "$folder/$name"
echo "Backup saved: $folder/$name ($(du -h "$folder/$name" | cut -f1))"

find "$folder" -maxdepth 1 -type f -name "$database-*.sql.gpg" \
  -mmin "+$((keep_days * 24 * 60))" -print -delete | sed 's/^/Removed the old backup /'

if [[ -n $remote ]]; then
  rclone copy "$folder/$name" "$remote" ||
    fail "The copy to $remote failed. The backup on this server is fine."
  echo "Copied to $remote"
fi
