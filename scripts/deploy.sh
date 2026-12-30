#!/usr/bin/env bash
set -euo pipefail

APP_URL="${APP_URL:-http://127.0.0.1:3000}"
WAIT_SECONDS="${WAIT_SECONDS:-40}"

if [ -f .env ]; then
  set -a
  source .env
  set +a
fi

if docker compose version >/dev/null 2>&1; then
  COMPOSE=(docker compose)
elif command -v docker-compose >/dev/null 2>&1; then
  COMPOSE=(docker-compose)
else
  echo "[deploy] ERROR: neither 'docker compose' nor 'docker-compose' is installed"
  exit 1
fi

VERSION="${APP_VERSION:-dev}"
IMAGE="studyvault:${VERSION}"
PREV_IMAGE="studyvault:previous"

echo "[deploy] Starting deploy for version: ${VERSION}"

if docker image inspect "$IMAGE" >/dev/null 2>&1; then
  echo "[deploy] Saving current image as ${PREV_IMAGE}"
  docker tag "$IMAGE" "$PREV_IMAGE"
fi

if [ -d .git ]; then
  echo "[deploy] Pulling latest changes..."
  git pull --ff-only || echo "[deploy] Warning: git pull skipped"
fi

echo "[deploy] Building and starting containers..."
"${COMPOSE[@]}" up -d --build

echo "[deploy] Waiting for ${APP_URL}/api/ready (up to ${WAIT_SECONDS}s)..."
for i in $(seq 1 "$WAIT_SECONDS"); do
  if curl -sf "${APP_URL}/api/ready" | grep -q '"db":"ok"'; then
    echo "[deploy] Service is READY!"
    curl -s "${APP_URL}/api/health" && echo
    "${COMPOSE[@]}" ps
    exit 0
  fi
  sleep 1
done

echo "[deploy] ERROR: Service did not become ready in ${WAIT_SECONDS}s!"
"${COMPOSE[@]}" logs --tail=30 app bot

if docker image inspect "$PREV_IMAGE" >/dev/null 2>&1; then
  echo "[deploy] Rolling back to ${PREV_IMAGE}..."
  docker tag "$PREV_IMAGE" "$IMAGE"
  "${COMPOSE[@]}" up -d --no-build
  echo "[deploy] Rollback finished."
fi

exit 1
