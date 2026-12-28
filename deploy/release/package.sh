#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$(realpath "${BASH_SOURCE[0]}")")/../.."
archive=$PWD/app.tar.gz
folder=$(mktemp -d)
trap 'rm -rf "$folder"' EXIT

git archive HEAD | tar --extract --directory "$folder"
cd "$folder"
npm ci --no-audit --no-fund
npm run build
tar --create --gzip --file "$archive" \
  package.json package-lock.json \
  server/package.json server/dist client/package.json client/dist deploy
echo "Ready: $archive"
