#!/bin/sh
# Build herdr-idle and start it as a systemd user service: after the timeout without input the screensaver
# mod opens, any input closes it again. Needs gcc, wayland-scanner, libwayland, wayland-protocols.
# usage: herdr-app/idle/install.sh [SECONDS]   (SECONDS: set the timeout; default 300 on first install)
# Change it later, or switch the screensaver on/off, in the palette: "Screensaver: settings".
# remove: systemctl --user disable --now herdr-idle
set -eu
here=$(cd "$(dirname "$0")" && pwd)
xml=/usr/share/wayland-protocols/staging/ext-idle-notify/ext-idle-notify-v1.xml
bin=${HERDR_IDLE_BIN:-$HOME/.local/bin}
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
wayland-scanner client-header "$xml" "$tmp/ext-idle-notify-v1-client-protocol.h"
wayland-scanner private-code "$xml" "$tmp/ext-idle-notify-v1-protocol.c"
mkdir -p "$bin"
# shellcheck disable=SC2046
gcc -O2 -Wall -I"$tmp" -o "$tmp/herdr-idle" "$here/herdr-idle.c" "$tmp/ext-idle-notify-v1-protocol.c" $(pkg-config --cflags --libs wayland-client)
mv "$tmp/herdr-idle" "$bin/herdr-idle"   # replaces a running copy safely
cp "$here/herdr-idle-run" "$bin/herdr-idle-run"
conf=${HERDR_APP_HOME:-$HOME/.config/herdr-app}/data/screensaver/seconds
mkdir -p "$(dirname "$conf")"
if [ -n "${1:-}" ]; then echo "$1" > "$conf"; elif [ ! -s "$conf" ]; then echo 300 > "$conf"; fi
unit=$HOME/.config/systemd/user/herdr-idle.service
mkdir -p "$(dirname "$unit")"
cat > "$unit" <<UNIT
[Unit]
Description=Open the herdr-app screensaver after a pause without input
PartOf=graphical-session.target
After=graphical-session.target

[Service]
Environment=PATH=$bin:/usr/local/bin:/usr/bin
ExecStart=$bin/herdr-idle-run
Restart=on-failure
RestartSec=5

[Install]
WantedBy=graphical-session.target
UNIT
systemctl --user daemon-reload
systemctl --user enable herdr-idle
systemctl --user restart herdr-idle
echo "ok. Screensaver after $(cat "$conf") s idle. Settings: palette > Screensaver: settings"
