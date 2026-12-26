FROM node:24.13.0 AS build
WORKDIR /universe
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch --ignore-scripts
COPY . .
RUN pnpm install --offline --frozen-lockfile --ignore-scripts && pnpm exec turbo run build --filter=@universe/dedicated-server... --filter='./plugins/*' --filter='./gamemodes/*'
RUN tar czf /server.tar.gz package.json pnpm-lock.yaml pnpm-workspace.yaml apps/dedicated-server/dist apps/dedicated-server/package.json apps/dedicated-server/server.example.yaml packages/*/package.json packages/*/dist plugins/*/plugin.json plugins/*/dist gamemodes/*/plugin.json gamemodes/*/dist worlds/*.world.json

FROM scratch AS package
COPY --from=build /server.tar.gz /universe-server.tar.gz

FROM node:24.13.0
WORKDIR /universe
COPY --from=build /server.tar.gz /tmp/
RUN corepack enable && tar xzf /tmp/server.tar.gz && pnpm --filter @universe/dedicated-server... install --prod --frozen-lockfile --ignore-scripts && mkdir /data && chown node /data
USER node
ENV SERVER_BIND=0.0.0.0 NODE_ENV=production
EXPOSE 7777
VOLUME /data
ENTRYPOINT ["node","--no-node-snapshot","apps/dedicated-server/dist/cli.js"]
CMD ["--config","apps/dedicated-server/server.example.yaml","--data","/data"]
