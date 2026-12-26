# AGENTS.md — El proyecto Universe y cómo trabajar en él

Guía para agentes de IA (y personas) que contribuyen al universo. Explica qué es el proyecto, cada una de sus partes y las reglas de trabajo. Léela entera antes de modificar nada. El estado actual y lo que queda por hacer están en [PROGRESO.md](PROGRESO.md).

> **Fase 13 vigente.** El juego de web y escritorio abre directamente `apps/client/src/Player.tsx`, con un humano animado, suelo, cámara y el tablón de propuestas (tecla P). Lo demás lo añade la comunidad mediante pull requests votadas. Si trabajas en una de ellas, puedes ampliar el juego con lo que pida tu persona, y solo con eso. Sin ese encargo, no añadas mecánicas, objetos, menús ni audio por iniciativa propia. Consulta [CONTRIBUTING.md](CONTRIBUTING.md) y el [ADR 0016](docs/adr/0016-propuestas-por-pull-request.md).
>
> Las siguientes secciones describen también los subsistemas de fases anteriores, conservados para desarrollo y pruebas de regresión en `workshop`. No forman parte del juego que se abre. Consulta el [ADR 0015](docs/adr/0015-personaje.md).

## 1. Qué es Universe

Universe es un videojuego 3D cuyo propósito es que **los jugadores y sus agentes de IA construyan el propio juego**. El motor ofrece un mundo, un personaje y herramientas. Las mecánicas, los modos de juego y el contenido los añade la comunidad como **plugins** y **Game Modes**, mediante propuestas que se votan.

Ideas que guían todo el diseño:

- **Motor neutral.** El núcleo no tiene combate, inventario, vida ni puntuación. Todo eso es una extensión.
- **Los plugins nunca tocan el motor gráfico.** Describen el mundo con datos (entidades y componentes) y el núcleo los traduce a Babylon.js. Así se pueden aislar en un sandbox, serializar, enviar por red y probar sin GPU.
- **Todo el estado del mundo es serializable** (JSON validado con Zod).
- **El mismo código corre en solitario y en servidor.** Un mundo de un jugador es un «servidor local» sin red.
- **Multijugador autohosteado.** Los servidores de juego los alojan los jugadores; el proyecto no opera infraestructura de juego.
- **Cuentas solo de Steam.** La identidad de una persona es su SteamID64.
- **Nada simulado sin avisar.** Lo que no funciona aún se marca como «pendiente» en la interfaz y en la documentación.

Tecnología: TypeScript estricto en un monorepo pnpm + Turborepo; Babylon.js 9 (WebGPU con WebGL2 de reserva) y física Havok; React 19 + Vite para la interfaz; Fastify para los servicios; Zod para validar; Vitest para los tests.

Documentos de referencia:

| Documento                                    | Contenido                                                   |
| -------------------------------------------- | ----------------------------------------------------------- |
| [docs/PROMPT.md](docs/PROMPT.md)             | La visión y los requisitos originales del proyecto          |
| [docs/PLAN.md](docs/PLAN.md)                 | El plan completo: decisiones, arquitectura y las fases 0–12 |
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | La arquitectura vigente y qué funciona en cada fase         |
| [docs/PLUGINS.md](docs/PLUGINS.md)           | Guía para escribir plugins y Game Modes                     |
| [docs/adr/](docs/adr/)                       | Decisiones razonadas (ADR 0001–0017)                        |
| [PROGRESO.md](PROGRESO.md)                   | Fase actual, lo hecho, lo pendiente y los límites conocidos |

## 2. Quién opera qué

| Pieza                                                                | Quién la opera | Estado                                        |
| -------------------------------------------------------------------- | -------------- | --------------------------------------------- |
| Servidor de votos (acceso con Steam y votos de las pull requests)    | El proyecto    | En otro repositorio (ADR 0017)                |
| Plataforma de las fases 6–8 (propuestas, API de agentes, directorio) | El proyecto    | Solo en `workshop`, sin desplegar             |
| Repositorio, propuestas y CI                                         | El proyecto    | Pull requests de GitHub (ADR 0016)            |
| Directorio de servidores públicos (solo un listado)                  | El proyecto    | Latido autenticado y caducidad en 60 segundos |
| Servidores de juego y sus mundos                                     | Los jugadores  | Colyseus, Havok, plugins aislados y SQLite    |
| Mundos de un jugador                                                 | El jugador     | IndexedDB en web y archivos en escritorio     |

