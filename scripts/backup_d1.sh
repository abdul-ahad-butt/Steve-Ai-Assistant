#!/usr/bin/env bash
# Steve AI Assistant - Automated Cloudflare D1 Memory Backup Script (Bash)
set -euo pipefail

DATABASE_NAME="${1:-steve-ai-assistant}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BACKUP_DIR="${SCRIPT_DIR}/../backups"
TIMESTAMP="$(date +%Y%m%d_%H%M%S)"
OUTPUT_FILE="${BACKUP_DIR}/d1_${DATABASE_NAME}_backup_${TIMESTAMP}.sql"

mkdir -p "${BACKUP_DIR}"

echo "===================================================="
echo "  STEVE PLATFORM: CLOUDFLARE D1 MEMORY BACKUP"
echo "===================================================="
echo "Database: ${DATABASE_NAME}"
echo "Destination: ${OUTPUT_FILE}"

cd "${SCRIPT_DIR}/../backend"

echo "Exporting remote D1 tables and memory records..."
npx wrangler d1 export "${DATABASE_NAME}" --remote --output="${OUTPUT_FILE}"

if [ -f "${OUTPUT_FILE}" ]; then
  FILE_SIZE=$(du -h "${OUTPUT_FILE}" | cut -f1)
  echo "SUCCESS: D1 memory backup exported successfully (${FILE_SIZE})"
else
  echo "WARNING: Backup file was not created."
  exit 1
fi

