#!/usr/bin/env bash
# Compare every old address: direct to the old site and through this app.
# Usage: deploy/legacy-diff.sh <file of paths>. Prints lines that differ in status, content type or size.
set -uo pipefail
NEW=${NEW:-http://127.0.0.1:3570}
OLD=${OLD:-https://dev.zyx.tw}
one() {
  a=$(curl -s -o /dev/null -w "%{http_code} %{content_type} %{size_download}" --max-time 60 "$OLD$1")
  b=$(curl -s -o /dev/null -w "%{http_code} %{content_type} %{size_download}" --max-time 60 "$NEW$1")
  [ "$a" = "$b" ] && echo "same $1 $a" || echo "DIFF $1 old=[$a] new=[$b]"
}
export -f one; export NEW OLD
xargs -a "$1" -P 12 -I{} bash -c "one \"{}\""
