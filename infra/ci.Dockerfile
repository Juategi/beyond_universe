FROM node:24.13.0
ENV PNPM_HOME=/home/node/.local/share/pnpm
ENV PATH="$PNPM_HOME:$PATH"
RUN corepack enable
USER node
WORKDIR /home/node/project
COPY --chown=node:node package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch --ignore-scripts && rm -rf node_modules
WORKDIR /tmp/project
ENTRYPOINT ["sh", "-ec"]
