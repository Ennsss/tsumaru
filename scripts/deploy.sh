#!/usr/bin/env bash
set -Eeuo pipefail

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ENV_FILE="${ENV_FILE:-${REPO_ROOT}/.env.production}"
COMPOSE_FILE="${REPO_ROOT}/docker-compose.prod.yml"

if ! command -v docker >/dev/null 2>&1 || ! docker compose version >/dev/null 2>&1; then
  echo "Docker Compose is required. Run scripts/bootstrap-ubuntu.sh first." >&2
  exit 1
fi

if [[ ! -f "${ENV_FILE}" ]]; then
  echo "Missing ${ENV_FILE}. Copy .env.production.example and add the Cloudflare token." >&2
  exit 1
fi

TUNNEL_TOKEN="$(sed -n 's/^CLOUDFLARE_TUNNEL_TOKEN=//p' "${ENV_FILE}" | tail -n 1)"
if [[ -z "${TUNNEL_TOKEN}" || "${TUNNEL_TOKEN}" == replace-* ]]; then
  echo "CLOUDFLARE_TUNNEL_TOKEN is missing or still a placeholder in ${ENV_FILE}." >&2
  exit 1
fi

cd "${REPO_ROOT}"
docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" build --pull app
docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" --profile tunnel up -d --remove-orphans

for attempt in {1..30}; do
  if curl --fail --silent --show-error http://127.0.0.1:3001/api/health >/dev/null; then
    echo "Tsumaru is healthy. Cloudflare will publish it at the hostname configured for the tunnel."
    docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" --profile tunnel ps
    exit 0
  fi
  sleep 2
done

echo "Deployment did not become healthy within 60 seconds." >&2
docker compose --env-file "${ENV_FILE}" -f "${COMPOSE_FILE}" logs --tail=100 app >&2
exit 1
