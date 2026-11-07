FROM --platform=linux/amd64 node:20-bookworm-slim

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --chown=node:node index.js ./
COPY --chown=node:node services ./services
COPY --chown=node:node public ./public

ENV NODE_ENV=production

USER node
CMD ["npm", "start"]
