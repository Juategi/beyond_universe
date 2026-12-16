# Progreso del proyecto

Estado del desarrollo de Universe: en qué fase estamos, qué se ha hecho en cada una, cómo se ha verificado y qué queda pendiente. La descripción de cada parte del proyecto está en [AGENTS.md](AGENTS.md), y el plan completo en [docs/PLAN.md](docs/PLAN.md).

Última actualización: 16 de diciembre de 2026.

## Resumen

- **Fase actual: terminada la Fase 4 (Game Modes). La siguiente es la Fase 5 (shell de interfaz: menú completo y selector de mundos).**
- 5 de las 11 fases del plan (0–10) están completas.
- `pnpm check` (lint, formato, typecheck, tests y build) pasa entero: **156 tests** en 12 paquetes.
- Rama `main`, 5 commits, sin publicar en ningún remoto.
- Hoy se puede:
  - Entrar desde PLAY en modo libre (Genesis) o en una carrera (Circuito).
  - Moverse con física real y editar el mundo con deshacer y rehacer.
  - Guardar revisiones en el navegador.
  - Usar plugins aislados en workers (plataformas de salto).
  - Jugar una carrera con cuenta atrás, cronómetro y pantalla de victoria.

| Fase | Nombre                                     | Estado               | Commit    |
| ---- | ------------------------------------------ | -------------------- | --------- |
| 0    | Andamiaje del monorepo                     | ✅ Completada        | `d3a0d7e` |
| 1    | Núcleo del motor                           | ✅ Completada        | `d3a0d7e` |
| 2    | Mundos editables y persistencia local      | ✅ Completada        | `5aec16e` |
| 3    | Sistema de plugins                         | ✅ Completada        | `840e6b0` |
| 4    | Game Modes                                 | ✅ Completada        | `3f20dc8` |
| 5    | Shell de interfaz                          | ⏭️ Siguiente         | —         |
| 6    | Plataforma: cuentas, propuestas y votación | Pendiente            | —         |
| 7    | Flujo Git, CI y releases                   | Pendiente            | —         |
| 8    | API para agentes                           | Pendiente            | —         |
| 9    | Servidor dedicado autohosteable            | Pendiente (solo CLI) | —         |
| 10   | Escritorio (Electron + Steam)              | Pendiente            | —         |

Además de las fases, el commit `95dda5a` fijó que **las cuentas funcionan solo con Steam** (ADR 0009).

## Decisiones tomadas por el camino

| Decisión                                                                                              | Dónde se documenta |
| ----------------------------------------------------------------------------------------------------- | ------------------ |
| Babylon.js como motor (WebGPU con WebGL2 de reserva), Havok como física                               | ADR 0001           |
| Monorepo pnpm + Turborepo, TypeScript estricto                                                        | ADR 0002           |
| Plugins basados en datos, con capacidades y sandbox                                                   | ADR 0003           |
| Multijugador solo en servidores alojados por los jugadores; sin infraestructura de juego propia       | ADR 0004           |
| ECS propio con paso fijo de 1/60 s; la física la avanza el scheduler                                  | ADR 0005           |
| Persistencia por revisiones inmutables y migraciones explícitas                                       | ADR 0006           |
| Un worker por plugin, ticks asíncronos con un tick de latencia, validación de cada comando en el host | ADR 0007           |
| Game Modes como plugins con ciclo de partida; UI declarativa sin HTML del plugin                      | ADR 0008           |
| Cuentas solo con Steam (SteamID64); agentes sin cuenta propia; sin login de desarrollo                | ADR 0009           |

## Detalle por fase

### Fase 0 — Andamiaje ✅ (`d3a0d7e`)

- Monorepo pnpm 10 + Turborepo con TypeScript 6 estricto, ESLint 10 (incluida la regla que impide a plugins importar Babylon o Node), Prettier y Vitest.
- Cliente Vite + React con WebGPU y fallback a WebGL2. Si el navegador no ofrece ninguno, la interfaz lo indica.
- Menú principal con las secciones no implementadas desactivadas y marcadas con su fase.
- Plataforma Fastify con `GET /health` y OpenAPI en `/docs`.
- Servidor dedicado: CLI `universe-server --config server.yaml` con validación legible, `/health` y `/info`.
- Esquemas probados de `server.yaml`, manifiesto de plugin, capacidades, permisos por tipo de plugin y rutas permitidas por categoría de propuesta.
- `docker-compose` con PostgreSQL para la plataforma.

