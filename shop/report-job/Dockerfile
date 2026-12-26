FROM maven:3-eclipse-temurin-21 AS build
WORKDIR /src
COPY pom.xml ./
COPY src ./src
RUN mvn -B -q package dependency:copy-dependencies -DincludeScope=runtime

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /src/target/report-job-1.0.0.jar app.jar
COPY --from=build /src/target/dependency ./lib

# メモリは small (256 MiB) に収まるように抑える
RUN printf '#!/bin/sh\nexec java -Xmx128m -cp "/app/app.jar:/app/lib/*" SalesReport\n' > /usr/local/bin/job-sales-report \
 && chmod +x /usr/local/bin/job-sales-report \
 && mkdir -p /data/reports && chown -R 1000:1000 /data

USER 1000
CMD ["job-sales-report"]
