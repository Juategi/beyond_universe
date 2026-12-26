# Plan de desarrollo del MVP

Plataforma de juego construida por la comunidad y sus agentes de IA. Motor: **Babylon.js**. Multijugador: **servidores privados alojados por los propios jugadores**. Cuentas: **solo Steam**.

Punto de partida: no hay repositorio previo, así que el proyecto se crea desde cero. Este plan sustituye los pasos 1–6 de la sección 12 del prompt («antes de programar»): el agente puede pasar directamente a la Fase 0.

---

## 0. Qué infraestructura operamos nosotros y cuál no

| Pieza | Quién la opera | Notas |
|---|---|---|
| **Plataforma de gobernanza** (cuentas Steam, propuestas, votos, API de agentes) | Nosotros | Servicio pequeño y sin estado de juego: PostgreSQL + API. No guarda credenciales: la identidad la da Steam. |
| **Repositorio universo + CI + publicación de versiones** | Nosotros | Produce los builds oficiales (cliente, servidor dedicado y plugins firmados). |
| **Directorio de servidores públicos** | Nosotros (opcional y ligero) | Solo un listado: nombre, dirección, capacidad, versión, plugins y latido. No transporta tráfico de juego. Steam ofrece su propio navegador de servidores cuando exista App ID. |
| **Servidores de juego** | **Los jugadores** | Binario/Docker del servidor dedicado o «hostear desde el cliente». Cada operador decide si es privado o público, cuántos jugadores admite, qué mundo carga y qué plugins usa. |
| **Mundos multijugador** | **El operador del servidor** | Se guardan en su máquina (SQLite). Nosotros no almacenamos mundos de terceros. |
| **Mundos de un jugador** | **El jugador** | Guardado local (sistema de archivos en escritorio, IndexedDB en web). |

Consecuencia: nuestro coste de infraestructura no crece con el número de jugadores conectados, solo con la actividad de la comunidad (propuestas, CI y previews).

---

## 1. Decisiones técnicas

| Área | Decisión | Por qué |
|---|---|---|
| Motor 3D | Babylon.js (paquetes `@babylonjs/*` ES) | Decisión tomada. Además aporta WebGPU + WebGL2, `NullEngine` para tests y servidor sin GPU, loaders glTF, GUI, gizmos de edición e inspector. |
| Render backend | `WebGPUEngine` con fallback a `Engine` (WebGL2) | Rendimiento sin perder compatibilidad. |
| Física | Havok (física V2 de Babylon) detrás de una interfaz `PhysicsPort` | Integración nativa (cuerpos, agregados, `PhysicsCharacterController`). La interfaz permite cambiar a Rapier determinista si se necesita. |
| ECS | ECS propio, ligero, con componentes **JSON serializables** validados con Zod | Los componentes tienen que serializarse para guardado, red y sandbox. Babylon solo se usa como backend de render y física. |
| UI | React (menús y paneles) en una capa HTML sobre el canvas; `@babylonjs/gui` solo para UI dentro del mundo | Mantiene la UI fuera del bucle de render y es más sencilla de extender. |
| Monorepo | pnpm workspaces + Turborepo | Builds y tests incrementales por paquete. |
| Plataforma (backend central) | Fastify + `@fastify/swagger` + PostgreSQL (Drizzle) | Validación por esquema y OpenAPI generado: la API de agentes queda documentada sola. |
| Servidor dedicado | Proceso Node con Colyseus, Babylon `NullEngine` + Havok y SQLite (`better-sqlite3`) | Un único proceso autocontenido, fácil de distribuir y de ejecutar en cualquier máquina. Sin Redis ni Postgres para el operador. |
| Distribución del servidor | Imagen Docker + paquete npm con CLI (`universe-server`) + servidor embebido en la app Electron | Cubre desde VPS hasta «abro una partida para mis amigos». |
| Cuentas | **Solo Steam.** La identidad es el SteamID64. Inicio de sesión con Steam OpenID 2.0 (web; no hace falta ser partner de Steam) y con Steam session tickets en la app de escritorio (cuando haya App ID). Sin registro propio, contraseñas de usuario, correo ni otros proveedores | Una identidad por persona, ninguna credencial que custodiar y coherente con «una cuenta Steam = un voto». |
| Identidad en servidores de terceros | Tokens firmados (Ed25519) que emite la plataforma tras iniciar sesión con Steam, con el SteamID como sujeto, verificables offline; Steam session tickets cuando exista App ID | El servidor del jugador no necesita llamar a nuestra API ni a la de Steam para validar a cada jugador, ni ver credenciales. La identidad sigue siendo la cuenta de Steam. |
| Persistencia | `WorldStore` con implementaciones IndexedDB (web), archivos (escritorio) y SQLite (servidor dedicado) | Un solo formato de mundo, tres soportes. |
| Sandbox de plugins (cliente) | Un Web Worker por plugin, con la API expuesta por mensajes | Sin acceso al DOM, a Babylon ni a la red. Se puede terminar si excede sus límites. Crítico porque un servidor de terceros puede enviar plugins al cliente. |
| Sandbox de plugins (servidor dedicado y CI) | `isolated-vm` en el servidor dedicado; CI en contenedores Docker sin red | Protege la máquina del operador y nuestra CI. |
| Git | `git` del sistema mediante `simple-git`, en un repositorio universo gestionado por la plataforma | Git de verdad: ramas, diffs, merges y tags reales. Se puede replicar en GitHub más adelante. |
| API de agentes | REST/OpenAPI **+ servidor MCP** con las mismas operaciones | MCP es el formato nativo de herramientas para agentes. La API REST sigue disponible para cualquier otro cliente. |
| Tests | Vitest, Babylon `NullEngine` (simulación headless), Playwright (e2e de UI) | Cada propuesta se puede validar en CI sin GPU. |
| Escritorio | Electron + `steamworks.js` | Permite embeber el servidor dedicado y tiene la integración con Steam más madura. |

