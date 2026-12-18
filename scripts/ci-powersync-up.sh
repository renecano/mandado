#!/usr/bin/env bash
# Levanta el servicio PowerSync autoalojado contra el Supabase local (ya iniciado con `supabase start`).
# Lo usa .github/workflows/e2e.yml. Variables: PS_SUPABASE_JWT_SECRET (secreto JWT del Supabase local).
set -euo pipefail

DB_CONTAINER="supabase_db_mandado"
psql_local() { docker exec -i "$DB_CONTAINER" psql -U postgres -v ON_ERROR_STOP=1 "$@"; }

# Base aparte para el almacenamiento de buckets de PowerSync (Postgres como almacenamiento, sin MongoDB).
psql_local -tc "select 1 from pg_database where datname='powersync_storage'" | grep -q 1 \
  || psql_local -c "create database powersync_storage"

# Publicación que lee el servicio (nombre fijo: `powersync`).
psql_local -c "drop publication if exists powersync" -c "create publication powersync for all tables"

docker rm -f mandado-powersync >/dev/null 2>&1 || true
docker run -d --name mandado-powersync --network host \
  -e PS_DATA_SOURCE_URI="postgresql://postgres:postgres@127.0.0.1:54322/postgres" \
  -e PS_STORAGE_URI="postgresql://postgres:postgres@127.0.0.1:54322/powersync_storage" \
  -e PS_SUPABASE_JWT_SECRET="$PS_SUPABASE_JWT_SECRET" \
  -e POWERSYNC_CONFIG_PATH=/config/service.yaml \
  -e NODE_OPTIONS=--max-old-space-size=1000 \
  -v "$PWD/powersync/self-hosted/service.yaml:/config/service.yaml:ro" \
  -v "$PWD/powersync/sync-streams.yaml:/config/sync-config.yaml:ro" \
  journeyapps/powersync-service:latest start -r unified

for i in $(seq 1 60); do
  if curl -fsS http://127.0.0.1:8080/probes/startup >/dev/null 2>&1; then
    echo "PowerSync listo tras ~$((i * 2)) s"
    exit 0
  fi
  if [ "$(docker inspect -f '{{.State.Running}}' mandado-powersync)" != "true" ]; then
    echo "El contenedor de PowerSync se detuvo:"; docker logs mandado-powersync | tail -40; exit 1
  fi
  sleep 2
done
echo "PowerSync no respondió a tiempo:"; docker logs mandado-powersync | tail -60
exit 1
