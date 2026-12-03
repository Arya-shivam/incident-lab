FROM docker:28-cli AS docker-cli
FROM incident-lab-runtime:local
USER root
COPY --from=docker-cli /usr/local/bin/docker /usr/local/bin/docker
ARG TARGETARCH=amd64
ARG KIND_VERSION=v0.33.0
RUN curl -fsSL "https://github.com/kubernetes-sigs/kind/releases/download/${KIND_VERSION}/kind-linux-${TARGETARCH}" -o /tmp/kind \
 && curl -fsSL "https://github.com/kubernetes-sigs/kind/releases/download/${KIND_VERSION}/kind-linux-${TARGETARCH}.sha256sum" -o /tmp/kind.sha256 \
 && echo "$(cut -d ' ' -f 1 /tmp/kind.sha256)  /tmp/kind" | sha256sum -c - \
 && install -m 0755 /tmp/kind /usr/local/bin/kind \
 && rm /tmp/kind /tmp/kind.sha256
WORKDIR /workspace
# Only short-lived API-managed controllers use this image and receive the Docker socket.
CMD ["kind", "version"]
