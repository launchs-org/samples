FROM node:24-alpine
WORKDIR /app
COPY check.js ./

# ジョブのコマンド欄に 1 語で書けるようにする
RUN printf '#!/bin/sh\nexec node /app/check.js\n' > /usr/local/bin/job-url-check \
 && chmod +x /usr/local/bin/job-url-check

USER 1000
CMD ["job-url-check"]
