#!/usr/bin/env bash
# ==============================================================================
# Owners Diary Database Backup Script using pg_dump
# ==============================================================================

set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups}"
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
FILENAME="${BACKUP_DIR}/owners_diary_backup_${TIMESTAMP}.sql.gz"

mkdir -p "${BACKUP_DIR}"

echo "[$(date '+%Y-%m-%d %H:%M:%S')] Starting PostgreSQL backup..."

# Extract connection details or use defaults
DB_HOST="${DB_HOST:-localhost}"
DB_PORT="${DB_PORT:-5432}"
DB_USER="${DB_USER:-postgres}"
DB_NAME="${DB_NAME:-owners_diary}"

if [ -n "${DATABASE_URL:-}" ]; then
  pg_dump "${DATABASE_URL}" | gzip > "${FILENAME}"
else
  PGPASSWORD="${PGPASSWORD:-postgres}" pg_dump -h "${DB_HOST}" -p "${DB_PORT}" -U "${DB_USER}" -d "${DB_NAME}" -F p | gzip > "${FILENAME}"
fi

echo "[$(date '+%Y-%m-%d %H:%M:%S')] Backup successfully created: ${FILENAME}"
echo "[$(date '+%Y-%m-%d %H:%M:%S')] Backup size: $(du -h "${FILENAME}" | cut -f1)"

# Keep only the last 30 daily backups
find "${BACKUP_DIR}" -type f -name "owners_diary_backup_*.sql.gz" -mtime +30 -delete
echo "[$(date '+%Y-%m-%d %H:%M:%S')] Old backups purged (> 30 days)."
