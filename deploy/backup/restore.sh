#!/usr/bin/env bash
set -euo pipefail

fail() {
  echo "$*" >&2
  exit 1
}

[[ $# -eq 1 || $# -eq 2 ]] ||
  fail "Usage: restore.sh <file.sql.gpg or file.sql> [name of the new database]"
file=$1
database=${2:-app_restored_$(date -u +%Y%m%d_%H%M%S)}
read -ra mysql <<<"${MYSQL:-sudo mysql}"

[[ -f $file ]] || fail "$file is not found."
[[ $database =~ ^[A-Za-z0-9_]{1,64}$ ]] ||
  fail "The database name may only have letters, digits and _."

read_dump() {
  if [[ $file == *.gpg ]]; then
    LC_ALL=C gpg --quiet --decrypt "$file"
  else
    cat "$file"
  fi
}

errors=$(mktemp)
trap 'rm -f "$errors"' EXIT
if ! last_line=$(read_dump 2>"$errors" | tail -n 1 | tr -d '\0'); then
  cat "$errors" >&2
  if grep -q 'No secret key' "$errors"; then
    fail "The private key of this backup is not on this machine. Nothing was changed."
  fi
  fail "The backup is damaged or cannot be opened. Nothing was changed."
fi
[[ $last_line == '-- Dump completed'* ]] ||
  fail "The dump is not complete. Nothing was changed."

exists=$("${mysql[@]}" --batch --skip-column-names <<<"SHOW DATABASES LIKE '${database//_/\\_}'")
[[ -z $exists ]] || fail "The database $database already exists. Nothing was changed."

"${mysql[@]}" <<<"CREATE DATABASE \`$database\` CHARACTER SET utf8mb4"
if ! read_dump 2>/dev/null | "${mysql[@]}" "$database"; then
  "${mysql[@]}" <<<"DROP DATABASE \`$database\`"
  fail "The restore failed. The new database $database was removed again."
fi
echo "Restored into the new database $database"
