# Image du serveur de jeu seul : le sujet demande de ne pas dockeriser le client.
# Contexte de build : la racine du dépôt, pour le lockfile et shared/.

# ---------------------------------------------------------------- compilation
FROM node:22-alpine AS build
WORKDIR /app

# Dépendances d'abord : la couche reste en cache tant que le lockfile ne bouge pas.
COPY package.json package-lock.json ./
COPY shared/package.json ./shared/
COPY server/package.json ./server/
RUN npm ci --no-audit --no-fund --workspace=@bomberman-area/server --workspace=@bomberman-area/shared --include-workspace-root

COPY shared ./shared
COPY server ./server
RUN npm run build --workspace=@bomberman-area/shared --workspace=@bomberman-area/server

# Il ne reste que ce dont le serveur a besoin pour tourner.
RUN npm ci --omit=dev --no-audit --no-fund --workspace=@bomberman-area/server --workspace=@bomberman-area/shared

# ---------------------------------------------------------------- service
FROM node:22-alpine
# npm ne sert qu'à construire : sans lui, moins de code et de failles connues dans l'image.
RUN rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack
ENV NODE_ENV=production
WORKDIR /app

COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/shared/package.json ./shared/
COPY --from=build /app/shared/dist ./shared/dist
COPY --from=build /app/server/package.json ./server/
COPY --from=build /app/server/dist ./server/dist

USER node
EXPOSE 3000

HEALTHCHECK --interval=15s --timeout=3s --retries=3 --start-period=5s \
  CMD wget -q --spider http://127.0.0.1:3000/sante || exit 1

CMD ["node", "server/dist/index.js"]