Cada decisión se documenta como ADR en `docs/adr/NNNN-titulo.md`.

---

## 2. Arquitectura

```
┌──────────────────────── CLIENTE (web / Electron) ────────────────────────┐
│  React UI shell: PLAY · COMMUNITY · CONTRIBUTE · SETTINGS · HUD modo    │
│  ┌──────────────────────────── @universe/engine ───────────────────────┐ │
│  │  World (ECS) ── Systems ── Scheduler (tick fijo)                    │ │
│  │   RenderSystem → Babylon   PhysicsSystem → Havok   AssetSystem      │ │
│  │   PluginHost ──postMessage──► [Worker plugin A] [Worker modo X]     │ │
│  │   WorldStore (IndexedDB / archivos)    NetClient (Colyseus)         │ │
│  └─────────────────────────────────────────────────────────────────────┘ │
│  [Electron] servidor dedicado embebido para «hostear partida»           │
└───────┬───────────────────────────────────────┬──────────────────────────┘
        │ REST (gobernanza, login, directorio)  │ WebSocket (juego)
        ▼                                       ▼
┌──── PLATAFORMA (nosotros) ─────┐    ┌──── SERVIDOR DEDICADO (jugadores) ────┐
│ Fastify: auth · proposals ·    │    │ Colyseus: una sala por mundo          │
│ votes · agents (REST + MCP) ·  │◄───│ NullEngine + Havok (autoritativo)     │
│ directorio de servidores       │ latido (solo si es público)            │
│ Contrib: repo git · CI Docker  │    │ PluginHost (isolated-vm)              │
│ Releases firmadas              │    │ SQLite: mundos, backups, bans          │
│ PostgreSQL                     │    │ server.yaml: capacidad, visibilidad   │
└────────────────────────────────┘    └───────────────────────────────────────┘
```

### Principios que no se negocian

1. **Los plugins nunca tocan Babylon.** Crean entidades y componentes (`Transform`, `Renderable`, `Collider`, `RigidBody`…). Los sistemas del núcleo traducen ese estado a Babylon. Esto permite el sandbox, la serialización, la red y que el render pueda evolucionar sin romper plugins.
2. **Todo el estado del mundo es datos.** Si no se puede serializar, no forma parte del mundo.
3. **El código y los datos están separados.** El código vive en Git y se distribuye en releases. Los mundos viven con quien los aloja.
4. **El núcleo es neutral.** El núcleo no contiene vida, inventario, daño ni puntuación. Todo eso son plugins o Game Modes.
5. **Los votos no saltan validaciones.** Integrar algo en `main` exige que los checks estén en verde *y* que la votación sea aprobada.
6. **El mismo código corre en solitario y en servidor.** Un mundo de un jugador es un «servidor local» sin red: la lógica de juego y de plugins es idéntica en ambos casos.

