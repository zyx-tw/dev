#!/usr/bin/env bash
# Compare every old address on two origins: status, content type (lower case), size and a hash of the body.
# Usage: OLD=<origin> NEW=<origin> deploy/legacy-diff.sh <file of paths>. Prints one line per path.
set -uo pipefail
NEW=${NEW:-http://127.0.0.1:3570}
OLD=${OLD:-https://dev.zyx.tw}
one() {
  get() {
    local tmp; tmp=$(mktemp)
    local meta; meta=$(curl -s -o "$tmp" -w "%{http_code} %{content_type} %{size_download}" --max-time 60 "$1")
    echo "${meta,,} $(sha1sum <"$tmp" | cut -c1-12)"; rm -f "$tmp"
  }
  a=$(get "$OLD$1"); b=$(get "$NEW$1")
  [ "$a" = "$b" ] && echo "same $1 $a" || echo "DIFF $1 old=[$a] new=[$b]"
}
export -f one; export NEW OLD
xargs -a "$1" -P 12 -I{} bash -c "one \"{}\""
