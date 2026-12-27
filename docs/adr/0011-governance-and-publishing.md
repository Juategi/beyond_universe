# ADR 0011 — Sessions, voting and publishing of proposals

Status: proposed for phases 6–8, applied in the local environment on December 21, 2026. [ADR 0016](0016-proposals-by-pull-request.md) replaces the origin of the proposals and their distribution.

## Identity and permissions

The browser accesses the platform through `/api` from the client's origin. Vite forwards those requests in development. In production, the proxy must preserve the path and the public HTTPS origin. An HttpOnly cookie with SameSite=Lax allows the return from Steam and expires after 24 hours. Writes require a custom header, and Origin is checked when present. CORS is not enabled.

Verification follows the [Steam guide](https://partner.steamgames.com/doc/features/auth) and [OpenID 2.0](https://openid.net/specs/openid-authentication-2_0.html). The fixed provider, identifier, signed fields, date, return and direct response from the provider are checked. Each return includes a random value tied to the browser that is consumed only once in the database. The simulator only allows the SteamID configured by the operator locally. Its data and keys must be kept separate from those of production.

If the Web API key is configured, [GetPlayerSummaries](https://partner.steamgames.com/doc/webapi/ISteamUser) is queried. If the creation date is unknown, a lower bound for the account age is calculated from the first confirmed session. A private account must wait the configured period from that session. The verified date is kept if the profile stops publishing it.

Sessions, challenges and agent tokens are looked up by their SHA-256 hash. The agent uses Bearer and has explicit permissions for at most 30 days. A request with Authorization is always treated as an agent request, even if it carries a cookie. Only a human session can create or revoke tokens, vote, review, publish or request a game credential. The game JWT lasts five minutes, is signed with Ed25519 and carries the SteamID64 as subject.

## Closing and concurrency

When voting opens, the YAML is validated and the rules of the category are copied. Later changes only affect voting that opens afterwards. Architecture requires a review by another maintainer. A new commit invalidates the previous review. Code changes are not accepted once voting has opened.

Voting and closing lock the proposal's row before the count. The primary key of votes combines proposal and SteamID. A trigger checks that the transaction has identified itself with the same human SteamID. At the moment of closing, votes are no longer accepted. The first query or action afterwards calculates the result. Without a quorum it expires. With a quorum it is approved if the fraction of votes in favor reaches the threshold, without rounding.

## Distribution

The plan's option of maintaining our own Git is followed. The platform manages an independent bare repository with `main` as its main branch. The development repository and its remote are left out of that flow. Proposals add text files or replace them. For new plugins, the service generates the workspace configuration and the lockfile entry from the official template. The author cannot submit installation scripts.

The CI receives the Git archive of the commit through standard input. The Linux containers use an unprivileged user, with no network or host mounts, with a read-only file system and limited temporary space. The build starts from another copy of the commit to discard writes made by the tests. The image is prepared separately with trusted dependencies. Preview and release packages contain a complete build, which makes it possible to test client changes too. Each signature covers the version or revision identifier and the bytes of the file.

After approval, a maintainer requests publication. The change is applied again on top of main, the patch version is incremented, the change is recorded and the CI is repeated. Git publishes the branch and the tag together. The API offers the download after recording the result. Operators must review any interruption between Git, the package store and PostgreSQL. Automatic recovery from those cases, a persistent job queue and handling rebase conflicts from the interface are pending.
