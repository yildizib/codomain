FROM node:26.8.2-bookworm-slim@sha256:cd9f682fa2885cd1056e830424764158570061c59736a1da836bc3d73df095ae AS workspace
WORKDIR /workspace
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm install --global pnpm@11.20.0
COPY . .
RUN pnpm install --frozen-lockfile && pnpm build
RUN mkdir -p /var/lib/codomain/uploads/verified /var/lib/codomain-recovery \
    && chown node:node /var/lib/codomain /var/lib/codomain/uploads \
        /var/lib/codomain/uploads/verified /var/lib/codomain-recovery
USER node

FROM workspace AS release
ENV NODE_ENV=production
COPY --chmod=0755 deployment/production/with-secrets.sh /usr/local/bin/codomain-with-secrets
ENTRYPOINT ["codomain-with-secrets"]

FROM release AS web
EXPOSE 3000
CMD ["node", "apps/web/node_modules/next/dist/bin/next", "start", "apps/web", "--hostname", "0.0.0.0"]

FROM release AS api
EXPOSE 3001
CMD ["node", "apps/api/dist/main.js"]

FROM release AS mcp
EXPOSE 3002
CMD ["node", "apps/mcp/dist/main.js"]

FROM release AS worker
CMD ["node", "apps/worker/dist/main.js"]

FROM workspace AS local
