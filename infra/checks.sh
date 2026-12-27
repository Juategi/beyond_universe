set -eu
mkdir /tmp/project
cd /tmp/project
tar -xf -
cp -r /home/node/.local/share/pnpm/store /tmp/store
export CI=1 TURBO_TELEMETRY_DISABLED=1
pnpm install --store-dir /tmp/store --offline --frozen-lockfile --ignore-scripts
if [ "$1" = test ]; then
  pnpm lint
  pnpm exec turbo run typecheck --concurrency=2
  # The container has 3 CPUs. Limiting the processes per package as well keeps the
  # client's load from delaying the start of the plugin workers.
  VITEST_MAX_WORKERS=2 pnpm exec turbo run test --concurrency=2
else
  pnpm exec turbo run build --concurrency=2 --filter='!@universe/client'
  pnpm --filter @universe/client build
  pnpm --filter @universe/client build:workshop
  tar czf - apps/client/dist apps/client/node_modules/.universe-workshop apps/dedicated-server/dist packages/*/dist plugins/*/dist gamemodes/*/dist plugins/*/plugin.json gamemodes/*/plugin.json worlds/*.world.json package.json pnpm-lock.yaml pnpm-workspace.yaml packages/*/package.json apps/dedicated-server/package.json >&3
fi
