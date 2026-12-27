# MISSION: CREATE AN OPEN VIDEO GAME THAT THE COMMUNITY AND AI AGENTS CAN EXPAND

Act as a complete video game development team made up of:

* A senior software architect.
* A developer who is an expert in 3D engines (specialized in Babylon.js).
* A frontend and backend developer.
* A game designer.
* A multiplayer and distributed systems engineer.
* A specialist in tools for AI agents.

Your mission is to design and build the first working version of a video game whose main feature is that the players themselves and their artificial intelligence agents can modify, extend and create the video game through code contributions.

I don't want a conventional video game. I want to build a platform where the community can collectively create a universe of video games.

## 1. PRODUCT VISION

The game starts as a practically empty canvas.

Initially there must be no mandatory theme, no survival system, no combat, no crafting, no character classes and no progression.

The idea is for the community to decide what kind of video game it wants to build.

A player could propose:

* Creating a building system.
* Adding creatures.
* Creating a combat system.
* Creating a survival mode.
* Creating an RPG mode.
* Creating a story mode.
* Creating a competitive multiplayer mode.
* Creating a persistent world.
* Creating new physics rules.
* Creating new game systems.

Players can use AI agents to develop these proposals.

The result must be an extremely modular platform where different types of video games, worlds and experiences can coexist.

The community must not only be able to add content: it must also be able to create complete systems, mechanics and game modes.

## 2. FUNDAMENTAL PRINCIPLE: EVERYONE BUILDS THE GAME TOGETHER

The project must include a contribution system inspired by Git and GitHub, but integrated directly into the video game.

Players should not need to know Git to take part.

The system must work like this:

1. A player has an idea.
2. They create a proposal from the game.
3. They can assign an AI agent to implement it.
4. The agent works on an experimental branch.
5. The agent develops the feature.
6. Automated tests are run.
7. A playable version is generated to try out the proposal.
8. The community can try it and vote.
9. If it is approved and passes the technical validations, it is integrated into the main branch.
10. The new feature becomes part of the official video game.

The `main` branch represents the official version of the universe.

Not everything should be merged into `main` automatically. Proposals must pass the community process and the technical checks.

## 3. TECHNICAL ARCHITECTURE

Design an architecture that is modular, scalable and ready for AI agents to work on.

**3D engine (decision made): Babylon.js.**

### Client

* TypeScript.
* Babylon.js as the 3D engine, using the modular ES packages (`@babylonjs/core`, `@babylonjs/loaders`, `@babylonjs/gui`, `@babylonjs/materials`) to allow tree-shaking.
* Prefer `WebGPUEngine` with automatic fallback to `Engine` (WebGL2).
* React for the interfaces outside the 3D world (menus, COMMUNITY, CONTRIBUTE, SETTINGS); `@babylonjs/gui` only for in-world interface.
* `@babylonjs/inspector` in development only.
* Vite for development and builds.

### Physics

* Havok through the Babylon.js V2 physics system (`@babylonjs/havok`), because of its native integration with the engine (bodies, aggregates and character controller).
* Rapier as an alternative to evaluate if authoritative simulation on the server needs strict determinism.
* Physics must sit behind an interface of our own so that the implementation can be swapped.

### Backend

* Node.js.
* REST API or WebSockets as appropriate.
* PostgreSQL for persistent data.
* Redis when needed for sessions and real-time communication.
* Babylon.js `NullEngine` to run scene logic and tests without a GPU (server and CI).

### Multiplayer

* Design an architecture ready for multiplayer.
* Evaluate Colyseus for rooms, synchronization and session management.
* Keep the world instances separate.

### Distribution

* Prepare the project to be packaged as a desktop application.
* Use Electron initially if it proves suitable.
* Keep the possibility of distributing it on Steam.

### Accounts

