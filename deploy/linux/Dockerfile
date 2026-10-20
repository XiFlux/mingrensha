FROM golang:1.27.3-alpine AS backend-build
WORKDIR /build
COPY backend/go.mod backend/go.sum ./
RUN go mod download
COPY backend/ ./
RUN CGO_ENABLED=0 go build -trimpath -ldflags="-s -w" -o /out/mingrensha ./cmd/server

FROM alpine:3.22 AS api
RUN apk add --no-cache ca-certificates && addgroup -S game && adduser -S -G game game
WORKDIR /app
COPY --from=backend-build /out/mingrensha /app/mingrensha
USER game
EXPOSE 8080
ENTRYPOINT ["/app/mingrensha"]
CMD ["serve"]

FROM node:22-alpine AS frontend-build
WORKDIR /build
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm run build:admin

FROM caddy:2-alpine AS web
COPY --from=frontend-build /build/dist/ /srv/
COPY --from=frontend-build /build/output/admin-dist/ /srv/
COPY deploy/linux/Caddyfile /etc/caddy/Caddyfile
