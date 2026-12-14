FROM node:22-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY src ./src
COPY scripts ./scripts
RUN mkdir -p /app/uploads && chown -R node:node /app
USER node
ENV NODE_ENV=production PORT=5000
EXPOSE 5000
CMD ["node","src/server.js"]