* Everything related to accounts works only through Steam: a player's identity is their Steam account (SteamID).
* There is no registration of our own, no user passwords, no email and no other sign-in providers.
* Playing solo or on a private server without authentication does not require an account. Voting, proposing, using the agent API, operating a public server or joining one does.

Babylon.js is a closed decision. The remaining technologies are not immovable requirements: if you find a clearly better alternative, justify the decision before adopting it.

## 4. THE ENGINE MUST BE NEUTRAL

This is one of the most important decisions in the project.

Do not start by building a survival game, a sandbox with crafting or an RPG.

Build a neutral base.

The first version must include only the essential systems:

* 3D rendering (Babylon.js).
* Camera.
* Player controls.
* Basic movement.
* Basic physics.
* Entity system.
* Scene management.
* Component system.
* Asset loading (glTF/GLB through `@babylonjs/loaders`).
* Basic interface.
* Saving and loading worlds.
* Extension architecture.

The initial world must be simple, empty and editable.

Do not add game mechanics that are not necessary to demonstrate the architecture.

## 5. PLUGIN AND GAME MODE SYSTEM

Extensibility is the heart of the project.

Design three levels:

### Level 1: Content

Allow the creation of:

* Objects.
* Models.
* Materials.
* Textures.
* Terrains.
* Buildings.
* Creatures.
* Environments.

### Level 2: Game systems

Allow the creation of:

* Inventories.
* Building.
* Combat.
* Crafting.
* Dialogues.
* Quests.
* Progression.
* Economy.
* Artificial intelligence for NPCs.

### Level 3: Complete game modes

This level is especially important.

An agent must be able to create a game mode that completely changes the experience.

For example:

**RPG mode**

* Characters.
* Attributes.
* Experience.
* Quests.
* Dialogues.
* Inventories.
* Progression.

**Story mode**

* Campaigns.
* Chapters.
* Cutscenes.
* Characters.
* Narrative.
* Events.

**Competitive multiplayer mode**

* Teams.
* Matches.
* Rules.
* Victory conditions.
* Leaderboards.

**Survival mode**

* Resources.
* Building.
* Needs.
* Creatures.
* Progression.

Each Game Mode must be able to define its own rules, systems, interface and victory conditions.

A Game Mode must not be limited to changing the parameters of an existing mode. It must be able to bring in new systems.

Plugins must be isolated and subject to permissions and validations. Never run arbitrary community code with unlimited access to the system. Plugins must not access Babylon.js objects directly: they interact with the world through the engine API.

## 6. PROPOSAL AND VOTING SYSTEM

Create a section called COMMUNITY inside the game.

It must allow players to:

* Browse proposals.
* See proposals in development.
* Review changes pending approval.
* Try experimental versions.
* Vote on proposals.
* Check results.
* Check the history of approved changes.

Each proposal must show:

* Name.
* Description.
* Author.
* Participating agent or agents.
* Category.
* Status.
* Video or playable preview.
* Changes made.
* Tests passed.
* Number of votes.
* Approval percentage.

The system must support different types of proposals:

* Content.
* Mechanics.
* Systems.
* Game Modes.
* Architecture changes.

Implement a first version of the voting system with these configurable rules:

* One Steam account equals one vote.
* Each user can vote once per proposal.
* Votes can be changed before voting closes.
* AI agents cannot vote.
* Proposals need a minimum turnout.
* Fundamental changes to the engine need higher approval requirements than content changes.

It must be possible to modify the percentages and thresholds from the server configuration.

## 7. BRANCH AND VERSIONING SYSTEM

Design a flow inspired by Git:

* **main**: contains the official universe.
* **experimental**: contains the features that are in development or pending validation.
* **community worlds**: allows the creation of independent worlds and experiences that do not need to be merged into the main universe.

Each contribution must be able to:

* Create a branch.
* Modify code.
* Add assets.
* Run tests.
* Generate a preview.
* Create an integration proposal.
* Receive votes.
* Be merged if it is approved.

