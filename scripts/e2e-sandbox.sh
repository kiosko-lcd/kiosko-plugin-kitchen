#!/usr/bin/env bash
# End to end, with your real agent sessions, read only: a sandboxed Kiosko
# (docs/sandbox.md of Kiosko) with a virtual 1920×462 bar showing the kitchen
# and the rush every 3 minutes for 40 s, and a 320×240 screen. The agents
# plugin reads the hook's folder and Claude Code's folders by absolute path (the sandbox has a home
# of its own), with `reap` off, so nothing is written there.
#
# For [minutes] (default 8): frames every 20 s, the memory (RSS) of Kiosko and
# of the kitchen's own process (it runs isolated) and the CPU time each used,
# in $E2E_OUT (or a new folder). They hold your real project names: keep
# them private.
#
#   systemd-run --user --scope -q -p MemoryMax=4G -p MemorySwapMax=0 \
#     scripts/e2e-sandbox.sh <kiosko checkout> <port> [agents checkout] [minutes]
set -euo pipefail
[ $# -ge 2 ] || { sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'; exit 2; }
kiosko="$(cd "$1" && pwd)"; port="$2"
plugin="$(cd "$(dirname "$0")/.." && pwd)"
agents="$(cd "${3:-$plugin/../kiosko-plugin-agents}" && pwd)"
minutes="${4:-8}"
home="$HOME"
out="${E2E_OUT:-$(mktemp -d "${TMPDIR:-/tmp}/kitchen-e2e-out-XXXXXX")}"; mkdir -p "$out"
cli=(node --conditions=source "$kiosko/packages/server/src/cli.ts")
dir="$(mktemp -d "${TMPDIR:-/tmp}/kitchen-e2e-XXXXXX")"
KIOSKO_SANDBOX="$dir" "${cli[@]}" plugins link "$plugin" >/dev/null
KIOSKO_SANDBOX="$dir" "${cli[@]}" plugins link "$agents" >/dev/null
page() { echo "{ \"id\": \"k\", \"name\": \"Kitchen\", \"enabled\": true, \"grid\": { \"cols\": 1, \"rows\": 1, \"gap\": 0, \"padding\": 0 }, \"tiles\": [{ \"id\": \"t1\", \"x\": 0, \"y\": 0, \"w\": 1, \"h\": 1, \"chrome\": \"bare\", \"widgets\": [{ \"id\": \"kitchen\", \"type\": \"kitchen/kitchen\", \"options\": {} }] }] }"; }
cat > "$dir/config.json" <<EOF
{
  "version": 1, "locale": "es", "theme": "midnight",
  "sources": {
    "agents/sessions": { "dir": "$home/.aimonitor/sessions", "reap": false, "zombieMs": 900000, "claudeDirs": ["$home/.claude-personal", "$home/.claude"] }
  },
  "screens": [
    { "id": "bar", "name": "Bar", "enabled": true, "width": 1920, "height": 462, "device": { "driver": "virtual" }, "maxFps": 6,
      "pixelShift": { "enabled": false, "amplitude": 0, "periodMs": 480000 },
      "interludes": [{ "id": "rush", "type": "kitchen/rush", "enabled": true, "everyMs": 180000, "maxSeconds": 40, "options": { "showEmpty": true } }],
      "pages": [$(page)] },
    { "id": "small", "name": "Small", "enabled": true, "width": 320, "height": 240, "device": { "driver": "virtual" }, "maxFps": 6,
      "pixelShift": { "enabled": false, "amplitude": 0, "periodMs": 480000 }, "pages": [$(page)] }
  ]
}
EOF

tree() { local p; echo "$1"; for p in $(pgrep -P "$1" || true); do tree "$p"; done; }
ticks() { awk '{ print $14 + $15 }' "/proc/$1/stat" 2>/dev/null || echo 0; }
snap() { local p; for p in $(tree "$1"); do printf '%s %s %s %s\n' "$p" "$(awk '/^VmRSS/ { print $2 }' "/proc/$p/status" 2>/dev/null || echo 0)" "$(ticks "$p")" "$(tr '\0' ' ' < "/proc/$p/cmdline" 2>/dev/null | cut -c1-160)"; done; }

/datos/tmp/kiosko-sandbox.sh "$kiosko" "$port" "$dir" -- --config "$dir/config.json" > "$out/kiosko.log" 2>&1 &
pid=$!
for _ in $(seq 90); do curl -fsS "http://127.0.0.1:$port/api/version" >/dev/null 2>&1 && break; sleep 1; done
echo "sandbox $dir (Kiosko pid $pid), out $out"
sleep 30
snap "$pid" > "$out/start.txt"
t0=$(date +%s)
end=$(( t0 + minutes * 60 ))
n=0; peakk=0; peakall=0
while [ "$(date +%s)" -lt "$end" ]; do
  n=$((n + 1))
  curl -fsS "http://127.0.0.1:$port/api/screens/bar/frame.png" -o "$out/bar-$n.png" || true
  curl -fsS "http://127.0.0.1:$port/api/screens/small/frame.png" -o "$out/small-$n.png" || true
  snap "$pid" > "$out/rss-$n.txt"
  kb=$( (grep -- '--permission' "$out/rss-$n.txt" || true) | (grep -i kitchen || true) | awk '{ print $2 }' | sort -n | tail -1)
  [ -n "$kb" ] && [ "$kb" -gt "$peakk" ] && peakk=$kb
  all=$(awk '{ s += $2 } END { print s + 0 }' "$out/rss-$n.txt")
  [ "$all" -gt "$peakall" ] && peakall=$all
  sleep 20
done
snap "$pid" > "$out/end.txt"
secs=$(( $(date +%s) - t0 ))
hz=$(getconf CLK_TCK)
cpu() { # $1 pattern: CPU % of a core over the window, for the processes matching
  join <(grep -- "$1" "$out/start.txt" | awk '{ print $1, $3 }' | sort) <(grep -- "$1" "$out/end.txt" | awk '{ print $1, $3 }' | sort) | awk -v s="$secs" -v hz="$hz" '{ d += $3 - $2 } END { printf "%.1f", 100 * d / hz / s }'
}
{
  echo "window: ${secs}s, $n frames of each screen"
  echo "Kiosko, all its processes: peak $((peakall / 1024)) MB"
  echo "kitchen's own process: peak $((peakk / 1024)) MB, CPU $(cpu 'kitchen') % of a core"
  echo "Kiosko's main process: CPU $(cpu 'cli.ts start') % of a core"
} | tee "$out/summary.txt"
curl -fsS "http://127.0.0.1:$port/api/state" -o "$out/state.json" || true
kill "$pid"; wait "$pid" 2>/dev/null || true
sleep 3
rm -rf "$dir"
