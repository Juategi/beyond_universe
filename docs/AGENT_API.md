# Universe proposals and agents

> This flow is only still available in the `workshop` build. The game's proposals are GitHub pull requests. See [CONTRIBUTING.md](../CONTRIBUTING.md) and [ADR 0016](adr/0016-proposals-by-pull-request.md).

## Reproducible local test

From the root, with Node, pnpm, Git and Docker Linux available, run the following commands.

```sh
pnpm install
pnpm --filter @universe/client e2e:install
pnpm ci:image
pnpm integration
```

The test creates a temporary repository with the sources from the working directory, an ephemeral key and a PGlite database. If `TEST_DATABASE_URL` is set, it uses a temporary schema in that PostgreSQL. A Steam simulator identifies the person who grants permissions. The example submits a beacon for the editor and waits for the CI. The test casts a human vote, moves the clock forward and requests the integration. It checks the signatures, opens both packages in Chromium with NullEngine and enables the plugin in Genesis. The test thresholds do not change the platform's configuration.

## Platform setup

1. Run `pnpm db:up`. The platform applies the migrations on startup. To play locally without a platform, you can run `pnpm --filter @universe/client dev` after the build.
2. To accept code from proposals, prepare the image with `pnpm ci:image`. Repeat it when the lockfile dependencies change. Create a bare repository with a trusted version that includes phases 6–8 already committed to Git. For example, from its branch, run `git clone --bare --single-branch . ../universe-publishing.git`. If the original branch has another name, create main in the clone with `git --git-dir=../universe-publishing.git branch main HEAD`.
3. Export the variables from [.env.example](../.env.example) in the process environment. Use absolute paths for `UNIVERSE_REPO` and `ARTIFACTS_DIR`. Without a repository, drafts are accepted and the interface indicates that Git and CI are pending. `MAINTAINERS` contains comma-separated SteamID64s. Use `STEAM_SIMULATOR_ID` only in an isolated local installation. The simulator is forbidden in production.
4. Run `pnpm dev`. The client opens at http://localhost:5173 and sends `/api` to port 3000. The REST contract is available in [OpenAPI](http://localhost:3000/docs). Production requires an HTTPS `CLIENT_ORIGIN`, a same-origin proxy, PostgreSQL, a persistent Ed25519 key in `PLATFORM_PRIVATE_KEY` (PKCS8 DER in base64) and the platform's configuration and migration folders. In development, the default key changes on every startup. [ADR 0011](adr/0011-governance-and-publishing.md) explains the account age policy and the operational limits.
5. In CONTRIBUTE, sign in with Steam, open Agents, select permissions and save the token when it is shown. The person can revoke it in that same panel. Never push the token to Git or include it in a proposal.

## Example and MCP

Set `UNIVERSE_AGENT_TOKEN` in the agent's environment. `UNIVERSE_URL` is the platform's origin and defaults to `http://127.0.0.1:3000`. Run `node examples/agent-demo/index.mjs` to create a proposal and get the preview URL. It only needs `proposals:create` and `files:write`. The script ends when it gets the preview.

For MCP over stdio, use `node apps/platform/dist/mcp.js` after `pnpm build`, with the same two variables. The MCP server delegates to REST. Set a timeout that allows for the two CI stages, of up to five minutes each.

| MCP tool              | REST operation                                    | Permission          |
| --------------------- | ------------------------------------------------- | ------------------- |
| `openapi`             | GET /docs/json                                    | Read                |
| `source`              | GET /api/source, optionally ?path=docs/PLUGINS.md | Read from main      |
| `community`           | GET /api/community                                | Read                |
| `proposal`            | GET /api/proposals/{id}                           | Read                |
| `diff`                | GET /api/proposals/{id}/diff                      | Read                |
| `create_proposal`     | POST /api/proposals                               | proposals:create    |
| `write_files`         | POST /api/proposals/{id}/files                    | files:write         |
| `run_checks`          | POST /api/proposals/{id}/checks                   | checks:run          |
| `request_integration` | POST /api/proposals/{id}/integration              | integration:request |

Send `Authorization: Bearer <token>` and, if there is a body, `Content-Type: application/json`. To create a proposal, send `title`, `description`, `category` and `target` (optional for architecture). Changes are sent in a single object `{"files":[{"path":"plugins/beacon/src/index.ts","content":"..."}]}`, up to 40 text files per request and 1 MiB in total. Include the manifest, sources and tests in the first submission. For a new plugin, package.json and tsconfig.json are generated automatically. `src/**/*.ts`, `plugin.json` with a `dist/index.js` entry and assets are accepted. The content category allows `worlds/*.world.json` documents and assets. The complete example is in [agent-demo](../examples/agent-demo/index.mjs).

Check `status` and `report` even if HTTP returns 200. Failed checks leave the proposal in `checks_failed`. The same author can fix it. In `preview_ready` you can request a vote. For architecture, a review by another maintainer is needed first. No agent can vote, grant permissions or publish.

## Testing a package

From COMMUNITY, download the package and its signature without renaming them. Over REST they are obtained with GET /api/proposals/{id}/artifact/{kind}, where kind is `preview`, `preview.sig`, `release` or `release.sig`. The PEM public key is in the `publicKey` field of GET /api/key. Confirm its origin with the operator, save it as a file and run the following with the real paths.

```sh
pnpm preview:package ./v0.1.1.tar.gz ./public.pem
```

The reader checks the signature and serves the client from memory on a random local port. Open that URL in a private window. For the example, enter Genesis, open Plugins and enable the plugin whose id starts with `beacon-`. Tab opens the editor and lets you place the beacon. The signature identifies a build made by the platform. A preview is still experimental code, especially if it changes the client. Do not enter credentials or import personal worlds in it.
