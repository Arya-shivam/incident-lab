FROM golang:1.27.4-bookworm AS build
WORKDIR /src
ENV GOTOOLCHAIN=local CGO_ENABLED=0
COPY go.mod service.go ./
COPY cmd/ ./cmd/
RUN go build -trimpath -o /out/server ./cmd/server
FROM scratch
COPY --from=build /out/server /server
USER 10001:10001
EXPOSE 3000
ENTRYPOINT ["/server"]
