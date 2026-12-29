#!/bin/bash
# Runs ON the server as root, once: installs the every-minute update check. Enable it with:
#   systemctl enable --now cardboard-deploy.timer
set -euo pipefail
command -v aws >/dev/null || [ -x /snap/bin/aws ] || snap install aws-cli --classic
[ -f /opt/cardboard/config/release.env ] || printf 'BACKEND_IMAGE=deploy-api:latest\nFRONTEND_IMAGE=deploy-frontend:latest\n' > /opt/cardboard/config/release.env
cat > /etc/systemd/system/cardboard-deploy.service <<'U'
[Unit]
Description=Install the latest Cardboard Trade version
After=docker.service network-online.target
[Service]
Type=oneshot
ExecStart=/bin/bash /opt/cardboard/aws/pull-release.sh
TimeoutStartSec=900
U
cat > /etc/systemd/system/cardboard-deploy.timer <<'U'
[Unit]
Description=Check for a new Cardboard Trade version every minute
[Timer]
OnBootSec=2min
OnUnitInactiveSec=1min
[Install]
WantedBy=timers.target
U
systemctl daemon-reload