### Fase 1 — Núcleo del motor ✅ (`d3a0d7e`)

- ECS con componentes validados, consultas, eventos, recursos, entidades transitorias y huérfanos.
- Scheduler de paso fijo con fases y orden, y límite de ticks por frame.
- Formato de mundo `universe.world` v1 (carga y guardado sin pérdidas) y mundo semilla Genesis.
- Render a partir de datos (primitivas, glTF, materiales standard, grid y wireframe).
- Física Havok detrás de `PhysicsPort`.
- Personaje con `PhysicsCharacterController`: caminar, correr, saltar, colisión y vuelta al punto de aparición.
- Cámara en tercera persona y entrada por acciones abstractas.
- PLAY entra en Genesis con un personaje controlable.
- Tests headless con `NullEngine` + Havok: aterrizaje, caída de la caja, movimiento, salto, colisión, `killZ`, glTF y política de URLs de assets.

### Fase 2 — Mundos editables y persistencia local ✅ (`5aec16e`)

- **Editor** (Tab), con la simulación en pausa y la cámara libre:
  - Paleta para añadir objetos.
  - Gizmos de mover, rotar y escalar (teclas 1/2/3) y selección con clic.
  - Inspector de nombre, transformación, forma, material, física y punto de aparición.
  - Deshacer y rehacer, duplicar, borrar y centrar.
- **`WorldStore`** con revisiones inmutables (se conservan 20) sobre memoria, IndexedDB y archivos con escritura atómica.
- **Gestión de mundos**: guardar (Ctrl+S), historial, restablecer y exportar e importar `.world`, con errores en español y componentes desconocidos conservados.
- **Migraciones** de componentes paso a paso y cadena de mejoras del formato de documento.
- **Errores encontrados y corregidos**:
  - `NullEngine` no calcula el tiempo entre frames, así que el bucle mide el tiempo con `performance.now()`.
  - Los errores de validación se mostraban en JSON crudo; ahora salen como mensajes en español.

### Fase 3 — Sistema de plugins ✅ (`840e6b0`)

- **SDK** (`definePlugin`, `component`, `defineSystem`, prefabs, `PluginContext`, `CapabilityError`, tipos del núcleo).
- **Host de plugins**:
  - Un Web Worker por plugin, con bundle CommonJS y `require` restringido.
  - Red y almacenamiento eliminados del ámbito global.
  - Instantánea por tick y lote de comandos validado contra capacidades, propiedad, esquema y límites.
- **Vigilancia**: bucles infinitos en `onTick` y `onLoad`, presupuesto por tick, errores continuados y mensajes no válidos.
- **Seguridad del código y los datos**:
  - Esquemas de componentes como subconjunto seguro de JSON Schema.
  - Lockfile de plugins por mundo.
  - Huella de integridad del código.
- **CLI `universe-plugin build`**, que rechaza imports de Node o de paquetes de npm.
- **Plugin `jump-pads`** sin código en el motor, y Genesis con una plataforma de salto.
- **Motor**:
  - `addVelocity` y `applyImpulse`.
  - Los personajes lanzados siguen en el aire mientras suben.
  - `Editor.placePrefab`.
- **Cliente**:
  - Prefabs de plugins en la paleta y formularios generados desde el esquema.
  - Diálogo **Plugins** con estado, capacidades, consumo, rechazos, registro y activar/quitar sin perder datos.
- **Ajuste de diseño**: `world.write:own` también cubre las entidades que llevan un componente del plugin. Sin esto, un plugin no podía mover objetos colocados en el editor.

### Fase 4 — Game Modes ✅ (`3f20dc8`)

- **Contrato de Game Mode** (`defineGameMode`):
  - Reglas con esquema Zod, guardadas en el campo `rules` del mundo.
  - Ciclo de partida: `onStart`, entrada y salida de jugadores, `checkVictory` y `onEnd`.
  - El host solo carga el Game Mode del mundo y solo acepta de él un resultado válido.
