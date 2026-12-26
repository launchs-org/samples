FROM rust:1-alpine AS build
RUN apk add --no-cache musl-dev
WORKDIR /src
COPY Cargo.toml ./
COPY src ./src
RUN cargo build --release

FROM alpine:3
COPY --from=build /src/target/release/shipping /usr/local/bin/shipping
USER 1000
EXPOSE 8080
CMD ["shipping"]
