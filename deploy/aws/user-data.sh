#!/bin/bash
# First-boot setup for the single-host staging server. Installs Docker and adds swap.
set -euxo pipefail
fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab
echo 'vm.swappiness=10' > /etc/sysctl.d/60-swap.conf && sysctl --system
mkdir -p /etc/docker
echo '{"log-driver":"json-file","log-opts":{"max-size":"10m","max-file":"3"}}' > /etc/docker/daemon.json
export DEBIAN_FRONTEND=noninteractive
apt-get update
apt-get install -y docker.io docker-compose-v2 docker-buildx sqlite3 unattended-upgrades
systemctl enable --now docker
install -d -m 0755 /opt/cardboard
touch /opt/cardboard/bootstrap-done
