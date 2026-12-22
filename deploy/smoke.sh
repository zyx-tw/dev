#!/usr/bin/env bash
# The image as deployed: start it with the example pages, then ask for each
# kind of address it answers. ci runs it with the image loaded as ghcr.io/zyx-tw/dev:ci.
set -euo pipefail
name=dev-smoke
token=smoke-$RANDOM$RANDOM
pages=$(mktemp -d)
cp -r examples/. "$pages"
chmod -R a+rwX "$pages"
# The container writes as uid 1000, so it also deletes what it wrote.
# Cleanup touches only the container this run started, by its id.
id=
trap '[ -n "$id" ] && { docker logs $id; docker exec $id sh -c "rm -rf /data/pages/*"; docker rm -f $id >/dev/null; }; rm -rf "$pages"' EXIT
id=$(docker run -d --name $name -p 127.0.0.1:3997:8080 -e DEV_TOKEN=$token \
  -v "$pages:/data/pages" ghcr.io/zyx-tw/dev:ci)
base=http://127.0.0.1:3997
for i in $(seq 1 50); do curl -sf "$base/healthz" >/dev/null && break; sleep 0.2; done
probe() {
  code=$(curl -s -o /dev/null -w '%{http_code}' "$base$1")
  echo "$1 $code"
  test "$code" = "$2"
}
probe /healthz 200
probe / 200
for layout in article compare table deck canvas blank edges; do probe /example-$layout 200; done
probe "/example-edges?b=goal" 200
probe /example-edges.md 200
curl -s "$base/example-edges.json" | grep -q '"edges"'
# An open page asks with the tag it has; nothing changed is a 304.
tag=$(curl -sI "$base/example-edges.json" | tr -d '\r' | awk 'tolower($1)=="etag:"{sub(/^[^ ]+ /,""); print}')
code=$(curl -s -o /dev/null -w '%{http_code}' -H "if-none-match: $tag" "$base/example-edges.json")
echo "etag $tag -> $code"
test "$code" = 304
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

