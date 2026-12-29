#!/usr/bin/env bash
set -euo pipefail
umask 077

uploads=${UPLOAD_DIR:-/var/lib/app/uploads}
folder=${BACKUP_DIR:-/var/backups/app}
key=${BACKUP_KEY:-/etc/app/backup-key.asc}
keep_days=${KEEP_FILES_DAYS:-5}
remote=${BACKUP_REMOTE:-}
stay_free=$((1024 ** 3))

fail() {
  echo "$*" >&2
  exit 1
}

[[ -f $key ]] || fail "The public key $key is not found."
[[ -d $uploads ]] || fail "The folder $uploads is not found. UPLOAD_DIR sets another one."
mkdir -p "$folder"

needed=$(du --summarize --bytes "$uploads" | cut -f1)
free=$(df --output=avail --block-size=1 "$folder" | tail -n 1)
((free - needed >= stay_free)) ||
  fail "There is too little space for a backup of the files: it needs $((needed / 1024 ** 2)) MB, and 1 GB must stay free. Nothing was saved."

name="app-files-$(date -u +%Y%m%dT%H%M%SZ).tar.gpg"
partial=$(mktemp "$folder/.partial.XXXXXX")
gpg_home=$(mktemp -d)
trap 'rm -rf "$partial" "$gpg_home"' EXIT

pack() {
  local status=0
  tar --create --directory "$uploads" --exclude='*.part' . || status=$?
  ((status <= 1))
}

pack | gpg --homedir "$gpg_home" --batch --quiet --yes --compress-algo none \
  --recipient-file "$key" --encrypt --output "$partial" ||
  fail "The backup of the files failed. Nothing was saved."

sync "$partial"
mv "$partial" "$folder/$name"
echo "Backup saved: $folder/$name ($(du -h "$folder/$name" | cut -f1))"

find "$folder" -maxdepth 1 -type f -name 'app-files-*.tar.gpg' \
  -mmin "+$((keep_days * 24 * 60))" -print -delete | sed 's/^/Removed the old backup /'

if [[ -n $remote ]]; then
  rclone copy "$folder/$name" "$remote" ||
    fail "The copy to $remote failed. The backup on this server is fine."
  echo "Copied to $remote"
fi
