FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends chromium chromium-sandbox ca-certificates fonts-noto-cjk gosu tini \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
COPY examples/server/package.json ./examples/server/package.json
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY . .
RUN npm run simulator:build && mkdir -p /data && chown node:node /data
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8787 CAPTION_CHROME_PATH=/usr/bin/chromium FAMILIAR_STORE=/data/familiar.json
EXPOSE 8787
ENTRYPOINT ["tini", "--", "sh", "deploy/container-entrypoint.sh"]
CMD ["node", "deploy/start.mjs"]
