#!/usr/bin/env bash
# Install the nightly perf timer and service into the systemd user manager and enable the timer. Copies rather than
# links, so a worktree that goes away leaves nothing dangling; run it again after changing the units.
set -euo pipefail
dir="$(cd "$(dirname "$0")/../systemd" && pwd)"
dest="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
mkdir -p "$dest"
install -m 644 "$dir/ue-perf-nightly.service" "$dir/ue-perf-nightly.timer" "$dest/"
systemctl --user daemon-reload
systemctl --user enable --now ue-perf-nightly.timer
systemctl --user list-timers ue-perf-nightly.timer