El coste de infraestructura del proyecto no crece con el número de jugadores, solo con la actividad de la comunidad.

## 3. Mapa del repositorio

La última columna corresponde al flujo de propuestas de las fases 6–8, que solo sigue en `workshop`. Una pull request puede tocar cualquier ruta que necesite, y un mantenedor la revisa antes de integrarla.

| Ruta                      | Qué contiene                                       | ¿Puede tocarlo una propuesta?   |
| ------------------------- | -------------------------------------------------- | ------------------------------- |
| `apps/client`             | Cliente del juego (Vite + React + motor)           | Solo propuestas de arquitectura |
| `apps/platform`           | API de gobernanza (Fastify)                        | Solo propuestas de arquitectura |
| `apps/desktop`            | Electron, biblioteca en archivos y salas privadas  | Solo propuestas de arquitectura |
| `apps/dedicated-server`   | Servidor de juego autohosteable (CLI)              | Solo propuestas de arquitectura |
| `packages/engine`         | ECS, formato de mundo, render, física, editor      | Solo propuestas de arquitectura |
| `packages/plugin-sdk`     | API pública para autores de plugins                | Solo propuestas de arquitectura |
| `packages/plugin-runtime` | Host de plugins: sandbox, validación, Game Modes   | Solo propuestas de arquitectura |
| `packages/plugin-tools`   | CLI `universe-plugin build`                        | Solo propuestas de arquitectura |
| `packages/protocol`       | Protocolo de red y esquema de `server.yaml`        | Solo propuestas de arquitectura |
| `packages/shared`         | Versión del universo, semver, esquemas comunes     | Solo propuestas de arquitectura |
| `packages/contrib`        | Reglas de rutas por categoría de propuesta         | Solo propuestas de arquitectura |
| `plugins/<id>/`           | Plugins de contenido y sistemas                    | Sí, solo su propia carpeta      |
| `gamemodes/<id>/`         | Game Modes                                         | Sí, solo su propia carpeta      |
| `worlds/`                 | Mundos semilla                                     | Propuestas de contenido         |
| `infra/`                  | `docker-compose` con PostgreSQL para la plataforma | Solo propuestas de arquitectura |
| `docs/`                   | Visión, plan, arquitectura, guías y ADR            | Según lo que documente          |

Las reglas exactas de rutas están implementadas en `packages/contrib/src/paths.ts` (`checkProposalPath`).

Grafo de dependencias:

```
client ─► engine ─► @babylonjs/core, havok, loaders, materials
client ─► plugin-runtime ─► engine, plugin-sdk, shared
client ─► worlds, plugins/jump-pads, gamemodes/checkpoint-race (bundle + manifiesto)
plugins/*, gamemodes/* ─► plugin-sdk (y plugin-tools para construir)
platform ─► shared, contrib, plugin-sdk
desktop ─► Electron, cliente compilado, engine/storage, engine/files, protocol, servidor dedicado
dedicated-server ─► engine, plugin-runtime, plugin-sdk, protocol, shared, Colyseus, isolated-vm
client ─► protocol, @colyseus/sdk
platform ─► protocol
contrib (sin dependencias internas)
```

### El servidor de votos está en otro repositorio

