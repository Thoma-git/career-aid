#!/usr/bin/env bash
# Spike S1: idle memory of an Electron app after N minutes, with smem (PSS, USS, RSS of the
# whole process tree). Usage:
#   ./measure.sh <label> <minutes> <command> [args…]
# Leave the window alone while it runs. The report goes to results/memory-<label>.txt.
set -euo pipefail

label=$1 minutes=$2
shift 2
out="$(dirname "$0")/results/memory-$label.txt"
mkdir -p "$(dirname "$out")"

"$@" >/dev/null 2>&1 &
root=$!
trap 'kill "$root" 2>/dev/null || true' EXIT
echo "Started $label (pid $root). Measuring in $minutes min; don't touch the window."
sleep "$((minutes * 60))"

# The root and every descendant (renderer, GPU, utility and zygote processes).
pids=$root
frontier=$root
while [ -n "$frontier" ]; do
  frontier=$(ps -o pid= --ppid "$(echo "$frontier" | tr ' \n' ',,' | sed 's/,*$//')" | xargs || true)
  [ -n "$frontier" ] && pids="$pids $frontier"
done

{
  echo "# $label — idle $minutes min — $(date -Iseconds)"
  echo "# command: $*"
  smem -c "pid uss pss rss" -k | awk -v list=" $pids " 'NR == 1 || index(list, " " $1 " ")' |
    while read -r pid rest; do
      kind=$(ps -o args= -p "$pid" 2>/dev/null | grep -o -- '--type=[a-z-]*' | head -1 || true)
      [ "$pid" = PID ] && kind=TYPE
      [ "$pid" = "$root" ] && kind=main
      printf '%-9s %-40s %s\n' "$pid" "$rest" "${kind:-other}"
    done
  echo
  smem -c "pid uss pss rss" | awk -v list=" $pids " 'index(list, " " $1 " ") { u += $2; p += $3; r += $4; n++ }
    END { printf "TOTAL %d processes: USS %.0f MiB, PSS %.0f MiB, RSS %.0f MiB\n", n, u/1024, p/1024, r/1024 }'
} | tee "$out"