- **UI declarativa**:
  - Nodos `text`, `timer`, `progress`, `button`, `list` y `stack`.
  - El host la valida y el cliente la dibuja sin HTML del plugin.
  - Los botones vuelven al plugin.
- **`players.read`**: lista de jugadores y avisos de entrada y salida.
- **Game Mode `checkpoint-race`**:
  - Anillos en orden y vueltas, y cuenta atrás reteniendo al jugador.
  - Marcador sobre el siguiente anillo y HUD con cronómetro.
  - Tiempo límite opcional y victoria con tiempo y parciales.
- **Mundo semilla Circuito**: el tercer anillo solo se alcanza con la plataforma de salto. La fuerza se bajó de 10 a 8 m/s para que el jugador aterrice en el centro de la plataforma alta y no en el borde.
- **Motor**: forma `torus` y campo `rules` en el documento de mundo (aditivo; el formato sigue en v1).
- **Cliente**:
  - PLAY con MODO LIBRE y CARRERA; SERVIDOR marcado como pendiente.
  - HUD de plugins y pantalla final con «Repetir», «Seguir explorando» y «Menú».
  - Selector de modo de juego y formulario de reglas en el diálogo **Plugins**.

### Cuentas solo con Steam (`95dda5a`)

- **Documentación**: la decisión se recoge en PROMPT, PLAN, ADR 0004, la nueva ADR 0009, ARCHITECTURE, AGENTS y README.
- **Identidad**:
  - La identidad es el SteamID64, con inicio de sesión por Steam OpenID 2.0 (web) y session tickets (escritorio, con App ID).
  - Los agentes no tienen cuenta propia: actúan con tokens creados por una persona y nunca votan.
- **Tests y desarrollo local**: no habrá login de desarrollo; usarán un simulador de Steam prohibido en producción.
- **`server.yaml`**:
  - `auth` pasa a ser `steam` o `none`.
  - `admins` y `whitelist` usan SteamID64.
  - `auth: none` no se permite en servidores públicos ni con admins o whitelist.

## Tests

| Paquete                              | Tests   | Qué cubren                                                                                                                              |
| ------------------------------------ | ------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `@universe/engine`                   | 64      | ECS, scheduler, migraciones, formato de mundo, almacén (3 backends), runtime headless con física, editor, assets                        |
| `@universe/plugin-runtime`           | 50      | jump-pads y checkpoint-race de extremo a extremo, capacidades denegadas, aislamiento, Game Modes, UI, esquemas, lockfile, tipos del SDK |
| `@universe/plugin-sdk`               | 8       | API de plugins y Game Modes, manifiesto                                                                                                 |
| `@universe/gamemode-checkpoint-race` | 6       | Lógica pura de la carrera                                                                                                               |
| `@universe/protocol`                 | 6       | `server.yaml` (incluidas las reglas de Steam) e información pública                                                                     |
| `@universe/contrib`                  | 5       | Rutas permitidas por categoría de propuesta                                                                                             |
| `@universe/shared`                   | 4       | Versiones y compatibilidad semver                                                                                                       |
| `@universe/plugin-tools`             | 3       | Build de plugins e imports prohibidos                                                                                                   |
| `@universe/plugin-jump-pads`         | 3       | Geometría de las plataformas                                                                                                            |
| `@universe/dedicated-server`         | 3       | Configuración, `/health` e `/info`                                                                                                      |
| `@universe/platform`                 | 2       | `/health` y OpenAPI                                                                                                                     |
| `@universe/client`                   | 2       | Menú principal y menú PLAY                                                                                                              |
| **Total**                            | **156** |                                                                                                                                         |

## Cómo se ha verificado

- Cada fase terminó con `pnpm check` en verde antes del commit.
- Las pruebas de interfaz se hicieron en el navegador integrado de desarrollo con `?renderer=null`, porque ese navegador no tiene GPU:
  - Editar, guardar, recargar, importar y exportar.
  - Plugins en Web Workers reales: el jugador sube unos 6 m con unos 0,005 ms por tick.
  - Activar y quitar plugins sin perder datos.
  - La carrera completa con victoria y tiempo límite, «Repetir», y el cambio entre modo libre y carrera.
- La física (saltos, colisiones, la ruta de la plataforma de salto a la plataforma alta) está probada en Node con Havok real.

