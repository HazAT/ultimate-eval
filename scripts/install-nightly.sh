#!/usr/bin/env bash
# Link the nightly perf timer and service into the systemd user manager and enable the timer.
set -euo pipefail
dir="$(cd "$(dirname "$0")/../systemd" && pwd)"
systemctl --user link "$dir/ue-perf-nightly.service" "$dir/ue-perf-nightly.timer"
systemctl --user daemon-reload
systemctl --user enable --now ue-perf-nightly.timer
systemctl --user list-timers ue-perf-nightly.timer
