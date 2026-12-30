FROM node:22-slim

ENV NODE_ENV=production \
    PORT=3000

WORKDIR /app

# Зависимости отдельным слоем для кеширования сборки
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Код сервера, фронтенд и CLI-скрипты (БД, .env и uploads монтируются через volumes)
COPY src/ ./src/
COPY public/ ./public/
COPY scripts/ ./scripts/

RUN mkdir -p /app/data /app/uploads

EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/ready').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["npm", "start"]
