# Arquitectura

Resumen de la arquitectura vigente. El diseño completo y las fases están en [PLAN.md](PLAN.md); las decisiones razonadas, en [adr/](adr/).

## Piezas

```
apps/client            → cliente web (Vite + React). Babylon solo a través de @universe/engine.
apps/platform          → gobernanza (Fastify): cuentas, propuestas, votos, API de agentes, directorio. La operamos nosotros.
apps/dedicated-server  → servidor de juego autohosteable (CLI + server.yaml). Lo operan los jugadores.

packages/engine        → ECS, scheduler de paso fijo, formato de mundo, render Babylon, física Havok, personaje, cámara, entrada.
packages/plugin-sdk    → capacidades y manifiesto de plugins; API de plugins en la Fase 3.
packages/plugin-runtime→ decisión de permisos; sandbox en la Fase 3.
packages/protocol      → versión de protocolo y esquema de server.yaml.
packages/shared        → versión del universo, compatibilidad semver, esquemas comunes.
packages/contrib       → reglas de rutas por categoría de propuesta; git/CI en la Fase 7.
```

worlds/ → paquete @universe/worlds con los mundos semilla (genesis.world.json).

Grafo de dependencias:

```
client ─► engine ─► @babylonjs/core, havok, loaders, materials
client ─► worlds
platform ─► shared
dedicated-server ─► protocol ─► shared
plugin-runtime ─► plugin-sdk
contrib (sin dependencias internas)
```

## Motor (`packages/engine`)

```
           ┌───────────────── Scheduler ─────────────────┐
frame(dt): │ pre: LocalInputSystem (teclado + yaw cámara) │
           │ fixed ×N (1/60 s): CharacterSystem → PhysicsSystem
           │ frame: FollowCamera → RenderBridge           │
           └──────────────────────────────────────────────┘
World (ECS) ──onAdded/onRemoved──► RenderBridge ──► mallas Babylon
             ◄── Transform de cuerpos dinámicos ── PhysicsSystem ──► PhysicsPort (HavokPhysics)
```

- **World**: entidades numéricas; componentes de datos validados con Zod (`defineComponent("espacio:Nombre", schema, { version })`); recursos tipados (`defineResource`); eventos de alta y baja; entidades transitorias (jugadores) que no se guardan; componentes huérfanos que se conservan.
- **Componentes del núcleo**: `core:Transform`, `core:Name`, `core:Renderable` (box, sphere, cylinder, capsule, model glTF; material standard, grid o wireframe), `core:PhysicsBody` (static, dynamic, animated), `core:CharacterController`, `core:PlayerControlled`, `core:SpawnPoint`.
- **Scheduler**: fases `pre`, `fixed` y `frame`, con órdenes de referencia (`SystemOrder`). La simulación va a paso fijo de 1/60 s y como mucho 5 ticks por frame. La física la avanza el scheduler, no `scene.render()`, para que cliente y servidor simulen igual.
- **Formato de mundo** (`universe.world` v1): metadatos, `settings` (gravedad, cielo, luces, killZ), plugins, Game Mode y entidades con `{ v, data }` por componente. Al cargar, lo desconocido o de otra versión se guarda como huérfano y se reescribe intacto al guardar.
- **Entrada**: `PlayerInput` contiene acciones abstractas (`move`, `jump`, `sprint`, `yaw`), no teclas. Es lo que viajará al servidor en multijugador. El teclado usa `KeyboardEvent.code`, así que funciona igual con cualquier distribución de teclado.
- **Assets**: glTF y GLB con `@babylonjs/loaders`. Solo se admiten rutas relativas a la carpeta de assets o URIs `data:` (`isAllowedAssetUrl`), así que un mundo no puede hacer peticiones a dominios arbitrarios.
- **Node**: `@universe/engine/node` exporta `loadHavokForNode()` para tests, CI y el servidor dedicado.

## Principios

1. Los plugins nunca tocan Babylon: describen el mundo con datos y el núcleo lo traduce.
2. Todo el estado del mundo es serializable.
3. Código (Git, releases) y datos (mundos en local o en el servidor del jugador) separados.
4. Núcleo neutral: sin mecánicas de juego.
5. Los votos no saltan las validaciones técnicas.
6. El mismo código corre en solitario y en servidor.

## Infraestructura

