FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production

# 依存を入れてから、コードをコピーする
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY server.js ./

USER 1000
EXPOSE 8080
CMD ["node", "server.js"]
