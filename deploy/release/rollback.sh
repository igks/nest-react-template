#!/usr/bin/env bash
set -euo pipefail

source "$(dirname "$(realpath "${BASH_SOURCE[0]}")")/common.sh"

[[ $# -le 1 ]] || fail "Usage: rollback.sh [release]"
need_pm2_service
lock

previous=$(current_release)
[[ -n $previous ]] || fail "There is no release in use."
release=${1:-$(list_releases | awk -v current="$previous" '$0 < current' | tail -n 1)}
if [[ $release == "$previous" ]] || ! list_releases | grep -qxF -- "$release"; then
  echo "There is no earlier release${1:+ \"$1\"} to go back to. Releases:" >&2
  list_releases | sed "s/^$previous\$/& (in use)/" >&2
  exit 1
fi

finish() {
  local status=$?
  trap '' INT TERM
  trap - EXIT
  if ((status != 0)); then
    echo "Release $release did not start." >&2
    switch_back "$previous"
  fi
  exit "$status"
}
trap finish EXIT
trap 'exit 130' INT TERM

echo "Going back from $previous to $release"
activate "$release"
echo "Release $release runs. Migrations are not undone."
