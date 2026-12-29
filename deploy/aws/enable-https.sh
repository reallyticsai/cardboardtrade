#!/bin/bash
# Runs ON the server as root: enable-https.sh <host-name>
# Serves the app at https://<host-name>. DNS must already point here.
set -euo pipefail
CFG=/opt/cardboard/config; HOST=$1
echo tcp_bbr > /etc/modules-load.d/bbr.conf && modprobe tcp_bbr
echo 'net.ipv4.tcp_allowed_congestion_control = reno cubic bbr' > /etc/sysctl.d/61-bbr.conf && sysctl -q -p /etc/sysctl.d/61-bbr.conf
install -d -m 0755 $CFG/gate
cat /opt/cardboard/aws/Caddyfile > $CFG/Caddyfile && chmod 0644 $CFG/Caddyfile
echo "SITE_ADDRESS=$HOST" > $CFG/site.env
sed -i "s#^PUBLIC_ORIGIN=.*#PUBLIC_ORIGIN=https://$HOST#" $CFG/deploy.env
cd /opt/cardboard/current
C="docker compose --env-file deploy/.env --env-file $CFG/release.env -f deploy/compose.single-host.yml -f /opt/cardboard/aws/compose.https.yml -f /opt/cardboard/aws/compose.release.yml"
$C up -d --no-build
$C up -d --no-build --no-deps --force-recreate https
