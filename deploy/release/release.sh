#!/usr/bin/env bash
set -euo pipefail
umask 022

source "$(dirname "$(realpath "${BASH_SOURCE[0]}")")/common.sh"

[[ $# -eq 1 ]] || fail "Usage: release.sh <app.tar.gz>"
archive=$(realpath "$1")
[[ -f $archive ]] || fail "$1 is not found."
need_pm2_service
lock

release=$(date -u +%Y%m%dT%H%M%SZ)
folder=$app_dir/releases/$release
previous=$(current_release)
switched=false

finish() {
  local status=$?
  trap '' INT TERM
  trap - EXIT
  if ((status != 0)); then
    if $switched; then
      switch_back "$previous"
    fi
    rm -rf "$folder"
    echo "Release $release failed and was removed." >&2
  fi
  exit "$status"
}

mkdir "$folder" || fail "Release $release already exists. Try again."
trap finish EXIT
trap 'exit 130' INT TERM

tar --extract --gzip --file "$archive" --directory "$folder" \
  --no-same-owner --no-same-permissions || fail "The archive cannot be opened."
for file in package-lock.json server/dist/main.js client/dist/index.html deploy/backup/backup.sh; do
  [[ -f $folder/$file ]] || fail "The archive has no $file."
done
chmod -R u=rwX,go=rX "$folder"

echo "Installing the packages"
(cd "$folder" && npm ci --omit=dev --workspace server --ignore-scripts --no-audit --no-fund) ||
  fail "The packages cannot be installed."

echo "Backing up the database"
BACKUP_KEY=${BACKUP_KEY:-$config_dir/backup-key.asc} "$folder/deploy/backup/backup.sh" || fail "Without a backup there is no release."

echo "Migrating the database"
(
  cd "$folder/server"
  as_user app-migration node --env-file=/dev/stdin ../node_modules/typeorm/cli.js \
    migration:run -d dist/database/data-source.js <"$config_dir/migration.env"
) || fail "A migration failed. The backup above is from before it."

echo "Switching to $release"
switched=true
activate "$release" ||
  fail "Release $release did not start. Migrations are not undone. Its log: app_pm2 logs $process"

echo "Release $release runs."
trap - EXIT
clean_up
