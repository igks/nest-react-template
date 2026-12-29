#!/usr/bin/env bash
set -euo pipefail

fail() {
  echo "$*" >&2
  exit 1
}

[[ $# -eq 2 ]] ||
  fail "Usage: restore-files.sh <file.tar.gpg or file.tar> <new folder>"
file=$1
folder=$2

[[ -f $file ]] || fail "$file is not found."
[[ ! -e $folder && ! -L $folder ]] || fail "$folder already exists. Nothing was changed."

read_archive() {
  if [[ $file == *.gpg ]]; then
    LC_ALL=C gpg --quiet --decrypt "$file"
  else
    cat "$file"
  fi
}

errors=$(mktemp)
trap 'rm -f "$errors"' EXIT
if ! list=$(read_archive 2>"$errors" | LC_ALL=C tar --list --verbose 2>>"$errors"); then
  cat "$errors" >&2
  if grep -q 'No secret key' "$errors"; then
    fail "The private key of this backup is not on this machine. Nothing was changed."
  fi
  fail "The backup is damaged or cannot be opened. Nothing was changed."
fi
if grep -qvE '^(-.* \./[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}|d.* \./)$' <<<"$list"; then
  fail "The backup has something else than uploaded files. Nothing was changed."
fi

mkdir -m 700 "$folder"
if ! read_archive 2>/dev/null | tar --extract --preserve-permissions --directory "$folder"; then
  rm -rf "$folder"
  fail "The restore failed. The new folder $folder was removed again."
fi
echo "Restored $(find "$folder" -type f | wc -l) files into $folder"
