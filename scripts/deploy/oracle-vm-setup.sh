#!/usr/bin/env bash
# ==============================================================================
# Jobryt AI — Oracle Cloud Free Tier (VM.Standard.A1.Flex) 1-Command Setup
# Tuned for ARM64 (aarch64), 1 OCPU, 2 GB RAM, 50 GB Block Storage
# ==============================================================================
set -euo pipefail

echo "================================================================"
echo "  Jobryt AI — Oracle Cloud Free Tier Bootstrap (2GB RAM / 50GB)"
echo "================================================================"

# 1. Create 2 GB swapfile on the 50 GB block volume as an OOM safety net
if [ ! -f /swapfile ]; then
  echo "[1/5] Creating 2 GB swapfile on block storage..."
  sudo fallocate -l 2G /swapfile || sudo dd if=/dev/zero of=/swapfile bs=1M count=2048
  sudo chmod 600 /swapfile
  sudo mkswap /swapfile
  sudo swapon /swapfile
  if ! grep -q '^/swapfile ' /etc/fstab; then
    echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab >/dev/null
  fi
  sudo sysctl -w vm.swappiness=20 >/dev/null
  echo 'vm.swappiness=20' | sudo tee /etc/sysctl.d/99-jobryt-swap.conf >/dev/null
else
  echo "[1/5] Swapfile already configured."
fi

# 2. Ensure Docker & Docker Compose plugin are installed
if ! command -v docker >/dev/null 2>&1; then
  echo "[2/5] Installing Docker Engine (ARM64 compatible)..."
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER" || true
else
  echo "[2/5] Docker already installed: $(docker --version)"
fi

# 3. Prepare persistent data directory on the 50 GB block volume (UID 1000 = container 'node')
echo "[3/5] Preparing persistent ./data directory..."
mkdir -p ./data/tracking ./data/profiles ./data/tailored ./data/cache ./data/uploads ./data/config
sudo chown -R 1000:1000 ./data || true

# 4. Generate .env.prod with a strong random APP_ACCESS_KEY if missing
if [ ! -f .env.prod ]; then
  echo "[4/5] Generating .env.prod with a cryptographically random APP_ACCESS_KEY..."
  cp .env.prod.example .env.prod
  RAND_KEY=$(openssl rand -base64 24 | tr -dc 'A-Za-z0-9' | head -c 28)
  sed -i "s|^APP_ACCESS_KEY=.*|APP_ACCESS_KEY=${RAND_KEY}|" .env.prod
  chmod 600 .env.prod
  echo ""
  echo "  IMPORTANT — Save your generated Jobryt Cloud login password:"
  echo "    Username : admin"
  echo "    Password : ${RAND_KEY}"
  echo "  (Stored safely in .env.prod with chmod 600)"
  echo ""
else
  echo "[4/5] Using existing .env.prod."
fi

# 5. Open OCI Ubuntu iptables rules for HTTP/HTTPS if running with Caddy (--https)
if [ "${1:-}" = "--https" ]; then
  echo "[5/5] Opening ports 80 & 443 and launching with automatic HTTPS (Caddy)..."
  sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT 2>/dev/null || true
  sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT 2>/dev/null || true
  sudo netfilter-persistent save 2>/dev/null || true
  sudo docker compose -f docker-compose.prod.yml --env-file .env.prod --profile https up -d --build
else
  echo "[5/5] Building and launching Jobryt AI production container..."
  sudo docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
fi

echo ""
echo "Jobryt AI is starting! Check health in ~15 seconds:"
echo "  curl -fsS http://127.0.0.1:3000/api/health"
echo "  docker compose -f docker-compose.prod.yml logs -f web"
