# Hosting a Universe game

One instance serves one world. Clients connect directly to the operator over HTTP and WebSocket. For several rooms, use processes with different ports and data directories. The platform is only involved when signing in and when querying or updating the directory.

## Trying it on this computer

From the root, with Node 24, pnpm 10 and the dependencies installed, run `pnpm dev`. At http://localhost:5173 open PLAY → CONNECT TO SERVER, type `127.0.0.1:7777`, press "Check server", review the permissions and choose "Accept and join". You can repeat it in another window. The example uses Genesis in private with guests and no password. By default the CLI listens on the local interface. Direct play with guests works even if the platform is down.

To play a race, save this example in a new `server.yaml` file and run the CLI separately with the port free.

```yaml
name: Circuit with friends
port: 7777
visibility: private
auth: none
maxPlayers: 8
world: circuit
gameMode: checkpoint-race
universeVersion: "0.1.0"
plugins:
  jump-pads: "1.0.0"
  checkpoint-race: "1.0.0"
backups: { everyMinutes: 30, keep: 20 }
```

```sh
pnpm exec turbo run build --filter=@universe/dedicated-server...
node --no-node-snapshot apps/dedicated-server/dist/cli.js -c server.yaml --data data
```

The data path is resolved from where you run the CLI. `pnpm dev` uses `apps/dedicated-server/data`. Windows x64 and Linux x64 have been tested with Node 24.13. The CLI uses `node:sqlite` and the native module [isolated-vm](https://github.com/laverdet/isolated-vm#requirements). If you use Node 22, use at least version 22.13 for SQLite without the experimental option. Keep `--no-node-snapshot` on.

## Docker and CLI package

```sh
pnpm server:image
docker run --rm -it -p 127.0.0.1:7777:7777 -v universe-data:/data universe-server:local
```

The container ships with the [private example](../apps/dedicated-server/server.example.yaml). To replace it, use a local file that the container user has permission to read. In PowerShell, run the following from the folder that contains the YAML.

```powershell
docker run --rm -it -p 127.0.0.1:7777:7777 -v universe-data:/data --mount "type=bind,source=$PWD/server.yaml,target=/server.yaml,readonly" universe-server:local -c /server.yaml --data /data
```

The volume keeps the world after the container is stopped. To use the CLI without cloning the repository, `pnpm server:package` generates `dist/universe-server.tar.gz` through Docker. Extract the file into an empty folder and run the following commands there. You need access to the npm registry and the native binaries for a compatible platform.

```sh
pnpm --filter @universe/dedicated-server... install --prod --frozen-lockfile --ignore-scripts
node --no-node-snapshot apps/dedicated-server/dist/cli.js -c apps/dedicated-server/server.example.yaml --data data
```

## Network and access control

- For the LAN, set `SERVER_BIND` to the IP of the server's interface or publish the Docker port on that IP. Allow TCP to the chosen port in the firewall only for the intended clients. Use the host computer's address from the other device.
- For the Internet, place the server behind an HTTPS proxy with a valid certificate. Forward HTTP and WebSocket upgrades to the same internal port. If there is NAT, direct TCP 443 to the proxy. Keep the internal port off the Internet. An HTTPS site requires HTTPS and WSS to play. The CLI does not terminate TLS.
- `private` allows direct connection. `unlisted` adds a code if you set `SERVER_ADDRESS`. The code contains the address and anyone can read it. To limit access, use `password` or `whitelist`. Plain HTTP leaves game credentials exposed.
- `auth: none` allows guests only on private or unlisted servers. If you omit `auth`, Steam is required. `password` is a shared access password of 4 to 128 characters, in addition to the identity. Do not use your Steam password. Keep the private YAML out of Git.
- With `auth: steam`, set `SERVER_ADDRESS` to the exact origin that clients type, for example `https://game.example.org`, with no trailing slash. Set `PLATFORM_PUBLIC_KEY` to the Ed25519 PEM public key from `GET /api/key` on the trusted platform. It accepts line breaks or `\n`. In production, the platform must keep its private key across restarts. Never copy it to the game server.
- `admins`, `whitelist` and `bans` are lists of SteamID64s in quotes. An empty access list allows any account that is not banned. If it is active, include the administrators too. Only one simultaneous session per SteamID can join.
- Players identify themselves in COMMUNITY or from the permissions screen. The platform issues a five-minute token tied to the chosen origin. The server checks the signature and validity locally. Keep the computer's clock synchronized.

## Publishing and withdrawing

1. In PLAY → BROWSE SERVERS → Publish my server, sign in and create a key. Save the value right away. Each account can have up to five keys.
2. Set `visibility: public`, `auth: steam`, `SERVER_ADDRESS`, `PLATFORM_PUBLIC_KEY`, `DIRECTORY_URL` (HTTPS origin of the platform) and `DIRECTORY_TOKEN` (the key from the previous step). In Docker you can pass the variables with `--env-file` before the image name. Use a private file outside Git.
3. Check `GET /health` and `GET /info`. The directory verifies the announced origin through HTTPS on port 443, public IPv4 resolution and a challenge at `/probe/`. The local simulator also allows the loopback address for tests. The announcement is renewed every 20 seconds and expires after 60 seconds without renewal.
4. To withdraw it, stop the instance, change the visibility and start it again. Removal is requested on shutdown and when starting in private with the same credentials. You can also revoke the key from PLAY.

## World and plugins

On the first startup, `worlds/<world>.world.json` is loaded. On later ones, the latest SQLite revision is opened. `plugins: {}` inherits the world's lockfile. If you specify versions, give the complete set with exact versions, including the Game Mode except in `free`. For your own plugins, enable `allowUnofficialPlugins` and place `plugin.json`, `dist/meta.json` and `dist/index.js` in `<data>/plugins/<id>/`. Those included in the package take priority. Only use packages from a known source. The comparison of declared integrity hashes in PLAY does not certify the code that someone else's machine runs.

The simulation advances at 60 Hz. `tickRate` controls the sending frequency, with an effective maximum of 60 Hz. When the room becomes empty, the Game Mode match restarts. The result and the players are transient. Multiplayer editing, remote glTF models and automatic reconnection are pending.

## Operation and restore

Use the CLI console or, with an administrator account, the command field inside the game.

| Command                   | Effect                                                             |
| ------------------------- | ------------------------------------------------------------------ |
| `players`                 | Shows the match identifiers and the accounts of connected players. |
| `kick P1`                 | Disconnects P1. It also accepts a SteamID64.                       |
| `ban 76561198000000001`   | Kicks and bans that account in this world's database.              |
| `unban 76561198000000001` | Removes the ban from SQLite. Bans in the YAML remain in force.     |
| `restart`                 | Restarts the match with the connected players.                     |
| `save`                    | Creates a revision.                                                |
| `backup`                  | Saves and generates a SQLite backup.                               |

The server saves when it shuts down normally. It keeps 20 revisions in `<data>/<world>/world.sqlite`. It creates backups when starting on existing data and according to `backups.everyMinutes`, with rotation according to `backups.keep`. Before updating, run `backup` and keep a separate copy of the volume. To restore, stop the server first and specify a backup file of the same world.

```sh
node --no-node-snapshot apps/dedicated-server/dist/cli.js -c server.yaml --data data --restore backup.sqlite
```

Restoring keeps a prior backup, creates a new revision of the world and keeps the bans in force. The command finishes without serving games. Start again with the usual configuration.

## Reproducible check

`pnpm e2e` uses Node and two Chromium contexts with `?renderer=null`. To repeat the test with the server in Docker, run `pnpm server:image` and then `pnpm e2e` with the `DOCKER_MULTIPLAYER=1` variable. It uses simulated Steam, a temporary database and ports 5180, 3180, 3181 and 7781. Port 3181 is only used to receive the authenticated heartbeat from the test container.
