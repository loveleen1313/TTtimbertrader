#!/usr/bin/env bash
# Brings the newest code from GitHub to this server and restarts the site.
#   update          (typed by you)   looks now
#   aws-update.sh --auto             every day at 1:30 pm and 2 am, India time (see aws-setup.sh)
# The new code is first tried on a spare port. If it does not work, or the site does not open
# after the restart, the old code is put back. Everything is written in ~/tt-update.log
set -u

main() {
  local app name spare port log lock bad old new auto=''
  [ "${1:-}" = "--auto" ] && auto=1
  app="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/.." && pwd)"
  name="${TT_PM2_NAME:-TTtimbertrader}"; spare="${TT_SPARE_PORT:-3999}"
  log="$HOME/tt-update.log"; lock="$HOME/.tt-update.lock"; bad="$HOME/.tt-update.bad"
  export GIT_TERMINAL_PROMPT=0
  cd "$app" || return 1

  say() { echo "$*"; echo "$(TZ=Asia/Kolkata date '+%d %b %Y %H:%M') $*" >> "$log"; }
  # one update at a time; a lock older than 30 minutes was left by a broken run
  find "$lock" -maxdepth 0 -mmin +30 -exec rmdir {} \; 2>/dev/null
  mkdir "$lock" 2>/dev/null || { say "An update is already running. Please wait a few minutes."; return 1; }
  trap 'rmdir "$HOME/.tt-update.lock" 2>/dev/null' EXIT

  packages() { git diff --quiet "$1" "$2" -- package.json package-lock.json || npm install --no-save --no-audit --no-fund >> "$log" 2>&1; }
  # does the site on this port run this version, and does the database answer?
  works() {   # port, version, seconds
    local i answer
    for i in $(seq 1 "$3"); do
      answer="$(curl -s -m 9 "http://127.0.0.1:$1/version" 2>/dev/null)"
      case "$answer" in *"\"version\":\"${2:0:12}\""*'"db":true'*) curl -sf -m 9 -o /dev/null "http://127.0.0.1:$1/login" && return 0 ;; esac
      sleep 1
    done
    return 1
  }

  git fetch -q origin main 2>> "$log" || { say "Could not reach GitHub. Nothing was changed."; return 1; }
  old="$(git rev-parse HEAD)"; new="$(git rev-parse FETCH_HEAD)"
  if [ "$old" = "$new" ]; then
    [ -n "$auto" ] || say "The newest code is already here (${old:0:7})."
    return 0
  fi
  if [ -n "$auto" ] && [ "$(cat "$bad" 2>/dev/null)" = "$new" ]; then return 0; fi   # this version failed before: wait for a newer one

  git checkout -q -- package-lock.json 2>/dev/null   # "npm install" typed by hand changes this file
  if ! git merge -q --ff-only "$new" >> "$log" 2>&1; then
    say "The code on this server was changed by hand, so it was not updated. Nothing was changed. See $log"; return 1
  fi
  say "New code: ${old:0:7} to ${new:0:7}. Trying it first…"

  back() {
    echo "$new" > "$bad"
    git reset -q --keep "$old" >> "$log" 2>&1 || { say "PROBLEM: the old code could not be put back. See $log"; return 1; }
    packages "$new" "$old"
  }

  if ! packages "$old" "$new"; then back; say "npm install did not work. The old code stays. The site was not touched."; return 1; fi

  # Try it on a spare port while the live site keeps running
  local tryer
  PORT="$spare" node ./bin/www >> "$log" 2>&1 & tryer=$!
  if works "$spare" "$new" 45; then kill "$tryer" 2>/dev/null; wait "$tryer" 2>/dev/null
  else
    kill "$tryer" 2>/dev/null; wait "$tryer" 2>/dev/null
    back; say "The new code does not start. The old code stays. The site was not touched."; return 1
  fi

  port="$(node -e 'require("dotenv").config({quiet:true});process.stdout.write(String(process.env.PORT||3000))')"
  pm2 restart "$name" >> "$log" 2>&1 || say "pm2 could not restart $name"
  if works "$port" "$new" 45; then rm -f "$bad"; say "DONE. The site is live with the new code (${new:0:7})."; return 0; fi

  say "The site did not open with the new code. Putting the old code back…"
  back && pm2 restart "$name" >> "$log" 2>&1
  if curl -s -m 9 --retry 30 --retry-delay 1 --retry-connrefused -o /dev/null -f "http://127.0.0.1:$port/login"; then say "The old code is live again (${old:0:7}). Please send the last lines of $log to Claude."
  else say "PROBLEM: the site does not open. Type: pm2 logs $name"; fi
  return 1
}
main "$@"; exit
