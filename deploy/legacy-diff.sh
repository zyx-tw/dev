#!/usr/bin/env bash
# Compare every old address on two origins: status, content type (lower case), size,
# Location and a hash of the body. Prints one line per path and exits 1 when any path
# differs or either origin cannot answer it.
# Usage: OLD=<origin> NEW=<origin> deploy/legacy-diff.sh <file of paths>
set -uo pipefail
NEW=${NEW:-http://127.0.0.1:3570}
OLD=${OLD:-https://dev.zyx.tw}
one() {
  get() {
    local tmp meta
    tmp=$(mktemp)
    if ! meta=$(curl -s -o "$tmp" -w '%{http_code} %{content_type} %{size_download} loc=%header{location}' --max-time 60 "$1"); then
      rm -f "$tmp"; echo "ERROR"; return
    fi
    echo "${meta,,} $(sha1sum <"$tmp" | cut -c1-12)"
    rm -f "$tmp"
  }
  a=$(get "$OLD$1"); b=$(get "$NEW$1")
  if [ "$a" = ERROR ] || [ "$b" = ERROR ]; then echo "ERROR $1 old=[$a] new=[$b]"
  elif [ "$a" = "$b" ]; then echo "same $1 $a"
  else echo "DIFF $1 old=[$a] new=[$b]"; fi
}
export -f one; export NEW OLD
out=$(xargs -a "$1" -P 12 -I{} bash -c "one \"{}\"")
printf '%s\n' "$out"
! printf '%s\n' "$out" | grep -qE '^(DIFF|ERROR) '
