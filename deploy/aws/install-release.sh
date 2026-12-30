#!/bin/bash
# Runs ON the server as root: install-release.sh <release-id> <presigned-url>
# Unpacks one release, creates settings on first use, builds the images. Does not start anything.
set -euo pipefail
REL=$1; URL=$2; BASE=/opt/cardboard; DIR=$BASE/releases/$REL
umask 077
mkdir -p "$DIR" "$BASE/config"
curl -fsS "$URL" | tar xz -C "$DIR" --no-same-owner
if [ ! -f $BASE/config/deploy.env ]; then
  cat > $BASE/config/deploy.env <<E
TRADE_DEPLOYMENT_ID=cardboard-staging-$(openssl rand -hex 8)
PUBLIC_ORIGIN=http://localhost:3000
CARDBOARD_DISABLE_PROVIDERS=1
STOCK_EMAIL_MODE=mock
E
fi
[ -f $BASE/config/backend.env ] || echo '# No provider keys on staging.' > $BASE/config/backend.env
if [ ! -f $BASE/config/frontend.env ]; then
  printf 'CONSOLE_ADMIN_EMAIL=admin@cardboardpackage.com\nCONSOLE_ADMIN_PASSWORD=%s\n' "$(openssl rand -hex 14)" > $BASE/config/frontend.env
fi
ln -sfn $BASE/config/deploy.env "$DIR/deploy/.env"
ln -sfn $BASE/config/backend.env "$DIR/backend/.env"
ln -sfn $BASE/config/frontend.env "$DIR/frontend/.env.local"
# Files inside images must be readable by the app user (UID 10001).
chmod -R u=rwX,go=rX "$DIR"
cd "$DIR"
C="docker compose --env-file deploy/.env -f deploy/compose.single-host.yml"
$C config --quiet
$C build
ln -sfn "$DIR" $BASE/current
echo "BUILD-OK $REL"