---

## 3. Multijugador autohosteado

### Formas de alojar

| Modo | Para quién | Cómo |
|---|---|---|
| **Hostear desde el cliente** | Partidas entre amigos | Electron arranca el servidor dedicado embebido. Se invita con dirección o código. |
| **Servidor dedicado (CLI)** | Comunidades con un PC o VPS | `npx universe-server --config server.yaml`. |
| **Docker** | Operadores con infraestructura | `docker run -v ./data:/data -p 7777:7777 universe/server`. |

### `server.yaml`

```yaml
name: "Mundo de Ana"
port: 7777
visibility: private        # private | unlisted | public
password: null             # opcional: contraseña de acceso al servidor (no es una cuenta)
maxPlayers: 16             # capacidad decidida por el operador
tickRate: 30
world: genesis
gameMode: free             # o un Game Mode instalado
universeVersion: "0.1.0"   # versión oficial de main que sirve
plugins:                   # lockfile del servidor
  jump-pads: "1.0.0"
allowUnofficialPlugins: false
auth: steam                # steam | none (solo servidores privados o LAN, sin identidad)
admins: ["76561198000000000"]  # SteamID64
whitelist: []
backups: { everyMinutes: 30, keep: 20 }
```

- **private**: solo se puede entrar con dirección y contraseña o invitación.
- **unlisted**: se puede entrar con un código de conexión, pero no aparece en el directorio.
- **public**: envía un latido al directorio con nombre, capacidad, ocupación, versión, Game Mode y plugins. El directorio elimina a los servidores que dejan de enviarlo.

### Confianza y seguridad

- El cliente compara la versión del servidor con las releases oficiales. Los servidores muestran la insignia **Oficial** (solo `main`) o **Modificado** (plugins no integrados).
- Antes de entrar a un servidor con plugins que el jugador no tiene, el cliente muestra la lista de plugins y los permisos que piden. Los plugins oficiales van firmados y se verifica su hash.
- Los plugins del servidor siempre se ejecutan en el sandbox del cliente, aunque el servidor sea de un desconocido.
- La identidad es siempre una cuenta de Steam: se valida con el token firmado por la plataforma (sujeto = SteamID) o con un ticket de Steam. El servidor nunca recibe contraseñas. Admins, whitelist y bans se configuran por SteamID64.
- `auth: none` solo se permite en servidores privados o no listados: los jugadores entran sin identidad (útil en LAN o entre amigos) y no hay cuentas de ningún tipo.
- Las herramientas de moderación son locales al servidor: bans, whitelist, admins y comandos de consola.

### Conectividad

- MVP: conexión directa (IP o dominio + puerto) y apertura de puerto documentada.
- Más adelante: Steam Datagram Relay cuando haya App ID. Ofrecer un relay propio quedaría fuera de la filosofía de no operar infraestructura de juego, así que se descarta salvo que se decida lo contrario.

---

## 4. Estructura del monorepo

```
/
├─ AGENTS.md
├─ apps/
│  ├─ client/                 # Vite + React + Babylon
│  ├─ platform/               # Fastify: gobernanza, API de agentes, MCP, directorio
│  ├─ dedicated-server/       # Colyseus + NullEngine + SQLite + CLI (autohosteable)
│  └─ desktop/                # Electron, embebe dedicated-server (Fase 9)
├─ packages/
│  ├─ engine/                 # ECS, scheduler, sistemas núcleo, adaptador Babylon
│  ├─ plugin-sdk/             # tipos y helpers para autores de plugins
│  ├─ plugin-runtime/         # host de sandbox, capacidades, límites
│  ├─ protocol/               # mensajes de red cliente↔servidor, esquema de server.yaml
│  ├─ shared/                 # esquemas Zod comunes, tipos de la API de plataforma
│  └─ contrib/                # servicio git, pipeline CI, previews
├─ plugins/jump-pads/
├─ gamemodes/checkpoint-race/
├─ worlds/genesis.world.json
├─ docs/  (ARCHITECTURE, PLUGINS, AGENT_API, CONTRIBUTING_FLOW, SELF_HOSTING, adr/)
└─ infra/ (docker-compose de la plataforma, Dockerfile del servidor dedicado, runner CI)
```