**No verificado todavía: el render en una GPU real.** Faltan por probar el aspecto de las escenas, la manipulación con gizmos, la selección con clic y jugar con el teclado. Se prueban con `pnpm dev` → http://localhost:5173.

## Límites conocidos

- **Tamaño de descarga**: el chunk del juego pesa ~2,9 MB (casi todo Babylon), más el WASM de Havok (~2 MB) y el worker de plugins (~400 kB, casi todo Zod). Solo se descargan al entrar en un mundo. Queda pendiente reducirlo (imports `.pure` de Babylon, un único backend de render).
- **Mundos y guardado**:
  - Solo hay dos espacios de mundo locales, Genesis y Circuito; importar un mundo lo carga en el espacio actual. El selector llega en la Fase 5.
  - Guardar en modo juego guarda también el estado de la simulación.
  - Cambiar los plugins o el modo de un mundo lo recarga: se conservan los cambios, pero el historial de deshacer empieza de cero.
- **Seguridad de los plugins**:
  - Un `import()` dinámico desde un plugin solo se puede bloquear con CSP en el worker. Queda pendiente para la Fase 9, cuando lleguen plugins de servidores de terceros; hoy solo se ejecutan los plugins oficiales con huella verificada.
  - El presupuesto de CPU lo mide el propio sandbox (un plugin hostil podría falsearlo). El vigilante de bloqueos sí lo mide el host.
  - Los navegadores no permiten limitar la memoria de un Web Worker.
- **Simulación y Game Modes**:
  - Hay un tick de latencia (16 ms) entre lo que ve un plugin y el efecto de sus comandos.
  - Las entidades creadas por plugins no se guardan con el mundo (llegará `storage.world`).
  - Las migraciones de componentes de plugins aún no existen.
  - Las capacidades `physics.query`, `storage.world` y `net.broadcast` se pueden declarar, pero aún no tienen API.
- **Detalles menores**:
  - Tras un salto, el personaje puede quedar hasta 7 cm más abajo que en reposo (margen de contacto de Havok; invisible a simple vista).
  - No hay sombras ni postproceso.

## Siguiente: Fase 5 — Shell de interfaz

Según el plan:

- Menú PLAY / COMMUNITY / CONTRIBUTE / SETTINGS con estética de «universo en construcción».
- PLAY con tres opciones: mundos locales (un selector de mundos en lugar de los dos espacios fijos actuales), conectar a un servidor por dirección y explorar servidores públicos. Las dos últimas quedan marcadas como pendientes hasta la Fase 9.
- SETTINGS (el plan no detalla su contenido; se concretará al empezar la fase).
- Todo lo que aún no funcione se marca explícitamente como «pendiente».
- **Hecho cuando**: los tests e2e (Playwright) navegan por todo el menú.

Después:

- **Fase 6 — Plataforma**: base de datos, inicio de sesión con Steam (simulador en tests), propuestas y votación configurable (una cuenta de Steam = un voto). COMMUNITY queda conectada.
- **Fase 7 — Git, CI y releases**: ramas por propuesta, pipeline en contenedores sin red, previews jugables en local, merge y releases firmadas.
- **Fase 8 — API para agentes**: tokens de agente con scopes, REST + MCP y CONTRIBUTE conectada.
- **Fase 9 — Servidor dedicado**: Colyseus, simulación autoritativa, plugins en `isolated-vm`, SQLite y backups, y directorio de servidores públicos.
- **Fase 10 — Escritorio**: Electron con servidor embebido («Hostear partida») e integración con Steam.

## Historial de commits

| Commit    | Fecha            | Descripción                                                   |
| --------- | ---------------- | ------------------------------------------------------------- |
| `95dda5a` | 2026-12-15 16:52 | Cuentas solo con Steam                                        |
| `3f20dc8` | 2026-12-15 16:44 | Fase 4: Game Modes, UI declarativa y carrera checkpoint-race  |
| `840e6b0` | 2026-12-15 16:23 | Fase 3: sistema de plugins con sandbox y plugin jump-pads     |
| `5aec16e` | 2026-12-15 15:56 | Fase 2: mundos editables y persistencia local                 |
| `d3a0d7e` | 2026-12-15 13:03 | Fases 0 y 1: monorepo y núcleo del motor (Babylon.js + Havok) |
