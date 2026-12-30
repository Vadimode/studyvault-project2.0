#!/usr/bin/env bash
set -euo pipefail

STAMP="$(date +%Y%m%d_%H%M%S)"
BACKUP_DIR="${BACKUP_DIR:-backups}"
mkdir -p "$BACKUP_DIR"

DB_BACKUP="${BACKUP_DIR}/studyvault_${STAMP}.db"
UPLOADS_BACKUP="${BACKUP_DIR}/uploads_${STAMP}.tar.gz"

# Атомарный снимок SQLite (безопасно для WAL-режима, без остановки сервиса)
if [ -f data/studyvault.db ]; then
  node --input-type=module -e "
    import { DatabaseSync } from 'node:sqlite';
    const out = process.argv[1];
    const db = new DatabaseSync('data/studyvault.db', { readOnly: true });
    db.exec(\"VACUUM INTO '\" + out.replace(/'/g, \"''\") + \"'\");
    db.close();
  " "$DB_BACKUP"
  echo "[backup] DB saved: ${DB_BACKUP} ($(du -h "$DB_BACKUP" | cut -f1))"
else
  echo "[backup] Warning: data/studyvault.db not found, skipping DB backup"
fi

# Архив загруженных файлов (если папка существует)
if [ -d uploads ]; then
  tar -czf "$UPLOADS_BACKUP" --exclude='uploads/.gitkeep' uploads
  echo "[backup] Uploads saved: ${UPLOADS_BACKUP} ($(du -h "$UPLOADS_BACKUP" | cut -f1))"
fi
