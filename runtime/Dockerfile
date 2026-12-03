FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends curl ca-certificates procps && rm -rf /var/lib/apt/lists/*
ARG TARGETARCH=amd64
ARG KUBECTL_VERSION=v1.34.1
ARG HELM_VERSION=v3.19.0
RUN curl -fsSL "https://dl.k8s.io/release/${KUBECTL_VERSION}/bin/linux/${TARGETARCH}/kubectl" -o /usr/local/bin/kubectl \
 && curl -fsSL "https://dl.k8s.io/release/${KUBECTL_VERSION}/bin/linux/${TARGETARCH}/kubectl.sha256" -o /tmp/kubectl.sha256 \
 && echo "$(cat /tmp/kubectl.sha256)  /usr/local/bin/kubectl" | sha256sum -c - \
 && chmod +x /usr/local/bin/kubectl \
 && curl -fsSL "https://get.helm.sh/helm-${HELM_VERSION}-linux-${TARGETARCH}.tar.gz" -o /tmp/helm.tar.gz \
 && curl -fsSL "https://get.helm.sh/helm-${HELM_VERSION}-linux-${TARGETARCH}.tar.gz.sha256sum" -o /tmp/helm.sha256 \
 && cd /tmp && sed 's|helm-.*tar.gz|helm.tar.gz|' helm.sha256 | sha256sum -c - \
 && tar -xzf helm.tar.gz && mv "linux-${TARGETARCH}/helm" /usr/local/bin/helm \
 && rm -rf /tmp/helm* "/tmp/linux-${TARGETARCH}" /tmp/kubectl.sha256
WORKDIR /opt/lab
RUN npm init -y && npm install --omit=dev pg@8 redis@4 && npm cache clean --force
COPY bridge.mjs supervisor.mjs /opt/
RUN mkdir -p /workspace && chown node:node /workspace
USER node
WORKDIR /workspace
ENV NODE_ENV=development HOST=0.0.0.0 PORT=3000
CMD ["node", "/opt/supervisor.mjs"]