---

## 5. Plugins y Game Modes

### Manifiesto (`plugin.json`)

```json
{
  "id": "jump-pads",
  "version": "1.0.0",
  "kind": "system",
  "engine": "^0.1.0",
  "entry": "dist/index.js",
  "runsOn": ["client", "server"],
  "permissions": ["world.read", "world.write:own", "physics.impulse", "input.read", "ui.panel"],
  "limits": { "tickBudgetMs": 2, "maxEntities": 500, "memoryMb": 32 },
  "components": ["schemas/JumpPad.json"],
  "dependencies": {}
}
```

`kind` puede ser `content`, `system` o `gamemode`. `runsOn` indica dónde se ejecuta la lógica: en multijugador, la lógica autoritativa corre en el servidor, y en el cliente solo la predicción y la UI.

### Capacidades del MVP

| Capacidad | Permite |
|---|---|
| `world.read` | Hacer consultas sobre entidades y componentes. |
| `world.write:own` | Crear, modificar y borrar solo las entidades que crea el propio plugin. |
| `world.write:any` | Modificar cualquier entidad (solo Game Modes y con revisión reforzada). |
| `physics.impulse` / `physics.query` | Aplicar impulsos y hacer raycasts. |
| `input.read` | Leer acciones de entrada abstractas (no teclas crudas). |
| `ui.panel` / `ui.hud` | Declarar paneles y HUD con un esquema declarativo. |
| `storage.world` | Persistir datos propios en el mundo. |
| `net.broadcast` | Enviar eventos a los jugadores de la sala. |
| `players.read` | Leer la lista de jugadores conectados (sin datos personales). |

No existe ninguna capacidad de red externa, sistema de archivos, DOM ni `eval`.

### Ciclo de vida y API (SDK)

```ts
export default definePlugin({
  components: { JumpPad: z.object({ force: z.number().min(0).max(50) }) },
  onLoad(ctx) { /* registra sistemas y paneles */ },
  systems: [{
    name: "jumpPadTrigger",
    query: ["JumpPad", "Transform"],
    onTick(ctx, entities, dt) { /* ctx.physics.impulse(...) */ },
  }],
  onUnload(ctx) {},
});
```

Un **Game Mode** es un plugin `kind: "gamemode"` que añade:

- `rules`: configuración propia validada con Zod.
- `onStart / onPlayerJoin / onPlayerLeave / onEnd`.
- `checkVictory(ctx) → { winner?, reason } | null`.
- `ui`: HUD y pantallas propias (con esquema declarativo).
- Sus propios sistemas y componentes. No está limitado a ajustar parámetros.

Cada mundo y cada servidor declaran un `gameMode` y plugins con versiones fijadas (lockfile).

### Límites y aislamiento

- El host mide el tiempo de cada `onTick`. Si un plugin supera su presupuesto de forma sostenida, recibe un aviso y después se desactiva.
- Si hay un bucle infinito, se termina el Worker (o el aislamiento de `isolated-vm`) y el mundo sigue funcionando.
- Los cambios que hace un plugin se aplican como un lote de comandos validado contra sus capacidades y esquemas.

### Ejemplos del MVP

- **Plugin `jump-pads`**: plataformas colocables que lanzan al jugador.
- **Game Mode `checkpoint-race`**: anillos de control, cronómetro, HUD y condición de victoria. Funciona en solitario y en un servidor con varios jugadores.

---

## 6. Flujo de contribuciones

```
draft → in_development → checks_running → ┬─ checks_failed ─(nuevo commit)─┐
                                          └─ preview_ready → voting ──┬─ approved → merging → merged
                                                                      ├─ rejected
                                                                      └─ expired (sin quórum)
```

1. Un jugador o un agente crea una propuesta. La plataforma crea la rama `proposal/<id>-<slug>` desde `main`.
2. El agente modifica archivos **solo dentro de las rutas permitidas para la categoría**:
   - contenido → `plugins/<nuevo>/assets/**`, `worlds/**`;
   - sistema o mecánica → `plugins/<nuevo>/**`;
   - Game Mode → `gamemodes/<nuevo>/**`;
   - arquitectura → `packages/**`, `apps/**`, que requiere además revisión de mantenedores.
