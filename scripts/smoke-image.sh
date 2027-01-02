#!/usr/bin/env bash
# Tests the two Docker images of a brand as the server runs them, against a
# throwaway Postgres and a throwaway covers folder:
#
#   scripts/smoke-image.sh <bdi|cmbd> <tag>     # needs <app>:<tag> and <app>-migrate:<tag>
set -euo pipefail
cd "$(dirname "$0")/.."

app=${1:?usage: smoke-image.sh <bdi|cmbd> <tag>}
tag=${2:?usage: smoke-image.sh <bdi|cmbd> <tag>}

run="smoke-$app-$$"
covers=$(mktemp -d)
chmod 777 "$covers" # the container writes as its own user

cleanup() {
  status=$?
  if [ "$status" -ne 0 ]; then docker logs --tail 50 "$run-app" 2>&1 || true; fi
  docker rm -fv "$run-app" "$run-postgres" >/dev/null 2>&1 || true
  docker network rm "$run-db" "$run-web" >/dev/null 2>&1 || true
  rm -rf -- "${covers:?}"
  exit "$status"
}
trap cleanup EXIT

docker network create "$run-web" >/dev/null
# No internet on the database's network, like on the server: the migration must
# not have to download anything.
docker network create --internal "$run-db" >/dev/null

docker run -d --name "$run-postgres" --network "$run-db" --network-alias postgres \
  -e POSTGRES_PASSWORD=smoke postgres:18-alpine >/dev/null
# Over TCP: the first start answers on the socket before it is really ready.
ready=
for _ in $(seq 60); do
  if docker exec "$run-postgres" pg_isready -qU postgres -h 127.0.0.1; then ready=1; break; fi
  sleep 0.5
done
[ -n "$ready" ] || { echo "Postgres did not start" >&2; exit 1; }

db=postgresql://postgres:smoke@postgres:5432/postgres
locked=(--cap-drop ALL --security-opt no-new-privileges)

echo "▸ Migrating"
docker run --rm --network "$run-db" "${locked[@]}" --memory 768m \
  -e POSTGRES_URL_NON_POOLING="$db" "$app-migrate:$tag"

export TEST_BRAND=$app TEST_COVERS_DIR=$covers
export TEST_AUTH_SECRET=smoke-test-secret TEST_ADMIN_EMAIL=admin@example.com
export TEST_EVENT_ID=00000000-0000-4000-8000-000000000001
docker exec "$run-postgres" psql -U postgres -v ON_ERROR_STOP=1 -qc \
  "INSERT INTO \"Event\" (id, name, date) VALUES ('$TEST_EVENT_ID', 'Smoke test', '2020-01-01')"

echo "▸ Starting"
docker create --name "$run-app" --init --network "$run-web" "${locked[@]}" --memory 1g \
  --add-host host.docker.internal:host-gateway -p 127.0.0.1::3000 -v "$covers:/covers" \
  -e POSTGRES_URL="$db" -e AUTH_URL=https://www.example.test \
  -e AUTH_SECRET="$TEST_AUTH_SECRET" -e ADMIN_EMAILS="$TEST_ADMIN_EMAIL" \
  -e GOOGLE_CLIENT_ID=smoke -e GOOGLE_CLIENT_SECRET=smoke -e COVERS_DIR=/covers \
  "$app:$tag" >/dev/null
docker network connect "$run-db" "$run-app"
docker start "$run-app" >/dev/null
TEST_BASE_URL="http://$(docker port "$run-app" 3000/tcp | head -n 1)"
export TEST_BASE_URL
curl -fsS --retry 30 --retry-delay 1 --retry-all-errors --max-time 5 -o /dev/null "$TEST_BASE_URL/api/health" 2>/dev/null

echo "▸ Testing $TEST_BASE_URL"
npx vitest run __tests__/integration

echo "▸ Restarting"
# The tests opened this page before they gave the event a cover, and not since.
docker restart "$run-app" >/dev/null
TEST_BASE_URL="http://$(docker port "$run-app" 3000/tcp | head -n 1)"
curl -fsS --retry 30 --retry-delay 1 --retry-all-errors --max-time 5 -o /dev/null "$TEST_BASE_URL/api/health" 2>/dev/null
page=$(curl -fsS "$TEST_BASE_URL/en/events/$TEST_EVENT_ID")
[[ "$page" == *"/media/covers/"* ]] || { echo "A page from before the edit came back" >&2; exit 1; }
