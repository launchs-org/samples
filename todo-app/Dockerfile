FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production

COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund

COPY src ./src
COPY jobs ./jobs

# ジョブのコマンド欄に 1 語で書けるようにする
RUN printf '#!/bin/sh\nexec node /app/jobs/report.js\n'  > /usr/local/bin/job-report \
 && printf '#!/bin/sh\nexec node /app/jobs/cleanup.js\n' > /usr/local/bin/job-cleanup \
 && chmod +x /usr/local/bin/job-report /usr/local/bin/job-cleanup

USER 1000
EXPOSE 8080
CMD ["node", "src/server.js"]
