#!/usr/bin/env bash
# The image as deployed: start it with the example pages, then ask for each
# kind of address it answers. ci runs it with the image loaded as ghcr.io/zyx-tw/dev:ci.
set -euo pipefail
name=dev-smoke
trap 'docker logs $name; docker rm -f $name >/dev/null' EXIT
docker run -d --name $name -p 127.0.0.1:3997:8080 \
  -v "$PWD/examples:/data/pages:ro" ghcr.io/zyx-tw/dev:ci >/dev/null
base=http://127.0.0.1:3997
for i in $(seq 1 50); do curl -sf "$base/healthz" >/dev/null && break; sleep 0.2; done
probe() {
  code=$(curl -s -o /dev/null -w '%{http_code}' "$base$1")
  echo "$1 $code"
  test "$code" = "$2"
}
probe /healthz 200
probe / 200
for layout in article compare table deck canvas blank; do probe /example-$layout 200; done
probe /example-article.json 200
probe /example-article.md 200
probe /example-compare/ax3000.jpg 200
probe /example-canvas/viewer.html 200
probe /example-canvas/page.txt 404
probe /no-such-page 404
probe /example-article/..%2Fexample-compare%2Fpage.md 404
# A path that looks like another host stays on this one.
loc=$(curl -s -D- -o /dev/null --path-as-is "$base//example.com/" | tr -d '\r' | awk 'tolower($1)=="location:"{print $2}')
echo "//example.com/ -> $loc"
case "$loc" in /*) ;; *) exit 1 ;; esac
case "$loc" in //*) exit 1 ;; esac
# A page's own HTML runs from an opaque origin.
curl -sI "$base/example-canvas/viewer.html" | grep -qi '^content-security-policy: sandbox allow-scripts'
echo "viewer.html sandboxed"
# The tree is the page format.
curl -s "$base/example-article.json" | grep -q '"layout":"article"'
echo "tree ok"
# This build's own files load; the home page links one.
asset=$(curl -s "$base/" | grep -o '/_next/static/[^"]*\.js' | head -1)
probe "$asset" 200
echo smoke ok
