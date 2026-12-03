FROM incident-lab-runtime:local
USER root
ARG TARGETARCH=amd64
ARG GO_VERSION=1.27.4
RUN case "${TARGETARCH}" in \
      amd64) checksum=7226736c2339719cda28fbf3a54d71aa63bcefe376e98cef00034268dab24840 ;; \
      arm64) checksum=3392582988a273a87ab5043ee1b2c9c17a2c3c00580bf9326c47a2e0aaaeac92 ;; \
      *) echo "Unsupported Go toolchain architecture: ${TARGETARCH}" >&2; exit 1 ;; \
    esac \
 && curl -fsSL "https://go.dev/dl/go${GO_VERSION}.linux-${TARGETARCH}.tar.gz" -o /tmp/go.tar.gz \
 && echo "${checksum}  /tmp/go.tar.gz" | sha256sum -c - \
 && tar -C /usr/local -xzf /tmp/go.tar.gz && rm /tmp/go.tar.gz
RUN apt-get update && apt-get install -y --no-install-recommends gcc libc6-dev && rm -rf /var/lib/apt/lists/*
ENV PATH="/usr/local/go/bin:${PATH}" \
    GOTOOLCHAIN=local GOFLAGS=-mod=mod GOMAXPROCS=2 GOMEMLIMIT=768MiB \
    GOPATH=/tmp/go GOCACHE=/home/node/.cache/go-build GOMODCACHE=/home/node/.cache/go-mod
RUN mkdir -p /home/node/.cache/go-build /home/node/.cache/go-mod /tmp/warm && chown -R node:node /home/node/.cache /tmp/warm
USER node
WORKDIR /tmp/warm
RUN go mod init incident-lab-toolchain && go get github.com/jackc/pgx/v5@v5.7.5 && go mod download all \
 && go build std && go build -race std
WORKDIR /workspace
CMD ["node", "/opt/supervisor.mjs"]