3. Cada push lanza el pipeline en un contenedor sin red: lint → typecheck → validación de manifiesto → diff de permisos → tests → simulación headless con `NullEngine` → build.
4. Si todo está en verde, se genera una **preview**: un paquete de plugins de la rama que el cliente carga **en local** (solitario o en el servidor propio del jugador). No hace falta un servidor nuestro por cada preview.
5. Se abre la votación.
6. Si la propuesta se aprueba: rebase sobre `main`, se vuelve a ejecutar el pipeline, merge, tag `vX.Y.Z`, `CHANGELOG`, y se publica la release firmada (cliente, servidor dedicado y plugins).
7. Los operadores de servidores actualizan cuando quieren. El cliente sabe con qué versiones es compatible.
8. Los **community worlds** son servidores o mundos locales con su propio lockfile. Pueden usar plugins no integrados (insignia **Modificado**).

---

## 7. Votación

Configuración en `apps/platform/config/governance.yaml`, que se recarga sin reiniciar:

```yaml
voting:
  durationHours: 72
  allowVoteChange: true
  minAccountAgeDays: 7
  categories:
    content:      { quorum: 10,  approval: 0.60 }
    mechanic:     { quorum: 20,  approval: 0.60 }
    system:       { quorum: 30,  approval: 0.65 }
    gamemode:     { quorum: 30,  approval: 0.65 }
    architecture: { quorum: 100, approval: 0.80, requiresMaintainerReview: true }
```

- `accounts(id, steam_id UNIQUE, ...)`: **una cuenta por SteamID y ninguna cuenta sin Steam**. No se guardan contraseñas ni correos.
- `votes(proposal_id, account_id)` con `UNIQUE` y `UPSERT` mientras la votación siga abierta.
- Los agentes no tienen cuenta propia: usan tokens con scopes que una persona crea desde su cuenta (`agent_tokens`). Sus acciones quedan registradas como hechas por un agente en nombre de esa cuenta. Un trigger impide votar con una sesión de agente: solo vota la persona, con su sesión de Steam.
- Inicio de sesión: Steam OpenID 2.0 en web (funciona sin ser partner de Steam) y Steam session tickets en escritorio. `minAccountAgeDays` usa la antigüedad de la cuenta de Steam cuando el perfil la muestra.
- **No hay login de desarrollo.** Los tests y el desarrollo local usan un *simulador de Steam* que implementa la misma interfaz de verificación con SteamIDs de prueba. No es otro sistema de cuentas: la plataforma se niega a arrancar con él si `NODE_ENV=production`.

---

## 8. Persistencia, versionado y rollback

- **Formato de mundo** único: JSON del ECS con `schemaVersion` por componente, más el lockfile de plugins.
- **Soportes**: IndexedDB (cliente web), archivos (Electron) y SQLite (servidor dedicado). Todos detrás de `WorldStore`.
- Cada componente declara `version` y `migrations`. Al cargar un mundo se migra y se guarda una copia nueva. **El original nunca se sobrescribe.**
- El servidor dedicado hace backups periódicos y **un backup obligatorio antes de actualizar** a una nueva versión del universo.
- Rollback para el operador: volver a la versión anterior del servidor (`universe-server@0.1.x` o la imagen Docker anterior) y restaurar el backup con `universe-server restore <id>`.
- Rollback del universo oficial: revertir el merge en `main` y publicar una release correctiva.
- Si falta un plugin, sus componentes se conservan como datos huérfanos sin ejecutarse.
- Exportar e importar mundos (archivo `.world`) para mover un mundo de solitario a servidor o entre servidores.

---

## 9. Fases

Cada fase termina con `pnpm build && pnpm test` en verde, la documentación actualizada y un resumen de qué funciona y qué queda pendiente.