| Pieza                              | Quién la opera                                   |
| ---------------------------------- | ------------------------------------------------ |
| Plataforma (PostgreSQL + API)      | El proyecto                                      |
| Repositorio universo, CI, releases | El proyecto                                      |
| Directorio de servidores públicos  | El proyecto (solo listado, sin tráfico de juego) |
| Servidores de juego y sus mundos   | Los jugadores                                    |

## Estado por fase

### Fase 0 — Andamiaje ✅

Funciona:

- Monorepo pnpm + Turborepo con TypeScript 6 estricto, ESLint (incluida la regla que impide a plugins importar Babylon o Node), Prettier y Vitest.
- Cliente con WebGPU y fallback a WebGL2. Si el navegador no ofrece ninguno, la UI lo indica.
- Menú principal visible con las secciones no implementadas **deshabilitadas y marcadas como pendientes**, con la fase en la que se implementan.
- Motor headless: `createHeadlessRenderer()` renderiza con `NullEngine` en tests.
- Plataforma: `GET /health` y OpenAPI en `/docs` (`/docs/json`).
- Servidor dedicado: CLI `universe-server --config server.yaml` que valida la configuración (con mensajes legibles), expone `GET /health` y `GET /info` (sin contraseña ni listas de cuentas).
- Esquemas validados y probados: `server.yaml`, manifiesto de plugin, capacidades, permisos por tipo de plugin y rutas permitidas por categoría de propuesta.
- `docker-compose` con PostgreSQL para la plataforma.

### Fase 1 — Núcleo del motor ✅

Funciona:

- ECS con componentes validados, consultas, eventos, recursos, entidades transitorias y huérfanos.
- Scheduler de paso fijo con fases y orden, y límite de ticks por frame.
- Formato de mundo `universe.world` v1 (cargar y guardar sin pérdidas) y mundo semilla `genesis`: suelo con retícula, punto de aparición, bloque, rampa, una caja dinámica y cuatro marcadores de escala.
- Render Babylon a partir de datos (primitivas, modelos glTF, materiales standard, grid y wireframe).
- Física Havok tras `PhysicsPort`: cuerpos estáticos, dinámicos y animados, con el paso controlado por el motor.
- Personaje con `PhysicsCharacterController`: caminar, correr, saltar, control en el aire, colisión y deslizamiento contra paredes, y vuelta al punto de aparición por debajo de `killZ`.
- Cámara en tercera persona (arrastrar para orbitar, rueda para zoom); «adelante» es hacia donde mira la cámara.
- Entrada por acciones con teclado (WASD o flechas, Espacio, Shift).
- Cliente: **PLAY** entra en Genesis (ESC vuelve al menú) con HUD de controles, backend, fps y tick. El motor se descarga de forma diferida al pulsar PLAY.
- Tests headless con `NullEngine` + Havok (26 en el motor):
  - 600 ticks: el personaje aterriza y la caja cae y se apoya.
  - Caminar y correr en la dirección de la vista.
  - Salto y aterrizaje.
  - Colisión con el bloque.
  - Vuelta al punto de aparición por debajo de `killZ`.
  - Guardado sin jugadores.
  - Carga de glTF.
  - Política de URLs de assets.

Verificación: se ha comprobado en el navegador integrado de desarrollo que PLAY carga el motor y el WASM de Havok y que, al no haber GPU disponible, muestra el error de forma controlada. **El render en una GPU real está pendiente de comprobar manualmente** (`pnpm dev` → http://localhost:5173 → PLAY).

Pendiente (por fase): edición y guardado (2); sandbox y plugin de ejemplo (3); Game Modes (4); menú funcional (5); base de datos, propuestas y votos (6); git y CI (7); API de agentes (8); multijugador real con Colyseus, SQLite y directorio (9); Electron (10).

Limitaciones conocidas:

- El chunk del juego pesa ~2,6 MB (~630 kB gzip), casi todo Babylon, más el WASM de Havok (~2 MB, ~670 kB gzip). Solo se descargan al pulsar PLAY; el menú no los carga. Queda pendiente reducirlo con imports `.pure` de Babylon 9 o con un único backend de render.
- Tras un salto, el personaje queda apoyado hasta 7 cm más abajo que en reposo, dentro del margen de contacto del controlador de Havok. Es invisible a simple vista.
- Sin sombras ni postproceso: no son necesarios para demostrar la arquitectura.
