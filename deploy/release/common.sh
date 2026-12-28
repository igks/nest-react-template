app_dir=${APP_DIR:-/srv/app}
config_dir=${CONFIG_DIR:-/etc/app}
pm2_home=${PM2_HOME:-/var/lib/app/.pm2}
health_url=${HEALTH_URL:-http://127.0.0.1:3010/api/health/ready}
ready_seconds=${READY_SECONDS:-60}
keep_releases=${KEEP_RELEASES:-5}
process=app-api

fail() {
  echo "$*" >&2
  exit 1
}

lock() {
  mkdir -p "$app_dir/releases"
  exec 9>"$app_dir/.lock"
  flock --nonblock 9 || fail "A release or rollback is already running."
}

as_user() {
  local user=$1
  shift
  if [[ $EUID -eq 0 ]]; then
    runuser -u "$user" -- "$@"
  else
    "$@"
  fi
}

app_pm2() {
  (
    cd /
    as_user app env --ignore-environment PATH="$PATH" \
      HOME="$(dirname "$pm2_home")" PM2_HOME="$pm2_home" \
      PM2_DISABLE_VERSION_CHECK=true pm2 "$@" 9>&-
  )
}

need_pm2_service() {
  if [[ $EUID -eq 0 ]] && ! systemctl is-active --quiet pm2-app; then
    fail "PM2 is not running. Start it first: systemctl start pm2-app"
  fi
}

current_release() {
  if [[ -L $app_dir/current ]]; then
    basename "$(readlink "$app_dir/current")"
  fi
}

list_releases() {
  find "$app_dir/releases" -mindepth 1 -maxdepth 1 -type d -name '*Z' -printf '%f\n' | sort
}

clean_up() {
  local release
  while read -r release; do
    if [[ $release != "$(current_release)" ]]; then
      rm -rf "$app_dir/releases/$release"
      echo "Removed the old release $release"
    fi
  done < <(list_releases | head -n "-$keep_releases")
}

activate() {
  local release=$1
  ln -sfn "releases/$release" "$app_dir/current.new" &&
    mv -T "$app_dir/current.new" "$app_dir/current" &&
    app_pm2 startOrRestart "$config_dir/ecosystem.config.cjs" >/dev/null &&
    wait_until_ready "$release" &&
    app_pm2 save >/dev/null
}

wait_until_ready() {
  local end=$((SECONDS + ready_seconds)) pid
  while ((SECONDS < end)); do
    if pid=$(ready_pid "$1"); then
      sleep 2
      [[ $(ready_pid "$1") == "$pid" ]] && return 0
    fi
    sleep 0.5
  done
  return 1
}

ready_pid() {
  local pid
  pid=$(app_pm2 pid "$process") &&
    [[ $(readlink "/proc/$pid/cwd") == "$(realpath "$app_dir")/releases/$1/server" ]] &&
    curl --fail --silent --max-time 5 --output /dev/null "$health_url" &&
    echo "$pid"
}

switch_back() {
  local release=$1
  if [[ -z $release ]]; then
    app_pm2 delete "$process" >/dev/null || true
    rm -f "$app_dir/current"
    echo "There is no earlier release, so the API is stopped." >&2
  elif activate "$release"; then
    echo "Release $release runs again." >&2
  else
    echo "Release $release did not start either. The API is down: see app_pm2 logs $process" >&2
  fi
}