### Fase 0 — Andamiaje y decisiones
- Monorepo pnpm + Turborepo, TS estricto, ESLint, Prettier, Vitest.
- Esqueletos de `apps/client` (escena Babylon vacía), `apps/platform` (endpoint `/health`), `apps/dedicated-server` (CLI que valida `server.yaml` y responde `/health`) y paquetes base.
- `docker-compose` con Postgres para la plataforma.
- `docs/ARCHITECTURE.md`, ADRs iniciales y primer borrador de `AGENTS.md`.
- **Hecho cuando**: todo compila y cada paquete tiene un test en verde.

### Fase 1 — Núcleo del motor
- ECS, scheduler de tick fijo, adaptador Babylon (WebGPU con fallback), render, assets glTF.
- Havok tras `PhysicsPort`, personaje con `PhysicsCharacterController`, cámara en tercera persona e input por acciones.
- Mundo `genesis` vacío.
- **Hecho cuando**: el personaje se mueve en el navegador y pasa una simulación de 600 ticks con `NullEngine`.

### Fase 2 — Mundos editables y persistencia local
- Modo edición con `GizmoManager`, `WorldStore` (IndexedDB y archivos), migraciones, exportar e importar `.world`.
- **Hecho cuando**: al editar, guardar, recargar y cargar, el mundo queda idéntico. Hay tests de migración.

### Fase 3 — Sistema de plugins
- `plugin-sdk`, `plugin-runtime` (Workers, capacidades, presupuestos), lockfile y plugin `jump-pads`.
- **Hecho cuando**: `jump-pads` funciona sin tocar `packages/engine` y hay tests de capacidades denegadas y de aislamiento de bucles infinitos.

### Fase 4 — Game Modes
- Contrato de Game Mode, UI declarativa y Game Mode `checkpoint-race` en solitario.
- **Hecho cuando**: desde PLAY se entra a modo libre o a una carrera que termina con victoria y tiempo.

### Fase 5 — Shell de interfaz
- Menú PLAY / COMMUNITY / CONTRIBUTE / SETTINGS con estética de «universo en construcción».
- PLAY con tres opciones: mundos locales, conectar a un servidor (dirección) y explorar servidores públicos (esta última conectada en la Fase 9).
- Todo lo que aún no funcione se marca de forma explícita como «pendiente».
- **Hecho cuando**: los tests e2e navegan por todo el menú.

### Fase 6 — Plataforma: cuentas, propuestas y votación
- Fastify, Drizzle, inicio de sesión solo con Steam (OpenID 2.0; simulador de Steam para tests y desarrollo local), emisión de tokens de identidad firmados con el SteamID como sujeto, propuestas, votación configurable y OpenAPI.
- COMMUNITY conectada.
- **Hecho cuando**: hay tests de integración de todas las reglas de voto.

### Fase 7 — Flujo Git, CI y releases
- Repositorio universo, ramas por propuesta, allowlist de rutas, pipeline en Docker, paquetes de preview que el cliente carga en local, merge, tags, changelog y releases firmadas.
- **Hecho cuando**: una propuesta de prueba recorre todo el flujo y la release resultante se carga en el cliente.

### Fase 8 — API para agentes
- Tokens de agente con scopes, creados por una persona desde su cuenta de Steam; REST + MCP y CONTRIBUTE conectada.
- `AGENTS.md`, `docs/AGENT_API.md` y `examples/agent-demo`.
- **Hecho cuando**: el script de ejemplo obtiene una preview en verde sin intervención humana.

### Fase 9 — Servidor dedicado autohosteable
- Sala Colyseus por mundo, simulación autoritativa (`NullEngine` + Havok), interpolación y predicción en el cliente.
- Plugins en el servidor con `isolated-vm`, sincronización del lockfile con el cliente y pantalla de permisos antes de entrar.
- `server.yaml` completo (capacidad, visibilidad, contraseña de acceso, whitelist y admins por SteamID64), SQLite, backups, `restore` y consola de administración.
- Validación offline de tokens de identidad.
- Directorio de servidores públicos en la plataforma (latido, listado con capacidad y ocupación) y navegador en PLAY.
- Imagen Docker, paquete CLI y `docs/SELF_HOSTING.md`.
- **Hecho cuando**: dos clientes juegan `checkpoint-race` en un servidor levantado con Docker, el servidor aparece en el navegador al ser público y desaparece al ser privado.

