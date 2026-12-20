# DuoNid : image unique en plusieurs étapes.
# - runner : serveur web Next.js (sortie « standalone »)
# - worker : file de tâches pg-boss
# - builder : sert aussi aux migrations (prisma migrate deploy)

ARG NODE_IMAGE=node:22-bookworm-slim

FROM ${NODE_IMAGE} AS deps
WORKDIR /app
COPY package.json package-lock.json ./
COPY prisma ./prisma
COPY prisma.config.ts ./
# Certificat facultatif (proxy d'entreprise) : docker build --secret id=ca,src=ca.crt
RUN --mount=type=secret,id=ca,required=false \
    if [ -f /run/secrets/ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/ca; fi; \
    npm ci --ignore-scripts

FROM ${NODE_IMAGE} AS builder
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Adresse factice : aucune connexion à la base pendant la construction.
RUN DATABASE_URL="postgresql://build:build@localhost:5432/build" npx prisma generate \
 && npm run build \
 && npm run build:worker

FROM ${NODE_IMAGE} AS runner
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
RUN useradd --system --uid 1001 duonid
COPY --from=builder --chown=duonid /app/.next/standalone ./
COPY --from=builder --chown=duonid /app/.next/static ./.next/static
COPY --from=builder --chown=duonid /app/config ./config
USER duonid
EXPOSE 3000
CMD ["node", "server.js"]

FROM builder AS worker
ENV NODE_ENV=production
RUN useradd --system --uid 1001 duonid
USER duonid
CMD ["node", "dist/worker.mjs"]
