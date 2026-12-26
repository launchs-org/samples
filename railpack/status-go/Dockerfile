# ---- 1. ビルドする ----
FROM golang:1.24-alpine AS build
WORKDIR /src
COPY . .
RUN CGO_ENABLED=0 go build -o /out/app .

# ---- 2. 動かす ----
FROM alpine:3
COPY --from=build /out/app /usr/local/bin/app
USER 1000
EXPOSE 8080
CMD ["app"]
