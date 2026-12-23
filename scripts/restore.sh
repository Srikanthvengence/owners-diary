#!/usr/bin/env bash
# ==============================================================================
# Owners Diary Database Restore Script
# Usage: ./scripts/restore.sh <path_to_backup.sql.gz>
# ==============================================================================

set -euo pipefail

if [ -z "${1:-}" ]; then
  echo "Error: Missing backup file argument."
  echo "Usage: $0 ./backups/owners_diary_backup_YYYYMMDD_HHMMSS.sql.gz"
  exit 1
fi

BACKUP_FILE="$1"

if [ ! -f "${BACKUP_FILE}" ]; then
  echo "Error: Backup file does not exist: ${BACKUP_FILE}"
  exit 1
fi

echo "[$(date '+%Y-%m-%d %H:%M:%S')] Restoring database from: ${BACKUP_FILE}"

DB_HOST="${DB_HOST:-localhost}"
DB_PORT="${DB_PORT:-5432}"
DB_USER="${DB_USER:-postgres}"
DB_NAME="${DB_NAME:-owners_diary}"

if [ -n "${DATABASE_URL:-}" ]; then
  gunzip -c "${BACKUP_FILE}" | psql "${DATABASE_URL}"
else
  PGPASSWORD="${PGPASSWORD:-postgres}" gunzip -c "${BACKUP_FILE}" | psql -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" -d "${DB_NAME}"
fi

echo "[$(date '+%Y-%m-%d %H:%M:%S')] Database restore completed successfully."
