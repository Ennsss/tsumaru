#!/usr/bin/env bash
set -Eeuo pipefail

APP_DIR="${APP_DIR:-/opt/tsumaru}"
REPO_URL="${REPO_URL:-https://github.com/Ennsss/tsumaru.git}"
DEPLOY_BRANCH="${DEPLOY_BRANCH:-master}"
OWNER_USER="${SUDO_USER:-$(id -un)}"

if ! grep -qi ubuntu /etc/os-release; then
  echo "This bootstrap script supports Ubuntu only." >&2
  exit 1
fi

sudo apt-get update
sudo apt-get install -y ca-certificates curl git ufw
sudo install -m 0755 -d /etc/apt/keyrings
sudo curl -fsSL https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc
sudo chmod a+r /etc/apt/keyrings/docker.asc

. /etc/os-release
ARCH="$(dpkg --print-architecture)"
echo "deb [arch=${ARCH} signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu ${VERSION_CODENAME} stable" \
  | sudo tee /etc/apt/sources.list.d/docker.list >/dev/null

sudo apt-get update
sudo apt-get install -y docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
sudo systemctl enable --now docker
sudo usermod -aG docker "${OWNER_USER}"

sudo ufw allow OpenSSH
sudo ufw --force enable

sudo install -d -m 0755 -o "${OWNER_USER}" -g "${OWNER_USER}" "${APP_DIR}"
if [[ ! -d "${APP_DIR}/.git" ]]; then
  if [[ -n "$(find "${APP_DIR}" -mindepth 1 -maxdepth 1 -print -quit)" ]]; then
    echo "${APP_DIR} is not empty and is not a Git repository; refusing to overwrite it." >&2
    exit 1
  fi
  sudo -u "${OWNER_USER}" git clone --branch "${DEPLOY_BRANCH}" "${REPO_URL}" "${APP_DIR}"
fi

if [[ ! -f "${APP_DIR}/.env.production" ]]; then
  sudo -u "${OWNER_USER}" cp "${APP_DIR}/.env.production.example" "${APP_DIR}/.env.production"
fi

echo
echo "Server bootstrap complete. Docker group access starts after you reconnect."
echo "Next: put your Cloudflare tunnel token in ${APP_DIR}/.env.production, then run:"
echo "  cd ${APP_DIR} && bash scripts/deploy.sh"