### Fase 10 — Escritorio
- Electron con servidor embebido («Hostear partida»), guardado en archivos y pasos documentados para Steam (App ID, session tickets, navegador de servidores de Steam, Steam Datagram Relay).
- **Hecho cuando**: desde la app de escritorio se hostea una partida y otro cliente se une.

### Fase 11 — Calidad visual (ampliación del plan original)
- Iluminación, sombras dinámicas, cielo, niebla y materiales en el cliente local y de red. Mantener la compatibilidad con los mundos guardados y el servidor sin GPU.
- Se verifica en Genesis y Circuito con WebGPU y WebGL2, incluyendo la selección del editor y el movimiento con teclado.

### Fase 12 — Personaje humano y movimiento

- Abrir una escena individual vacía con cámara en tercera persona. El único control de juego es mover al personaje. Dejar fuera la construcción, los objetos interactivos, los menús, los objetivos y el audio.
- Mezclar las animaciones de reposo, marcha, carrera y salto con la simulación física y probar el personaje tanto en web como en Windows. Conservar los datos y las pruebas de fases anteriores por separado.

### Fase 13 — Propuestas mediante pull requests

- Usar el repositorio público de GitHub para las propuestas. Conservar el juego original en la rama `vanilla` e integrar en `main` los cambios más votados.
- Ofrecer dentro del juego el tablón de pull requests abiertas, con un voto por persona y propuesta, y un prompt para que un agente descargue el juego, haga el cambio y publique una propuesta que se entienda de un vistazo.
- **Hecho cuando**: una pull request real aparece en el juego, dos cuentas de Steam la votan y un mantenedor la integra. Falta desplegar en la nube el servidor de votos para completarlo.

> Las fases 1–4 (motor) y 6 (plataforma) pueden avanzar en paralelo. La 9 depende de 1–4 y de la emisión de tokens de la 6.

---

## 10. Riesgos y mitigaciones

| Riesgo | Mitigación |
|---|---|
| Un servidor malicioso envía plugins dañinos al cliente | Sandbox obligatorio en cliente, pantalla de permisos antes de entrar, insignia Oficial o Modificado y firma y hash de los plugins oficiales. |
| Un plugin daña la máquina del operador | `isolated-vm` con límites de memoria y CPU. Sin capacidades de red ni de archivos. |
| Suplantación de identidad en servidores de terceros | Solo identidades de Steam: tokens firmados por la plataforma (sujeto = SteamID) y verificados offline, o tickets de Steam. Los servidores nunca ven credenciales. |
| Spam o datos falsos en el directorio público | Latido firmado con un token de la cuenta de Steam del operador, comprobación de alcanzabilidad desde el directorio y límites por cuenta. |
| NAT y puertos cerrados en jugadores domésticos | Documentar la apertura de puertos y usar Steam Datagram Relay cuando haya App ID. |
| Fragmentación de versiones entre servidores | Versionado semántico del protocolo, el cliente admite el rango N-1 y la incompatibilidad se muestra en el navegador antes de entrar. |
| Migraciones que rompen mundos de operadores | Backup obligatorio antes de actualizar, migraciones testeadas en CI y `restore` documentado. |
| Escape del sandbox en CI | Contenedores sin red con CPU y memoria limitadas. |
| Latencia de mensajes Worker↔motor | Lotes de comandos por tick, snapshots compactos y transferencia de `ArrayBuffer`. |
| Havok no determinista | El servidor es la fuente de verdad. Si hace falta, Rapier determinista detrás de `PhysicsPort`. |
| Manipulación de votos | Una cuenta Steam por voto, antigüedad mínima de cuenta y prohibición de votar a los agentes en la BD. |
| Tamaño del bundle de Babylon | Imports ES por módulo y carga diferida del inspector y de los loaders. |

---

## 11. Fuera del MVP o simulado

- **Vídeo de preview**: solo preview jugable local.
- **Funciones de Steam con App ID**: verificación de propiedad, session tickets, navegador de servidores de Steam y Steam Datagram Relay. Sin App ID, el inicio de sesión funciona igualmente con Steam OpenID.
- **Relay de tráfico propio**: descartado por diseño.
- **Hosting gestionado de servidores**: no lo ofrecemos. Los jugadores lo alojan.
- **UI de plugins con React propio en iframe sandbox**.
- **Marketplace, reputación de autores y moderación de contenido central**.
