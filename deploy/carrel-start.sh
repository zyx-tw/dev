#!/bin/sh
# carrel-deployd (from land) runs this from the release directory on every
# deploy and rollback. It points the Compose stack in /opt/dev at the image
# in VERSION, reports ready once legacy and web are healthy, then follows the web logs.
# The unit needs Type=notify and NotifyAccess=all.
set -eu

version=$(cat VERSION)
# The tag is pinned in .env on every deploy and rollback, so never fall back to main.
case "$version" in
  "" | *[!A-Za-z0-9._-]*) echo "VERSION is not a tag: $version" >&2; exit 1 ;;
esac
# The release carries the stack's compose.yaml, so the repo is its source.
if [ -f compose.yaml ]; then
  cp compose.yaml /opt/dev/compose.yaml.new
  mv /opt/dev/compose.yaml.new /opt/dev/compose.yaml
fi
cd /opt/dev

tmp=$(mktemp .env.XXXXXX)
# grep exits 1 when DEV_VERSION is the only line; any other failure, such as an
# unreadable .env, stops here so .env is never replaced by a partial copy.
grep -v '^DEV_VERSION=' .env >"$tmp" || [ $? -eq 1 ]
printf 'DEV_VERSION=%s\n' "$version" >>"$tmp"
chmod --reference=.env "$tmp"
mv "$tmp" .env

# Another stack on the VM may pull at the same moment, and containerd then
# fails a commit now and then; a second try gets it.
for try in 1 2 3; do
  docker compose pull --quiet web && break
  [ "$try" = 3 ] && exit 1
  sleep 2
done
# legacy serves the old site's files. Compose does not notice a change to its
# inline config, so it is recreated on every deploy; it refuses to start
# without ./data/legacy, and --wait fails the deploy if it is not healthy.
docker compose up -d --wait --force-recreate legacy
docker compose up -d --wait web
systemd-notify --ready
exec docker compose logs -f --since 1s web