Se llama [`beyond_universe_votes`](https://github.com/Juategi/beyond_universe_votes), es privado y pertenece al mantenedor (ADR 0017). Aquí no hay código suyo.

- **Dónde está.** En el equipo del mantenedor, en la carpeta `beyond_universe_votes`, junto a la carpeta principal de este repositorio. Si falta, se descarga con `gh repo clone Juategi/beyond_universe_votes`. Una copia de trabajo de `.claude/worktrees` no la tiene al lado.
- **Qué contiene.** El acceso con Steam, los votos, su base de datos, la composición de Docker que sirve el juego web y los votos, y las copias de seguridad. Su `README.md` explica cómo arrancarlo, actualizarlo y publicarlo.
- **Cuándo tocarlo.** Solo si el mantenedor lo pide. Se espera que siempre sea igual. Si trabajas en una propuesta no lo necesitas ni tendrás acceso, y te basta con el servidor ficticio (`pnpm --filter @universe/client votes`).
- **Si cambia el formato de `/api`.** Actualiza primero ese servidor (`src/github.ts` y `src/votes.ts`) y después este repositorio (`packages/shared/src/pulls.ts` y `apps/client/e2e/votes.mjs`). Allí, `pnpm test:local` comprueba que el juego de `main` se entiende con él.
- **Despliegue local.** Sirve el juego de `main` en http://localhost:5170. No se actualiza solo. Para publicar un cambio del juego, ejecuta allí `docker compose up -d --build --wait`.

## 4. Cada parte en detalle

### 4.1 `packages/engine` — el motor

El núcleo del juego. No sabe nada de plugins concretos ni de mecánicas: solo entidades, componentes y sistemas.

- **ECS** (`src/ecs/`)
  - `World`: entidades numéricas con componentes de datos. Cada componente se valida con su esquema Zod al añadirlo.
  - Consultas (`query`), eventos de alta y baja (`onAdded`, `onRemoved`) y recursos tipados (`defineResource`).
  - **Entidades transitorias** (los personajes de los jugadores, lo que crean los plugins): no se guardan con el mundo.
  - **Componentes huérfanos**: los que el motor no sabe interpretar (plugin ausente, versión desconocida). Se conservan intactos y se vuelven a escribir al guardar.
  - `defineComponent("espacio:Nombre", schema, { version, migrations })`: cada componente tiene versión y migraciones paso a paso (n → n+1).
- **Scheduler** (`src/ecs/scheduler.ts`)
  - Fases `pre` (una vez por frame: entrada), `fixed` (paso fijo de 1/60 s: simulación) y `frame` (después de los ticks: cámara y render).
  - Como mucho 5 ticks por frame. En pausa (modo edición) no hay ticks fijos.
  - `SystemOrder` fija el orden de referencia de los sistemas del núcleo.
- **Componentes del núcleo** (`src/components/core.ts`):
  - `core:Transform`: posición, rotación (cuaternión) y escala.
  - `core:Name`.
  - `core:Renderable`: forma (`box`, `sphere`, `cylinder`, `capsule`, `torus` o `model` glTF), material (`standard`, `grid`, `wireframe`) y visibilidad.
  - `core:PhysicsBody`: estático, dinámico o animado.
  - `core:CharacterController`, `core:PlayerControlled` y `core:SpawnPoint`.
- **Formato de mundo** (`src/world-format/document.ts`): documento `universe.world` v1.
  - Metadatos, `settings` (gravedad, cielo, luces, `killZ`), `gameMode`, `rules` y `plugins`. Este último es el lockfile del mundo, con versiones exactas.
  - Entidades con `{ v, data }` por componente.
  - Al cargar se migra lo que se puede y lo demás queda como huérfano. Los errores se explican en español.
- **Persistencia** (`src/storage/`): `WorldStore` guarda cada versión como **revisión inmutable** (se conservan 20) sobre un backend clave-valor: memoria, IndexedDB (navegador) o archivos con escritura atómica (Node y escritorio; `@universe/engine/node`). La entrada `@universe/engine/storage` exporta el almacén y `parseWorldDocument` sin Babylon, para el menú del cliente; un test impide que arrastre Babylon.
- **Render** (`src/babylon/`): `RenderBridge` crea y actualiza mallas de Babylon a partir de los componentes. Los modelos glTF solo se admiten con rutas relativas o URIs `data:` (`isAllowedAssetUrl`).
- **Física** (`src/physics/`): Havok detrás de la interfaz `PhysicsPort`.
  - El paso lo da el scheduler, no `scene.render()`, para que cliente y servidor simulen igual.
  - `addVelocity` y `applyImpulse` sirven para lanzar personajes y cuerpos.
- **Sistemas** (`src/systems/`):
  - `CharacterSystem`: personaje con `PhysicsCharacterController` (caminar, correr, saltar, control en el aire, vuelta al punto de aparición por debajo de `killZ`).
  - `PhysicsSystem`.
  - `FollowCamera`: tercera persona en juego, cámara libre en edición. `setControls` aplica la sensibilidad y la inversión del eje vertical elegidas en SETTINGS.
  - `LocalInputSystem`.
- **Entrada** (`src/input/`): acciones abstractas (`move`, `jump`, `sprint`, `yaw`) en el recurso `PlayerInputs`, nunca teclas. Es lo que viajará al servidor en multijugador.
- **Runtime** (`src/runtime.ts`): une todo lo anterior. `createRuntime({ renderer, havok, world, registry? })`, `spawnPlayer`, `setMode("play" | "edit")`, `step(n)` (tests y servidor), `start()` (bucle del navegador) y `save()`.
- **Editor** (`src/editor/`): toda edición pasa por `Editor`, que da validación y deshacer/rehacer (`place`, `placePrefab`, `update`, `remove`, `duplicate`, `removeComponent`, `undo`, `redo`), además de gizmos y selección con clic.
- **Sin GPU**: `createHeadlessRenderer()` (Babylon `NullEngine`) y `loadHavokForNode()` permiten probar la lógica de escena en Node.

### 4.2 `packages/plugin-sdk` — la API para autores

Lo único que puede importar un plugin.

- `definePlugin`, `component` (componentes con Zod), `defineSystem` (consultas por nombre y `onTick`), prefabs para el editor.
- `defineGameMode` con `rules`, `onStart`, `onPlayerJoin` / `onPlayerLeave`, `checkVictory` y `onEnd`.
- `PluginContext` (`ctx`):
  - `world`: `create`, `set`, `remove`, `destroy`, `resolve`.
  - `physics`: `addVelocity`, `impulse`.
  - `input.get`, `players.list`.
  - `ui.setHud` / `ui.setScreen` y `net.broadcast` para avisos de sala.
  - `log` / `warn`, más `tick`, `time` y `fixedDt`.
- UI declarativa (`ui.text`, `ui.timer`, `ui.progress`, `ui.button`, `ui.list`, `ui.row`, `ui.column`).
- `CAPABILITIES`, el esquema del manifiesto `plugin.json` (`pluginManifestSchema`), `CapabilityError`.
- Tipos y nombres de los componentes del núcleo (`CORE`, `TransformData`…). Un test comprueba que coinciden con el motor.
- Reexporta `z` (Zod).

### 4.3 `packages/plugin-runtime` — el host de plugins

Ejecuta los plugins de forma aislada y decide qué cambios llegan al mundo. Detalles en ADR 0007 y 0008.

- **Sandbox**: un Web Worker por plugin en el navegador y `worker_threads` en Node para tests e `isolated-vm` en el servidor dedicado.
  - El código del plugin es un bundle CommonJS evaluado con un `require` que solo resuelve el SDK y Zod.
  - Se eliminan del ámbito global la red, el almacenamiento y los workers.
- **Protocolo** (`protocol.ts`): mensajes validados con Zod.
  - En cada tick, el host envía una instantánea con solo las consultas que declaró el plugin.
  - El plugin responde con un lote de comandos, que se aplica al principio del tick siguiente (un tick de latencia).
- **Validación**: cada comando se comprueba contra las capacidades concedidas, la propiedad de la entidad, el esquema del componente, el límite de entidades y el rango de los vectores. La UI y los resultados de partida también se validan.
- **Vigilancia**:
  - Un bucle infinito en `onTick` (1 s) o en `onLoad` (3 s) detiene solo ese plugin.
  - Superar el presupuesto por tick de forma continuada → aviso y, después, desactivación.
  - Errores continuados o mensajes mal formados → desactivación.
- **Esquemas de componentes**: el plugin envía JSON Schema y el host solo acepta un subconjunto seguro (`schema.ts`), que convierte a Zod. El editor genera los formularios con la misma descripción.
- **Lockfile** (`resolve.ts`): `resolvePlugins` decide qué cargar a partir de `plugins` del mundo y del catálogo. Además, se verifica la integridad del código (`sha256-…`).
- **Game Modes**: solo se carga el que elige el mundo, con sus reglas. `host.match` expone el estado de la partida (`none`, `running`, `ended` o `failed`), y `host.ui()` y `host.uiAction()` conectan con la interfaz.
- Permisos por tipo de plugin (`permissions.ts`): `world.write:any` solo se concede a Game Modes.

### 4.4 `packages/plugin-tools` — `universe-plugin build`

CLI en JavaScript sin compilar (funciona antes de construir el monorepo).

- Valida `plugin.json` y que la carpeta se llame como el `id`.
- Empaqueta `src/index.ts` con esbuild en CommonJS, sin más imports que el SDK y Zod. Un import de Node o de npm hace fallar el build.
- Limita el tamaño del bundle.
- Escribe `dist/index.js` y `dist/meta.json` con la huella de integridad.

### 4.5 `plugins/jump-pads` — plugin de ejemplo

Plataformas que lanzan hacia arriba a jugadores y objetos dinámicos.

- Componente `jump-pads:JumpPad` (fuerza y espera) y prefab «Plataforma de salto».
- Capacidades: `world.read` y `physics.impulse`.
- La geometría de la zona de salto está en `src/pads.ts`, con tests unitarios.
- No hay ni una línea suya en el motor.

### 4.6 `gamemodes/checkpoint-race` — Game Mode de ejemplo

Carrera por anillos de control.

- Componente `checkpoint-race:Checkpoint` (orden y radio) y prefab «Anillo de control» (toroide vertical).
- Reglas: vueltas, cuenta atrás y tiempo límite.
- Partida:
  - Cuenta atrás con el jugador retenido en la salida (por eso usa `world.write:any`, solo disponible para Game Modes).
  - Marcador sobre el siguiente anillo y HUD con cronómetro.
  - Termina en victoria con tiempo y parciales, o sin ganador si se agota el tiempo.
- La lógica de carrera es una función pura (`src/race.ts`) con tests.

### 4.7 `worlds/` — mundos semilla

- `genesis.world.json`: suelo con retícula, punto de aparición, bloque, rampa, caja dinámica, marcadores de escala y una plataforma de salto. Es el modo libre.
- `circuito.world.json`: el circuito de `checkpoint-race`. Tiene cuatro anillos; el tercero está sobre una plataforma alta a la que solo se llega con la plataforma de salto (ruta probada con física real).

### 4.8 `apps/client` — el cliente

Vite + React. El motor se descarga solo al entrar en un mundo.

- **Menú principal** (`src/App.tsx`): PLAY, SETTINGS, COMMUNITY y CONTRIBUTE activos. Escape vuelve atrás en los menús.
- **PLAY**: MUNDOS LOCALES, CONECTAR A SERVIDOR y EXPLORAR SERVIDORES. Se revisan versiones, huellas y permisos antes de entrar.
- **Mundos locales** (`src/menu/WorldsScreen.tsx`, `src/library/`, ADR 0010):
  - `WorldLibrary` une los mundos guardados con los mundos semilla (`src/library/templates.ts`) que aún no se han guardado.
  - Crear desde una plantilla, renombrar, duplicar, exportar, importar (siempre como mundo nuevo) y papelera. Cada cambio es una revisión nueva.
  - Solo se borra para siempre desde la papelera y con confirmación.
- **SETTINGS** (`src/settings.ts`, `src/menu/SettingsScreen.tsx`): renderizado, resolución, sombras, cielo, niebla, FPS, sensibilidad e inversión de la cámara. Se guardan en `localStorage` validados con Zod y se aplican al entrar en un mundo. Reasignar teclas y el audio están pendientes.
- **Pantalla de juego** (`src/game/GameScreen.tsx`):
  - Tab alterna entre JUGAR y EDITAR.
  - Guardar (Ctrl+S) crea revisiones en IndexedDB o en archivos desde escritorio.
  - Historial, Exportar e Importar (`.world`) y Restablecer.
  - Aviso al salir con cambios sin guardar.
- **Editor**: paleta (primitivas y prefabs de plugins), gizmos, inspector (incluye formularios generados para componentes de plugins y los datos huérfanos visibles) y atajos.
- **Plugins** (`src/game/plugins.ts`, `PluginsDialog.tsx`):
  - Catálogo de plugins oficiales con su huella.
  - Activar o quitar plugins del mundo, elegir el modo de juego y editar sus reglas.
  - Estado, capacidades, consumo y registro de cada plugin.
- **UI de plugins** (`PluginUi.tsx`): HUD y pantallas declarativas, más la pantalla final de partida («Repetir», «Seguir explorando», «Menú»).
- **Propuestas** (`src/proposals/`, ADR 0016), dentro del juego y sin pasar por el menú:
  - `Proposals.tsx` muestra el tablón de pull requests con un voto por persona, y la pestaña para copiar el prompt.
  - `board.ts` pide los datos al servidor de votos y, si no responde, lee GitHub sin votos. El servidor está en [`beyond_universe_votes`](https://github.com/Juategi/beyond_universe_votes) (ADR 0017). `e2e/votes.mjs` es uno ficticio para las pruebas y el desarrollo.
  - `agent-prompt.md` es el prompt para los agentes. Un test comprueba que coincide con la plantilla y con `check-pr.mjs`.
- **Depuración**:
  - `?renderer=null` usa `NullEngine` para probar la interfaz sin GPU.
  - En desarrollo, `window.__universe` expone `runtime`, `editor` y `host`.

### 4.9 `apps/platform` — la plataforma de gobernanza

Fastify con OpenAPI. Solo se usa en `workshop` y no se despliega. Los votos del tablón no pasan por aquí.

- Steam OpenID, sesión HttpOnly, identidad Ed25519, propuestas, votos y tokens de agente con permisos en PostgreSQL. `pnpm db:up` prepara la base local. Las migraciones se aplican al arrancar.
- `/health`, `/docs`, `/docs/json`, rutas REST bajo `/api` y servidor MCP stdio. El directorio público usa `/api/servers` y credenciales revocables por operador.
- Para trabajar en propuestas lee [docs/AGENT_API.md](docs/AGENT_API.md). La publicación usa un repositorio bare independiente. No apuntes `UNIVERSE_REPO` al directorio de desarrollo.

### 4.10 `apps/dedicated-server` — el servidor autohosteable

- CLI `universe-server --config server.yaml`, con un ejemplo en `server.example.yaml`.
- Valida la configuración con mensajes legibles y expone `GET /health` y `GET /info` (nunca la contraseña ni las listas de SteamID).
- Una sala Colyseus por proceso, simulación autoritativa con Havok y plugins en `isolated-vm`. El cliente de red recibe datos y HUD por jugador. Guarda en SQLite mediante `WorldStore`. Consulta [SELF_HOSTING](docs/SELF_HOSTING.md) y [ADR 0012](docs/adr/0012-servidor-autohosteado.md).

### 4.11 `packages/protocol`, `packages/shared`, `packages/contrib`

- **protocol**: `PROTOCOL_VERSION` y `serverConfigSchema` (`server.yaml`).
  - `visibility`: `private`, `unlisted` o `public`.
  - `maxPlayers`, `password` de acceso (no es una cuenta) y `plugins`.
  - `auth`: `steam` o `none` (`none` no está permitido en servidores públicos).
  - `admins` y `whitelist` por SteamID64.
  - `toPublicServerInfo` nunca expone datos privados.
- **shared**: `UNIVERSE_VERSION`, `parseVersion`, `isCompatible` (semver: mismo major, o mismo minor en 0.x) y el esquema de `/health`.
- **shared** también contiene `pulls.ts`, con el repositorio de GitHub, la lectura de las pull requests y el formato del tablón.
- **contrib**: `bin/check-pr.mjs` comprueba el título y la descripción de una pull request. `checkProposalPath`, que decide qué rutas puede modificar cada categoría de propuesta.
  - `content`: assets del plugin y `worlds/`.
  - `mechanic` y `system`: su plugin.
  - `gamemode`: su Game Mode.
  - `architecture`: `packages/` y `apps/`.

### 4.12 `apps/desktop` — aplicación de escritorio

- Electron carga el cliente local con sandbox y un puente limitado. Los mensajes de la biblioteca y el servidor se validan en el proceso principal. Mantén la navegación remota en ventanas sin preload.
- La biblioteca usa `@universe/engine/files` y `WorldStore`. HOSTEAR PARTIDA abre una copia privada independiente en SQLite usando el servidor dedicado en un proceso hijo de Node. Consulta [DESKTOP](docs/DESKTOP.md) y [ADR 0013](docs/adr/0013-escritorio.md).

## 5. Cómo encaja todo

**Cargar un mundo en el cliente:**

1. Se lee la última revisión guardada (o la semilla).
2. `resolvePlugins` decide qué plugins cargar según el lockfile del mundo y el catálogo. De los Game Modes, solo el del mundo.
3. `PluginHost.load` arranca un worker por plugin, verifica la huella, recibe sus componentes, prefabs, sistemas y reglas, y los valida.
4. Se registran los componentes del núcleo y los de los plugins, y se crea el `Runtime`. Lo que nadie entiende queda como huérfano.
5. `host.attach(runtime)` añade al scheduler tres sistemas: el vigilante, «aplicar comandos» y «enviar instantánea».

**Un frame:**

```
pre:    LocalInputSystem · plugins:watchdog
fixed ×N (1/60 s):
        plugins:apply (comandos del tick anterior) → CharacterSystem → PhysicsSystem → plugins:dispatch (instantánea)
frame:  FollowCamera → RenderBridge
```

## 6. Cuentas e identidad

Solo Steam (ADR 0009):

- **Identidad**: el SteamID64. Sin registro propio, contraseñas de usuario, correo ni otros proveedores.
- **Inicio de sesión**: Steam OpenID 2.0 en web y escritorio con plataforma configurada. Los tickets de Steamworks siguen pendientes del App ID.
- **Plataforma**: emite tokens firmados con el SteamID como sujeto, para que los servidores validen sin conexión.
- **Agentes**: no tienen cuenta. Una persona crea tokens con scopes desde su cuenta y los agentes nunca votan.
- **Sin cuenta** se puede jugar en solitario y en servidores privados con `auth: none`.
- **Tests y desarrollo local**: usan un simulador de Steam, prohibido en producción.

## 7. Reglas que no se negocian

1. **Los plugins nunca importan `@babylonjs/*` ni módulos de Node.** Solo `@universe/plugin-sdk`. ESLint y `universe-plugin build` lo bloquean.
2. **Todo el estado del mundo es serializable** (componentes JSON validados con Zod).
3. **Un plugin solo pide las capacidades que necesita** (`packages/plugin-sdk/src/capabilities.ts`).
4. **Nada de funcionalidades simuladas sin avisar.** Si algo no está implementado, se marca como «pendiente» en la UI y en la documentación.
5. **No borres ni sobrescribas datos de mundos.** Los cambios de esquema llevan migración.
6. **Cada cambio lleva tests.** Una propuesta sin tests no pasa la validación.
7. **Las cuentas son solo de Steam** (SteamID64). No añadas registro propio, contraseñas de usuario, correo ni otros proveedores de inicio de sesión. Ver `docs/adr/0009-cuentas-solo-steam.md`.

## 8. Comandos y entorno

Requisitos: Node.js ≥ 22.12 (22.13 o superior para el servidor con SQLite, probado con Node 24), pnpm 10 (lo fija `packageManager`; con corepack: `corepack enable`, o `corepack enable --install-directory ~/.local/bin pnpm` si Node está instalado en el sistema) y Docker para PostgreSQL y la CI de propuestas.

```bash
pnpm install
pnpm dev                                # personaje en el cliente :5173
pnpm check                              # lint + formato + typecheck + tests + build (lo que ejecuta la CI)
pnpm e2e                                # tests e2e de la interfaz (Playwright; una vez: pnpm --filter @universe/client e2e:install)
pnpm --filter @universe/<paquete> test  # tests de un paquete
pnpm --filter @universe/<paquete> build
pnpm db:up                              # PostgreSQL de la plataforma
pnpm desktop                            # inicia Electron
pnpm desktop:test                       # prueba el personaje y la regresión del taller
pnpm desktop:graphics                   # comprueba ambos mundos en Electron con renderizado gráfico
pnpm desktop:package                    # distribución local Windows x64
pnpm server:image                       # imagen local del servidor dedicado
pnpm server:package                     # paquete CLI en dist/
pnpm ci:image                           # imagen de dependencias de confianza
pnpm integration                        # Git temporal, Docker sin red y Chromium
```

- Los plugins y Game Modes se construyen con `universe-plugin build`. Turborepo los construye antes que el cliente.
- Sin GPU, el cliente se prueba con `http://localhost:5173/?renderer=null`.
- Ejecuta los comandos de pnpm dentro de la carpeta del proyecto: fuera de ella, corepack descargaría otra versión.

## 9. Cómo trabajar en cada tipo de cambio

**En el motor:**

- Un componente se define con `defineComponent("espacio:Nombre", zodSchema, { version })`. Para cambiar la forma de sus datos, sube `version` y añade `migrations[versiónAnterior]`. Nunca cambies un esquema sin migración: rompería los mundos guardados.
- Los sistemas implementan `System` (`phase` y `order`). La lógica de juego va en `fixed`.
- La lógica de juego nunca lee teclas: usa `PlayerInputs`.
- Toda modificación hecha por una herramienta de edición pasa por `Editor`.
- Para persistir mundos usa `WorldStore`; no escribas archivos a mano.
- Para probar lógica de escena sin GPU: `createRuntime({ renderer: createHeadlessRenderer(), havok: await loadHavokForNode(), world })` y `runtime.step(n)`.

**Un plugin** (guía completa: [docs/PLUGINS.md](docs/PLUGINS.md); ejemplo: `plugins/jump-pads`):

- Carpeta `plugins/<id>/` con `plugin.json`, `src/index.ts` (`export default definePlugin({...})`) y tests.
- Componentes con `component(z.object({...}))`. Su nombre es `<id>:Clave` y debe figurar en `plugin.json`.
- Sistemas con `defineSystem({ name, queries, onTick })`. Leen una copia del estado y envían comandos (`ctx.world.set`, `ctx.physics.addVelocity`…) que el motor valida y aplica en el tick siguiente.
- Pide solo las capacidades que uses. Sin `world.read`, las consultas solo ven entidades propias. Con `world.write:own` se modifican las entidades creadas por el plugin o que llevan alguno de sus componentes.
- `pnpm --filter @universe/plugin-<id> build` genera `dist/index.js` y la huella. El catálogo del cliente descubre los paquetes compilados al construir el cliente.
- Prueba la lógica pura con tests unitarios y el conjunto con el modelo de `packages/plugin-runtime/src/__tests__/jump-pads.test.ts`.

**Un Game Mode** (ejemplo: `gamemodes/checkpoint-race`):

- Va en `gamemodes/<id>/`, con `"kind": "gamemode"` y `defineGameMode({ rules, onStart, checkVictory, ... })`.
- La interfaz se describe con `ui.*` (`ctx.ui.setHud` / `setScreen`), nunca con HTML.
- Separa la lógica de partida en funciones puras con tests, y prueba el conjunto con el modelo de `packages/plugin-runtime/src/__tests__/checkpoint-race.test.ts`.

**Un mundo semilla** se añade como `worlds/<id>.world.json`. El cliente lo descubre automáticamente y comprueba el identificador.

**En la interfaz del cliente**: los cambios de menú llevan su test e2e en `apps/client/e2e/*.e2e.ts` (Playwright, con `?renderer=null`). Busca los elementos por rol y nombre accesible, no por clases CSS.

## 10. Convenciones

- TypeScript estricto, ESM e imports relativos con extensión `.js` en los paquetes Node.
- Validación de todos los datos externos con Zod.
- Tests junto al código (`*.test.ts`) con Vitest. La lógica de escena se prueba con `createHeadlessRenderer()` (Babylon `NullEngine`).
- Formato con Prettier (`pnpm format`). Identificadores en inglés; comentarios, documentación e interfaz en español.
- Cada decisión de arquitectura relevante lleva su ADR en `docs/adr/NNNN-titulo.md`.
- Al terminar un cambio relevante, actualiza [PROGRESO.md](PROGRESO.md) y la sección «Estado por fase» de [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## 11. Flujo de contribución (estado actual)

Las propuestas son pull requests de GitHub hacia `main`. Los pasos, el formato del título y las secciones obligatorias están en [CONTRIBUTING.md](CONTRIBUTING.md). Antes de publicar ejecuta `pnpm check` y `node packages/contrib/bin/check-pr.mjs "Título" descripcion.md`. No modifiques la rama `vanilla`.

| Paso                                            | Estado                                                   |
| ----------------------------------------------- | -------------------------------------------------------- |
| Prompt para agentes, copiable desde el juego    | Implementado                                             |
| Comprobación del título y la descripción        | Implementado (`check-pr.mjs`, también en GitHub Actions) |
| Tablón en el juego con un voto por persona y PR | Implementado                                             |
| Servidor que guarda los votos                   | En marcha en local. **Pendiente** en la nube             |
| Integración de las más votadas                  | Manual, por un mantenedor y desde GitHub                 |

### Flujo anterior (fases 6–8, solo en `workshop`)

| Paso                                                           | Estado                                                           |
| -------------------------------------------------------------- | ---------------------------------------------------------------- |
| Crear propuesta, rama y modificar archivos autorizados vía API | Implementado con Git configurado                                 |
| Validación de rutas por categoría                              | **Implementado** (`checkProposalPath`)                           |
| Validación de manifiesto y permisos de plugin                  | **Implementado** (`pluginManifestSchema`, `evaluatePermissions`) |
| Sandbox de ejecución de plugins                                | **Implementado** (`PluginHost`, un worker por plugin)            |
| CI, previews y merge                                           | Implementado con Git y Docker                                    |
| API REST + MCP para agentes                                    | Implementado                                                     |
| Votación (una cuenta de Steam = un voto)                       | Implementado                                                     |

Los tokens se crean desde CONTRIBUTE. Un agente solo puede modificar propuestas de su titular con los permisos concedidos. Consulta [docs/AGENT_API.md](docs/AGENT_API.md) y [examples/agent-demo](examples/agent-demo/index.mjs). No guardes credenciales en el repositorio.
