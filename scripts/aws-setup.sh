#!/usr/bin/env bash
# Once on the AWS server:
#   bash scripts/aws-setup.sh        update by itself every day at 1:30 pm and 2 am (India), and the command "update"
#   bash scripts/aws-setup.sh key    let this server read the code when it is private on GitHub
#   bash scripts/aws-setup.sh off    no more updates by itself (the command "update" stays)
set -eu
app="$(cd "$(dirname "$(readlink -f "$0")")/.." && pwd)"
name="${TT_PM2_NAME:-TTtimbertrader}"
unit=/etc/systemd/system/tt-update

if [ "${1:-}" = off ]; then
  sudo systemctl disable --now tt-update.timer
  echo "Updates by itself are off. Type  update  when you want new code."; exit 0
fi

if [ "${1:-}" = key ]; then
  key="$HOME/.ssh/tt_github"
  mkdir -p "$HOME/.ssh"; chmod 700 "$HOME/.ssh"
  [ -f "$key" ] || ssh-keygen -q -t ed25519 -N '' -C 'TT server (read only)' -f "$key"
  ssh="ssh -i $key -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new"
  path="$(git -C "$app" remote get-url origin | sed -E 's#^(https://([^@/]*@)?github\.com/|git@github\.com:)##; s#(\.git)?$#.git#')"
  if GIT_SSH_COMMAND="$ssh" git ls-remote "git@github.com:$path" main > /dev/null 2>&1; then
    git -C "$app" config core.sshCommand "$ssh"
    git -C "$app" remote set-url origin "git@github.com:$path"
    echo "DONE. This server now reads the code with its own key. You can make the code private on GitHub."
  else
    echo "1. On GitHub open:  github.com/${path%.git}  >  Settings  >  Deploy keys  >  Add deploy key"
    echo "2. Title: AWS.   Key: copy this whole line:"
    echo; cat "$key.pub"; echo
    echo "3. Do NOT tick 'Allow write access'. Press Add key."
    echo "4. Then run this again:  bash scripts/aws-setup.sh key"
  fi
  exit 0
fi

for p in node npm pm2 git curl systemctl; do command -v "$p" > /dev/null || { echo "$p was not found. Please send this line to Claude."; exit 1; }; done
pm2 describe "$name" > /dev/null 2>&1 || { echo "pm2 does not know $name for the user $(whoami). Please send this line to Claude."; exit 1; }
[ -d "$app/.git" ] || { echo "$app is not a git folder."; exit 1; }
path="$(dirname "$(command -v node)"):$(dirname "$(command -v pm2)"):/usr/local/bin:/usr/bin:/bin"

sudo tee "$unit.service" > /dev/null <<U
[Unit]
Description=TT website: newest code from GitHub
Wants=network-online.target
After=network-online.target

[Service]
Type=oneshot
User=$(whoami)
Environment="HOME=$HOME" "PATH=$path" "PM2_HOME=${PM2_HOME:-$HOME/.pm2}" "TT_PM2_NAME=$name"
WorkingDirectory=$app
ExecStart=/usr/bin/env bash "$app/scripts/aws-update.sh" --auto
KillMode=process
TimeoutStartSec=20min
U
# 1:30 pm in India = 08:00 UTC, 2:00 am in India = 20:30 UTC, whatever clock this server uses
sudo tee "$unit.timer" > /dev/null <<U
[Unit]
Description=TT website: look for new code at 1:30 pm and 2 am (India)

[Timer]
OnCalendar=*-*-* 08:00:00 UTC
OnCalendar=*-*-* 20:30:00 UTC

[Install]
WantedBy=timers.target
U
printf '#!/usr/bin/env bash\nexport TT_PM2_NAME=%q\nexec bash %q "$@"\n' "$name" "$app/scripts/aws-update.sh" | sudo tee /usr/local/bin/update > /dev/null
sudo chmod 755 /usr/local/bin/update
sudo systemctl daemon-reload
sudo systemctl enable --now tt-update.timer
pm2 save > /dev/null 2>&1 || true
echo "DONE. New code comes by itself every day at 1:30 pm and 2 am (India)."
echo "To bring it now, type:  update"
echo "To see what happened:   tail ~/tt-update.log"
systemctl list-timers tt-update.timer --no-pager 2>/dev/null | head -2 || true
