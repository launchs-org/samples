FROM golang:1-alpine AS build
WORKDIR /src
COPY . .
# go.sum を置いていないので、ここで依存を解決する (本番では go.sum をコミットする)
RUN go mod tidy && CGO_ENABLED=0 go build -o /out/api .

FROM alpine:3
COPY --from=build /out/api /usr/local/bin/api
USER 1000
EXPOSE 8080
CMD ["api"]
