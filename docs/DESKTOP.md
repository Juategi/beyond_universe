# Universe on desktop

## Opening the game

On Windows x64, open `Universe.exe` and keep the rest of the folder next to it. It is a local test build with no signature or installer. It includes Electron and the game. You do not need a server, an Internet connection or an account to play.

The game opens directly on the character. Use WASD or the arrows, hold Shift to run and press Space to jump. Drag the mouse to rotate the camera and use the wheel to zoom in. There are no menus, editor, interactive objects or audio. The scene uses a separate profile in `%APPDATA%/Universe/movement` and does not open saved worlds.

The P key opens the proposals. They are read from GitHub and need a connection. To vote, set `UNIVERSE_PLATFORM` in the environment to the origin of the votes server, for example `http://localhost:5170` in the local deployment. Use HTTPS except on localhost or 127.0.0.1. Steam sign-in opens in a separate window, and links to GitHub open in the system browser. [ADR 0016](adr/0016-proposals-by-pull-request.md).

From the repository, with Node 24 and pnpm 10, run `pnpm install` and then `pnpm desktop`. To create a new folder in `dist/Universe-win32-x64-*/`, use `pnpm desktop:package` on Windows x64. Previous folders are kept.

To verify the scene with graphics rendering, run `pnpm desktop:graphics`. It uses temporary profiles in automatic mode and WebGL2. The screenshots stay in `apps/client/test-results/` until the next Playwright run. You can point to a packaged executable with `UNIVERSE_EXE`.

With Chromium installed through `pnpm --filter @universe/client e2e:install`, `pnpm desktop:test` checks startup without access to worlds and with audio muted, and the board with Steam sign-in, voting and copying the prompt. Separately, it tests the private room from earlier phases. It uses temporary profiles and shares ports with `pnpm e2e`, so the suites are run separately. [ADR 0015](adr/0015-character.md).

## Historical reference for phases 10 and 11

The following sections document the previous application. These options are left out of the playable version of phase 12.

### Playing with someone else

1. Open **PLAY → HOST GAME**. Choose a world from the library or a template. To bring a world from the browser to the desktop, export it as `.world` and import it from **LOCAL WORLDS**.
2. Leave **This computer only** to test with another client on the same computer. To play on the same network, select the private IPv4 of your network adapter. Port 0 picks a free port. Adjust the capacity and, if you want, enter an access password.
3. Press **Open room**. Share the address or code that appears. The code only contains the address. Share the password separately. The host must press **Join my game** to take a seat.
4. In the second client, open **PLAY → CONNECT TO SERVER**, paste the code, press **Check server**, review the permissions and join. If you use a browser, open the local development client over HTTP. An HTTPS page can block an HTTP room.
5. **Disconnect** leaves the room available for everyone else. **Close room** saves the multiplayer copy and disconnects everyone. Closing the Universe window also stops the server.

The room is private, admits guests and is left out of the directory. The password only controls entry. The HTTP/WebSocket transport is unencrypted, so use a trusted network. If the game does not appear, check the address, the network of both computers and the firewall permissions for the chosen port. For public servers, see the [operator's guide](SELF_HOSTING.md).

### Data and backups

On Windows, the data is in `%APPDATA%/Universe`. Make a copy of the folder with the application closed before switching computers.

- `library/worlds/<id>/` contains the index and up to 20 revisions of each single-player world. `library/library/meta.json` stores the template and the trash. The browser keeps its own library in IndexedDB.
- `hosted/<hash>/<id>/world.sqlite` and the `backup-*.sqlite` files belong to the server. Hosting an identical document again recovers its copy. Editing the original and saving it with different content produces another hash. Previous copies are kept and are not mixed with the single-player history. Deleting a world from the trash leaves its multiplayer copies on disk.
- The persistent world is saved. Players, transient entities and the race countdown are recreated when a room starts.

### Community and Steam OpenID

The single-player game and private rooms work without a platform. For COMMUNITY, CONTRIBUTE, the directory and servers with Steam, set `UNIVERSE_PLATFORM` in the application's environment to the same origin as the platform's `CLIENT_ORIGIN`, with no path or trailing slash. Use HTTPS except on localhost or 127.0.0.1. The origin must serve the `/api` routes. Steam sign-in opens in a separate window.

### Steamworks pending

The account is still identified by the SteamID64. Native integration requires a decision from the project owner and tests with real Steam.

1. Complete [Steam Direct and the App ID](https://partner.steamgames.com/doc/gettingstarted/appfee). Configure the application and a test depot for Windows, include the whole distribution and define the launch executable. Verify the SDK's native bindings with the Electron version before adding them.
2. For [Steamworks authentication](https://partner.steamgames.com/doc/features/auth), request a ticket with `ISteamUser::GetAuthTicketForWebApi` from the trusted process. Wait for the response and send the hexadecimal ticket to the platform over HTTPS. Validate it there with `ISteamUserAuth/AuthenticateUserTicket`, the App ID and the same service identity. Keep the publisher key on the server. Use only the verified SteamID64, check ownership where appropriate and issue the usual session. Cancel tickets that are no longer used and test rejections and expiry.
3. For the [Steam server browser](https://partner.steamgames.com/doc/api/ISteamMatchmakingServers), register and announce compatible servers through the server SDK. Query `RequestInternetServerList` with the App ID, cancel queries on exit and validate version, integrity hashes and permissions before joining.
4. For [Steam Datagram Relay](https://partner.steamgames.com/doc/features/multiplayer/steamdatagramrelay), implement a transport compatible with Steam Networking and test connection setup, identity and traffic between different networks. The current Colyseus transport uses WebSocket. Enabling the App ID does not by itself turn it into SDR traffic.

See also [ADR 0013](adr/0013-desktop.md).
