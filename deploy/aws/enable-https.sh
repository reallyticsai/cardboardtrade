#!/bin/bash
# Runs ON the server as root: enable-https.sh <main-host> [other-host...]
# Serves the app on every host given. <main-host> is the official address the app uses. DNS must already point here.
set -euo pipefail
CFG=/opt/cardboard/config; AWS=/opt/cardboard/aws; HOST=$1
exec 9> /run/cardboard-deploy.lock; flock -w 600 9   # never at the same time as an automatic update
SITES=$(printf '%s, ' "$@"); SITES=${SITES%, }
docker run --rm -e SITE_ADDRESS="$SITES" -v $AWS/Caddyfile:/etc/caddy/Caddyfile:ro caddy:2 caddy validate --config /etc/caddy/Caddyfile >/dev/null 2>&1 \
  || { echo "Caddyfile is not valid. Nothing changed."; exit 1; }
echo tcp_bbr > /etc/modules-load.d/bbr.conf && modprobe tcp_bbr
echo 'net.ipv4.tcp_allowed_congestion_control = reno cubic bbr' > /etc/sysctl.d/61-bbr.conf && sysctl -q -p /etc/sysctl.d/61-bbr.conf
install -d -m 0755 $CFG/gate
for f in Caddyfile site.env deploy.env; do [ ! -f $CFG/$f ] || cp -p $CFG/$f $CFG/$f.bak; done
cat $AWS/Caddyfile > $CFG/Caddyfile && chmod 0644 $CFG/Caddyfile
echo "SITE_ADDRESS=$SITES" > $CFG/site.env
sed -i "s#^PUBLIC_ORIGIN=.*#PUBLIC_ORIGIN=https://$HOST#" $CFG/deploy.env
cd /opt/cardboard/current
C="docker compose --env-file deploy/.env --env-file $CFG/release.env -f deploy/compose.single-host.yml -f $AWS/compose.https.yml -f $AWS/compose.release.yml"
$C stop frontend api trade-worker   # the start-up database check needs the app stopped
$C up -d --no-build
$C up -d --no-build --no-deps --force-recreate https
