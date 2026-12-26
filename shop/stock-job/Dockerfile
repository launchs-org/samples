FROM ruby:3.4-slim
RUN gem install pg:'~> 1.6' net-smtp --no-document
WORKDIR /app
COPY stock_alert.rb ./

RUN printf '#!/bin/sh\nexec ruby /app/stock_alert.rb\n' > /usr/local/bin/job-stock-alert \
 && chmod +x /usr/local/bin/job-stock-alert

USER 1000
CMD ["job-stock-alert"]
