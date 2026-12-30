# Деплой и эксплуатация StudyVault 2.0

Продакшен-конфигурация в этой ветке (`ops/docker-deploy`) подготовлена на основе практик `skfu-uptime-monitor` под стек **Node.js 22 + SQLite + grammY + Nginx**.

## Что добавлено

- `Dockerfile` и `.dockerignore` — сборка образа на `node:22-slim` (без `.env`, БД, `uploads/` и `node_modules`).
- `docker-compose.yml` — запуск трёх сервисов одной командой: `app` (веб-сервер), `bot` (Telegram-бот из того же образа) и `nginx` (reverse proxy).
- `nginx/default.conf` — проксирование на `app:3000`, лимит `client_max_body_size 30m;` (под файлы до 25 МБ) и заголовки `X-Forwarded-*` (совместимо с `trust proxy = 1` и CSRF-проверкой в `src/server.js`).
- `GET /api/health` и `GET /api/ready` — liveness-проверка (без БД) и readiness-проверка (с `SELECT 1` к SQLite, возвращает `503`, если БД недоступна).
- `scripts/deploy.sh` — сборка, ожидание `/api/ready` и автоматический откат на тег `studyvault:previous`, если новая версия не поднялась.
- `scripts/backup.sh` — атомарный онлайн-снимок SQLite через `VACUUM INTO` (безопасно для `WAL`-режима, без остановки сайта) и архив папки `uploads/`.
- `.github/workflows/ci.yml` — автоматическая проверка синтаксиса (`npm run check`) и сборка Docker-образа при пуше/PR.

## Первый запуск на сервере

1. Скопируйте `.env.example` в `.env` и заполните боевые значения:
   - `NODE_ENV=production`
   - `PUBLIC_URL=https://ваш-домен`
   - `JWT_SECRET` (минимум 48 символов)
   - `ADMIN_EMAIL` и надёжный `ADMIN_PASSWORD` (минимум 12 символов)
   - `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_ADMIN_IDS`
2. Запустите стек:
   ```bash
   ./scripts/deploy.sh
   ```
3. Если база пустая — импортируйте справочники СКФУ:
   ```bash
   docker compose exec app npm run import:groups
   docker compose exec app npm run import:curriculum
   ```

## Резервное копирование

```bash
./scripts/backup.sh
```

Файлы сохраняются в `backups/` (папка добавлена в `.gitignore`). Удобно добавить в `cron`, например ежедневно в 03:00:

```cron
0 3 * * * cd /path/to/studyvault && ./scripts/backup.sh >> backups/backup.log 2>&1
```

## Подключение `skfu-uptime-monitor`

Отдельный контейнер `skfu-uptime-monitor` может проверять доступность StudyVault по адресу:

```env
EXTRA_TARGET_URL=https://ваш-домен/api/ready
```

## Перед публичным запуском в РФ

- Подключите HTTPS (Certbot / Let's Encrypt) поверх Nginx.
- Разместите сервер и базу `data/studyvault.db` на хостинге в РФ (152-ФЗ, ч. 5 ст. 18).
- Подайте уведомление о начале обработки ПДн в Роскомнадзор (ч. 1 ст. 22 152-ФЗ).

## Откат изменений ветки

Все файлы этой обвязки изолированы в ветке `ops/docker-deploy`. Чтобы вернуться к исходному состоянию без них:

```bash
git checkout main
```
