# Stage 1: Install pure-JS production dependencies (fast on both x86_64 and ARM64 1-OCPU VMs)
FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Stage 2: Hardened minimal non-root production runtime
FROM node:22-alpine AS runtime
WORKDIR /app

# Patch OS packages (OpenSSL, BusyBox, zlib) and remove unused CLI package managers (npm/yarn/corepack)
RUN apk upgrade --no-cache \
  && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
  /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn*

ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000

COPY --chown=node:node --from=builder /app/node_modules ./node_modules
COPY --chown=node:node package.json server.js ./
COPY --chown=node:node src ./src
COPY --chown=node:node scripts ./scripts
COPY --chown=node:node public ./public
COPY --chown=node:node prompts ./prompts
COPY --chown=node:node data/config ./data/config
COPY --chown=node:node data/taxonomies ./data/taxonomies
COPY --chown=node:node data/config ./seed-data/config
COPY --chown=node:node data/taxonomies ./seed-data/taxonomies

# Build-time frontend + backend syntax, asset & sandboxed router boot gate (<1s)
RUN node scripts/admin/verify-frontend.js \
  && node scripts/admin/verify-boot.js \
  && mkdir -p /app/data/tracking /app/data/profiles /app/data/tailored /app/data/cache \
  && chown -R node:node /app/data

USER node

EXPOSE 3000

HEALTHCHECK --interval=5s --timeout=3s --start-period=3s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server.js"]
