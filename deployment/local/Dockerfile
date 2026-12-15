FROM node:26.8.2-bookworm-slim@sha256:cd9f682fa2885cd1056e830424764158570061c59736a1da836bc3d73df095ae
WORKDIR /workspace
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm install --global pnpm@11.20.0
COPY . .
RUN pnpm install --frozen-lockfile && pnpm build
RUN mkdir -p /var/lib/codomain /var/lib/codomain-recovery \
    && chown node:node /var/lib/codomain /var/lib/codomain-recovery
USER node