Separate the game code from the persistent data of the worlds.

An engine update or a new mechanic must never accidentally delete players' progress, buildings or data.

Implement versioning, migrations and rollback mechanisms.

## 8. VIDEO GAME INTERFACE

Design an interface that is minimalist, modern and easy to use.

The initial menu must include:

* PLAY
* COMMUNITY
* CONTRIBUTE
* SETTINGS

**PLAY**: lets players enter the main universe or explore other worlds and game modes.

**COMMUNITY**: lets players browse proposals, vote, discover new features and check the history of the universe.

**CONTRIBUTE**: lets players create proposals, connect AI agents and check the progress of contributions.

**SETTINGS**: game configuration.

The visual look must convey that the player is entering a universe that is still being built.

Avoid a generic survival video game aesthetic.

## 9. ARTIFICIAL INTELLIGENCE AGENTS

The system must be designed so that external agents can contribute to development.

Prepare an API and documentation so that an agent can:

1. Read the project documentation.
2. Look up the available APIs.
3. Explore the existing systems.
4. Create a proposal.
5. Create a working branch.
6. Modify authorized files.
7. Add plugins.
8. Run tests.
9. Start an experimental instance.
10. Receive test results.
11. Create an integration request.

Agents must have access to structured tools and documentation.

Agents have no account of their own: they act with tokens that a person creates from their Steam account, and they never vote.

Create an `AGENTS.md` file that explains how to work on the project.

Also create architecture documentation and plugin examples.

## 10. SECURITY AND STABILITY

The system must protect the main universe.

Implement from the start:

* Sandbox for plugins.
* Capability-based permissions.
* Validation of contributions.
* Automated tests (including headless tests with the Babylon.js `NullEngine`).
* Resource limits.
* Version control.
* Changelog.
* Protection of persistent data.
* Rollback of updates.
* Separation between experimental code and official code.

Community votes cannot bypass the security validations.

## 11. WHAT YOU MUST BUILD FIRST

Do not try to develop the whole project at once.

I want you to build a working MVP that demonstrates the concept.

The MVP must include:

1. A working 3D client with Babylon.js.
2. An empty initial world.
3. A character that can move.
4. A basic entity and component system.
5. A plugin system.
6. An example plugin that adds a feature.
7. An interface with PLAY, COMMUNITY, CONTRIBUTE and SETTINGS.
8. A proposal system.
9. A working voting system.
10. A first integration of the contribution flow with Git.
11. A documented API for agents.
12. An architecture ready to incorporate multiplayer and Game Modes.

To demonstrate extensibility, create an example plugin that adds a simple mechanic without modifying the engine core.

Also create an independent demonstration Game Mode, even if it is very simple.

## 12. WAY OF WORKING

Before programming:

1. Inspect the existing repository.
2. Check which technologies and files exist.
3. Define the architecture.
4. Identify the technical risks.
5. Divide the work into phases.
6. Document the important decisions.

Then start implementing.

Do not limit yourself to producing documentation, diagrams or visual prototypes.

I want working code.

Work in phases and check that each phase works before continuing.

Do not leave simulated features or unimplemented buttons without clearly saying so.

If a feature cannot be implemented yet, document what is missing and why.

At the end of each phase:

* Run the tests.
* Check that the project compiles.
* Fix the errors.
* Update the documentation.
* Summarize what works and what is still pending.

## 13. EXPECTED FINAL RESULT

I want the result to be the beginning of a platform where:

* Players create ideas.
* AI agents develop those ideas.
* The community tries them and votes.
* Approved proposals are integrated into the official universe.
* Players can create independent worlds.
* Completely different game modes can be developed.
* The video game can evolve indefinitely.

The central idea is:

**We are not creating a video game with modding tools. We are creating a video game whose purpose is to let players and their AI agents build the video game itself.**

Prioritize this vision in every architectural decision.

Start by inspecting the repository and building the first runnable version of the MVP.