# The MCP tools: only with the token, and a written page shows at once.
rpc() {
  curl -s -X POST "$base/mcp" -H "content-type: application/json" -H "accept: application/json, text/event-stream" "$@"
}
call='{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list","arguments":{}}}'
code=$(rpc -o /dev/null -w '%{http_code}' -d "$call")
echo "/mcp without token $code"
test "$code" = 401
code=$(rpc -o /dev/null -w '%{http_code}' -H "authorization: Bearer wrong" -d "$call")
echo "/mcp with a wrong token $code"
test "$code" = 401
out=$(rpc -H "authorization: Bearer $token" -d "$call")
grep -qF 'example-article' <<<"$out"
echo "/mcp list ok"
write='{"jsonrpc":"2.0","id":2,"method":"tools/call","params":{"name":"write","arguments":{"id":"smoke-page","source":"---\nv: 1\nlayout: article\ntitle: Smoke\n---\nHello."}}}'
out=$(rpc -H "authorization: Bearer $token" -d "$write")
grep -qF '\"problems\": []' <<<"$out"
probe /smoke-page 200
curl -s "$base/smoke-page.json" | grep -q '"title":"Smoke"'
echo "/mcp write ok"
# A page written as its tree, then one block and one edge changed by edit.
tree='{"jsonrpc":"2.0","id":5,"method":"tools/call","params":{"name":"write","arguments":{"id":"smoke-tree","page":{"v":1,"title":"Tree","blocks":[{"id":"a","type":"text","md":"A"},{"id":"b","type":"text","md":"B"}],"edges":[{"from":"a","to":"b"}]}}}}'
out=$(rpc -H "authorization: Bearer $token" -d "$tree")
grep -qF '\"problems\": []' <<<"$out" || { echo "$out"; exit 1; }
edit='{"jsonrpc":"2.0","id":6,"method":"tools/call","params":{"name":"edit","arguments":{"id":"smoke-tree","set":[{"id":"c","type":"button","label":"Go","href":"/smoke-page"}],"link":[{"from":"b","to":"c"}],"unlink":[{"from":"a","to":"b"}]}}}'
out=$(rpc -H "authorization: Bearer $token" -d "$edit")
grep -qF '\"problems\": []' <<<"$out" || { echo "$out"; exit 1; }
curl -s "$base/smoke-tree.json" | grep -q '"edges":\[{"from":"b","to":"c"}\]'
probe /smoke-tree 200
echo "/mcp write page and edit ok"
# An edge to nothing is a problem the writer is told about.
out=$(rpc -H "authorization: Bearer $token" -d '{"jsonrpc":"2.0","id":7,"method":"tools/call","params":{"name":"edit","arguments":{"id":"smoke-tree","link":[{"from":"a","to":"nope"}]}}}')
grep -q 'not a block on this page' <<<"$out"
echo "bad edge reported"
# An HTML file with a theme of its own is reported; one on the kit is not.
out=$(rpc -H "authorization: Bearer $token" -d '{"jsonrpc":"2.0","id":8,"method":"tools/call","params":{"name":"put","arguments":{"id":"smoke-tree","files":[{"name":"own.html","content":"<style>body{color:#123456;font-size:14px}</style>"}]}}}')
grep -q 'does not load the ui.zyx.tw kit' <<<"$out" && grep -q 'sets its own colors or sizes' <<<"$out"
out=$(rpc -H "authorization: Bearer $token" -d '{"jsonrpc":"2.0","id":9,"method":"tools/call","params":{"name":"put","arguments":{"id":"smoke-tree","files":[{"name":"kit.html","content":"<link rel=\"stylesheet\" href=\"https://ui.zyx.tw/kit/v1.css\"><script src=\"https://ui.zyx.tw/kit/v1.js\"></script>"}]}}}')
grep -qF '\"problems\": []' <<<"$out" || { echo "$out"; exit 1; }
rpc -H "authorization: Bearer $token" -d '{"jsonrpc":"2.0","id":10,"method":"tools/call","params":{"name":"put","arguments":{"id":"smoke-tree","files":[{"name":"data.json","content":"{}"}]}}}' >/dev/null
curl -sI "$base/smoke-tree/data.json" | grep -qi '^access-control-allow-origin: \*'
echo "data.json readable by the page's own HTML"
echo "html kit check ok"
# An open page asks whether its HTML changed: a 304 until a put replaces it.
etag=$(curl -sI "$base/smoke-tree/kit.html" | tr -d '\r' | awk -F': ' 'tolower($1)=="etag"{print $2}')
[ -n "$etag" ] && [ "$(curl -s -o /dev/null -w '%{http_code}' -H "if-none-match: $etag" "$base/smoke-tree/kit.html")" = 304 ]
echo "file etag ok"
# What the tools refuse. Each refusal is a tool error and writes nothing.
refused() {
  out=$(rpc -H "authorization: Bearer $token" -d "{\"jsonrpc\":\"2.0\",\"id\":3,\"method\":\"tools/call\",\"params\":{\"name\":\"$1\",\"arguments\":$2}}")
  grep -q '"isError":true' <<<"$out" || { echo "$1 $2 was not refused: $out"; exit 1; }
  echo "$1 refused: $3"
}
refused put '{"id":"smoke-page","files":[{"name":"bad.png","content":"no!","base64":true}]}' "bad base64"
probe /smoke-page/bad.png 404
# A large binary file goes in as base64 and comes back byte for byte.
big=$(mktemp)
head -c 5000000 /dev/urandom >"$big"
printf '{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"put","arguments":{"id":"smoke-page","files":[{"name":"big.mp4","base64":true,"content":"%s"}]}}}' "$(base64 -w0 "$big")" >"$big.json"
rpc -H "authorization: Bearer $token" --data-binary "@$big.json" | grep -q '"bytes\\": 5000000'
cmp "$big" <(curl -s "$base/smoke-page/big.mp4")
rm -f "$big" "$big.json"
echo "put of 5 MB base64 ok"
refused put '{"id":"smoke-page","files":[{"name":"page.json","content":"{}"}]}' "page.json"
refused write '{"id":"mcp","source":"x"}' "id mcp"
refused write "{\"id\":\"$(printf 'a%.0s' $(seq 65))\",\"source\":\"x\"}" "a 65 character id"
# A symlink in the page directory is never followed.
docker exec $id sh -c "ln -s /etc /data/pages/escape && ln -s /etc/hostname /data/pages/example-article/leak.json"
refused write '{"id":"escape","source":"x"}' "a symlinked page directory"
refused put '{"id":"escape","files":[{"name":"x.json","content":"{}"}]}' "put into it"
probe /escape 404
probe /example-article/leak.json 404
docker exec $id test ! -e /etc/page.md
echo smoke ok
