#!/bin/bash
# Runs ON the server every minute (cardboard-deploy.timer). Installs the version GitHub Actions published.
# If the new version is not healthy, it goes back to the previous images. The database is never rolled back:
# the migrate step keeps a verified backup next to trade.db.
set -euo pipefail
export AWS_REGION=ap-southeast-2 AWS_DEFAULT_REGION=ap-southeast-2 PATH=$PATH:/snap/bin
ACCOUNT=552883520430; REG=$ACCOUNT.dkr.ecr.$AWS_REGION.amazonaws.com
BASE=/opt/cardboard; CFG=$BASE/config; STATUS=$CFG/gate/release.txt
exec 9> /run/cardboard-deploy.lock; flock -n 9 || exit 0

SHA=$(aws s3 cp "s3://cardboard-staging-releases-$ACCOUNT/deploy/current" - 2>/dev/null | head -c 41) || exit 0
[[ $SHA =~ ^[0-9a-f]{40}$ ]] || exit 0
[ "$(cat $BASE/last-attempt 2>/dev/null || true)" != "$SHA" ] || exit 0

exec >> $BASE/deploy.log 2>&1
echo "== $(date -u +%FT%TZ) $SHA"
report() { printf '%s %s %s\n' "$SHA" "$1" "$(date -u +%FT%TZ)" > $STATUS; chmod 644 $STATUS; echo "result: $1"; }
compose() { ( cd $BASE/current && docker compose --env-file deploy/.env --env-file $CFG/release.env \
  -f deploy/compose.single-host.yml -f $BASE/aws/compose.https.yml -f $BASE/aws/compose.release.yml "$@" ); }
use() { printf 'BACKEND_IMAGE=%s\nFRONTEND_IMAGE=%s\n' "$1" "$2" > $CFG/release.env; }
start() {
  # The database upgrade needs the app stopped.
  compose stop frontend api trade-worker && compose up -d --no-build || return 1
  for _ in $(seq 1 30); do
    if compose exec -T api python -c "import urllib.request as u; u.urlopen('http://127.0.0.1:8000/readyz', timeout=4)" 2>/dev/null \
      && curl -fsS -m 5 -o /dev/null http://127.0.0.1:3000/login \
      && [ -n "$(compose ps -q --status running trade-worker)" ]; then return 0; fi
    sleep 3
  done
  compose ps -a; compose logs --no-color --tail 30 migrate api trade-worker frontend; return 1
}

# Download first, while the old version keeps running. A failed download is retried next minute.
aws ecr get-login-password | docker login --username AWS --password-stdin $REG >/dev/null 2>&1
docker pull -q "$REG/cardboard-backend:$SHA"; docker pull -q "$REG/cardboard-frontend:$SHA"
echo "$SHA" > $BASE/last-attempt
. $CFG/release.env; OLD_B=$BACKEND_IMAGE; OLD_F=$FRONTEND_IMAGE
use "$REG/cardboard-backend:$SHA" "$REG/cardboard-frontend:$SHA"
if start; then
  report ok
  # Keep only the running and the previous version on disk.
  docker images --format '{{.Repository}}:{{.Tag}}' | grep "^$REG/" | grep -vxF -e "$REG/cardboard-backend:$SHA" -e "$REG/cardboard-frontend:$SHA" -e "$OLD_B" -e "$OLD_F" | xargs -r docker rmi || true
else
  echo "going back to $OLD_B"; use "$OLD_B" "$OLD_F"
  if start; then report failed; else report "failed-and-rollback-unhealthy"; fi
fi
