# Arquitectura

Resumen de la arquitectura vigente. El diseño completo y las fases están en [PLAN.md](PLAN.md); las decisiones razonadas, en [adr/](adr/).

> La versión jugable actual es la **fase 13**, que añade el tablón de propuestas a la escena de la fase 12. El mapa incluye también los subsistemas de las fases anteriores, aislados de la escena de movimiento.

## Piezas

```
apps/client            → cliente web (Vite + React). Babylon solo a través de @universe/engine.
apps/desktop           → Electron, biblioteca en archivos y servidor privado como proceso hijo de Node.
apps/platform          → gobernanza (Fastify): cuentas (solo Steam), propuestas, votos, API de agentes, directorio. Solo en `workshop`, sin desplegar.
apps/dedicated-server  → servidor de juego autohosteable (CLI + server.yaml). Lo operan los jugadores.

packages/engine        → ECS, scheduler de paso fijo, formato de mundo, render Babylon, física Havok, personaje, cámara, entrada.
packages/plugin-sdk    → API para autores de plugins: definePlugin, component, capacidades, manifiesto, tipos del núcleo.
packages/plugin-runtime→ host de plugins (sandbox por worker, validación de comandos, presupuestos, lockfile).
packages/plugin-tools  → CLI `universe-plugin build`: valida plugin.json, empaqueta y calcula la huella.
packages/protocol      → versión de protocolo y esquema de server.yaml.
packages/shared        → versión del universo, compatibilidad semver, esquemas comunes.
packages/contrib       → comprobación del texto de las pull requests y reglas de rutas por categoría. La plataforma gestiona Git y Docker.
```

worlds/ → paquete @universe/worlds con los mundos semilla (genesis.world.json).
plugins/jump-pads → plugin de ejemplo (plataformas de salto). Guía para autores: [PLUGINS.md](PLUGINS.md).
gamemodes/checkpoint-race → Game Mode de ejemplo (carrera por anillos); se juega en worlds/circuito.world.json.

Grafo de dependencias:

```
client ─► engine ─► @babylonjs/core, havok, loaders, materials
client ─► plugin-runtime ─► engine, plugin-sdk, shared
client ─► worlds, plugins/jump-pads, gamemodes/checkpoint-race (bundle + manifiesto)
plugins/*, gamemodes/* ─► plugin-sdk (y plugin-tools para construir)
platform ─► shared, contrib, plugin-sdk
dedicated-server ─► engine, plugin-runtime, plugin-sdk, protocol, shared, Colyseus, isolated-vm
client ─► protocol, @colyseus/sdk
platform ─► protocol
contrib (sin dependencias internas)
```

## Motor (`packages/engine`)

```
           ┌───────────────── Scheduler ─────────────────┐
frame(dt): │ pre: LocalInputSystem (teclado + yaw cámara) │
           │ fixed ×N (1/60 s): plugins:apply → CharacterSystem → PhysicsSystem → plugins:dispatch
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
- **Node**: `@universe/engine/node` exporta `loadHavokForNode()` y `FileBackend` para tests, CI y el servidor dedicado.
- **Entrada ligera**: `@universe/engine/storage` exporta `WorldStore`, los backends y `parseWorldDocument` sin Babylon ni Havok. La usa el menú del cliente.
- **Migraciones**: `defineComponent(..., { version, migrations: { [n]: v_n → v_n+1 } })`. Al cargar, los datos antiguos se migran en memoria; si falta un paso o la versión es más nueva, el componente queda huérfano. El formato del documento tiene su propia cadena (`upgradeWorldDocument`), y un documento de formato más nuevo se rechaza con un mensaje claro.
- **Almacén de mundos** (`WorldStore`): revisiones inmutables (cada guardado crea una nueva y se conservan las 20 últimas) sobre un backend clave-valor: `MemoryBackend`, `IndexedDBBackend` (navegador) y `FileBackend` (Node, escritura atómica). El servidor dedicado usa SQLite con copias rotativas.
- **Editor** (`Editor`): seleccionar, colocar (cubo, esfera, cilindro, cápsula, punto de aparición), mover, rotar y escalar con gizmos, duplicar, borrar y editar componentes. Todo con deshacer/rehacer (`EditHistory`, instantáneas por entidad) y control de cambios sin guardar. El editor solo modifica el ECS: el render y la física se reconstruyen solos (reemplazar `Transform` o `PhysicsBody` rehace el cuerpo físico).
- **Modos del runtime**: `play` (simulación en marcha, cámara sigue al jugador) y `edit` (simulación en pausa, cámara libre con WASD).

## Principios

1. Los plugins nunca tocan Babylon: describen el mundo con datos y el núcleo lo traduce.
2. Todo el estado del mundo es serializable.
3. Código (Git, releases) y datos (mundos en local o en el servidor del jugador) separados.
4. Núcleo neutral: sin mecánicas de juego.
5. Los votos no saltan las validaciones técnicas.
6. El mismo código corre en solitario y en servidor.
7. Las cuentas son solo de Steam ([ADR 0009](adr/0009-cuentas-solo-steam.md)): sin registro propio, contraseñas de usuario ni otros proveedores.

## Infraestructura

| Pieza                                | Quién la opera                                                            |
| ------------------------------------ | ------------------------------------------------------------------------- |
| Servidor de votos (PostgreSQL + API) | El proyecto, desde [su repositorio](adr/0017-servidor-de-votos-aparte.md) |
| Repositorio universo, CI, releases   | El proyecto                                                               |
| Directorio de servidores públicos    | El proyecto (solo listado, sin tráfico de juego)                          |
| Servidores de juego y sus mundos     | Los jugadores                                                             |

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

Verificación: se ha comprobado en el navegador integrado de desarrollo que PLAY carga el motor y el WASM de Havok y que, al no haber GPU disponible, muestra el error de forma controlada. Las pruebas gráficas de la fase 11 cubren el renderizado en escritorio.

### Fase 2 — Mundos editables y persistencia local ✅

Funciona:

- Modo **EDITAR** (Tab) con la simulación en pausa y la cámara libre (WASD, arrastrar para orbitar, rueda para zoom).
- Paleta para añadir objetos, gizmos para mover, rotar y escalar (teclas 1/2/3), y selección con clic, con caja de contorno.
- Inspector: nombre, transformación (rotación en grados), forma y tamaño, color, estilo, visibilidad, física (estático, dinámico o animado; masa, fricción y rebote; añadir o quitar) y etiqueta del punto de aparición. Los valores no válidos se rechazan sin tocar el mundo.
- Atajos: deshacer y rehacer (botones y Ctrl+Z / Ctrl+Y / Ctrl+Shift+Z), duplicar (Ctrl+D), borrar (Supr) y centrar (F).
- Guardar (Ctrl+S) en IndexedDB como revisión nueva, con indicador de cambios sin guardar y aviso al cerrar la pestaña o salir con cambios.
- Historial de revisiones con opción de cargar cualquiera. Restablecer a Genesis original sin borrar el historial.
- Exportar e importar archivos `.world`. Lo importado se valida y los errores se explican en español. Los componentes de plugins ausentes se conservan.
- Aviso al cargar si hubo componentes migrados o conservados sin usar.
- Migraciones de componentes y de formato con tests.
- `?renderer=null`: el cliente usa `NullEngine` para probar la interfaz sin GPU. En desarrollo, `window.__universe` expone `runtime` y `editor` para depurar.
- Tests (85 en total, 59 del motor):
  - Almacén probado contra los tres backends.
  - Editor: colocar, borrar, deshacer y rehacer, duplicar, validación, cambios sin guardar y pausa del modo edición.
  - La física se reconstruye al mover un objeto: el jugador choca con el bloque en su nueva posición.
  - Ida y vuelta: editar, guardar, recargar y obtener un mundo idéntico.

Verificación en el navegador integrado (con `?renderer=null`, porque no hay GPU):

- Colocar, editar el tamaño, deshacer, rehacer, duplicar, borrar y guardar.
- Al recargar se mantiene lo guardado.
- Historial, Restablecer e importación (válida e inválida).

En la fase 11 se verificaron la selección con clic, el desplazamiento vertical con el gizmo y deshacer.

Pendiente (por fase): sandbox y plugin de ejemplo (3); Game Modes (4); menú funcional (5); base de datos, propuestas y votos (6); git y CI (7); API de agentes (8); multijugador real con Colyseus, SQLite y directorio (9); Electron (10).

Limitaciones conocidas:

- El chunk del juego pesa ~2,6 MB (~630 kB gzip), casi todo Babylon, más el WASM de Havok (~2 MB, ~670 kB gzip). Solo se descargan al pulsar PLAY; el menú no los carga. Queda pendiente reducirlo con imports `.pure` de Babylon 9 o con un único backend de render.
- Tras un salto, el personaje queda apoyado hasta 7 cm más abajo que en reposo, dentro del margen de contacto del controlador de Havok. Es invisible a simple vista.
- Las sombras llegaron en la fase 11. El postproceso sigue pendiente.
- ~~De momento hay un único espacio de mundo local («genesis»).~~ Resuelto en la Fase 5 con la biblioteca de mundos.
- Guardar en modo juego guarda también el estado de la simulación (p. ej. dónde quedó la caja dinámica). El indicador de cambios sin guardar solo cuenta las ediciones.

### Fase 3 — Sistema de plugins ✅

Funciona:

- **SDK** (`@universe/plugin-sdk`): `definePlugin`, `component` (Zod), `defineSystem` con consultas por nombre, prefabs para el editor, `PluginContext` (mundo, física, entrada, log), `CapabilityError` y tipos de los componentes del núcleo.
- **Sandbox**: un Web Worker por plugin en el cliente y `worker_threads` en Node para tests. El código es un bundle CommonJS con un `require` que solo resuelve el SDK y Zod. Se quitan del ámbito global la red, el almacenamiento y los workers.
- **Host** (`PluginHost`):
  - Carga en paralelo con huella de integridad.
  - Componentes en el espacio de nombres del plugin, con esquemas JSON validados (subconjunto seguro).
  - Instantánea por tick con solo las consultas declaradas y lote de comandos aplicado en el tick siguiente.
  - Cada comando se valida contra capacidades, propiedad de la entidad, esquema, límite de entidades y rango.
- **Vigilancia**: bucle infinito en `onTick` (1 s) u `onLoad` (3 s) → el plugin se detiene y el mundo sigue. Presupuesto por tick superado de forma continuada → aviso y luego desactivación. Errores continuados o mensajes no válidos → desactivación.
- **Lockfile** en el campo `plugins` del mundo: versiones exactas, actualización a compatibles más nuevas con aviso. Lo que no se carga queda como huérfano.
- **`universe-plugin build`**: rechaza imports de Node o de paquetes, valida el manifiesto y escribe `dist/meta.json` con la huella.
- **Plugin `jump-pads`**: componente `jump-pads:JumpPad`, prefab «Plataforma de salto» y sistema que lanza a personajes y objetos dinámicos. No hay código suyo en el motor.
- Motor:
  - `Runtime.addVelocity` y `applyImpulse`; los personajes lanzados siguen en el aire mientras suben.
  - `Editor.placePrefab` y `markUnsaved`.
  - `world.write:own` cubre las entidades creadas por el plugin y las que llevan alguno de sus componentes.
- Cliente:
  - Catálogo de plugins oficiales y Genesis con una plataforma de salto.
  - Prefabs de plugins en la paleta y formularios generados desde el esquema en el inspector, con «Añadir componente de plugin» y datos huérfanos visibles.
  - Diálogo **Plugins** con estado, capacidades, consumo por tick, rechazos y registro, y activar o quitar plugins del mundo sin perder datos.
- Tests (131 en total: 62 del motor y 37 del runtime de plugins):
  - jump-pads de extremo a extremo (worker + motor headless).
  - Capacidades denegadas, tanto en el SDK como con comandos falsificados enviados a mano.
  - `world.write:own` frente a `world.write:any`.
  - Bucle infinito en `onTick` y `onLoad`, presupuesto, errores, integridad, imports prohibidos y esquemas no admitidos.
  - Tipos del SDK sincronizados con el motor y CLI de build.

Verificación en el navegador integrado (`?renderer=null`):

- jump-pads se carga en un Web Worker real y lanza al jugador hasta ~6 m, con ~0,005 ms por tick.
- Colocar el prefab y editar la fuerza desde el formulario generado.
- Quitar el plugin del mundo: los datos de las plataformas se conservan como huérfanos. Volver a activarlo: funcionan con los valores editados.

Pendiente:

- CSP para los workers de plugins y plugins de servidores de terceros (9).
- Migraciones de componentes de plugins.
- Capacidades `physics.query`, `storage.world` y `net.broadcast` (9). Se pueden declarar, pero aún no tienen API. `ui.hud`, `ui.panel` y `players.read` se implementaron en la Fase 4.
- Plugins de la comunidad (7).

Limitaciones conocidas:

- El chunk del juego pesa ~2,9 MB (antes 2,6 MB; ahora incluye el host de plugins y el catálogo) y el worker de plugins, ~400 kB (casi todo Zod). El worker se descarga una vez y se reutiliza para cada plugin. El aviso de tamaño de Vite está en 3 MB.
- Cambiar los plugins de un mundo lo recarga: se conservan los cambios, pero el historial de deshacer empieza de cero y el jugador vuelve al punto de aparición.

Más detalles y límites del sandbox en [ADR 0007](adr/0007-sandbox-de-plugins.md).

### Fase 4 — Game Modes ✅

Funciona:

- **Contrato de Game Mode** (`defineGameMode`):
  - Reglas con esquema Zod, guardadas en el campo `rules` del mundo.
  - Ciclo de partida: `onStart`, `onPlayerJoin` y `onPlayerLeave`, `checkVictory` (después de los sistemas, en cada tick) y `onEnd`.
  - El host solo carga el Game Mode que elige el mundo (`gameMode`), y solo acepta de él un resultado válido, una única vez.
  - `host.match`: `none`, `running`, `ended` o `failed`.
- **UI declarativa**:
  - `ctx.ui.setHud` y `setScreen`, con nodos `text`, `timer`, `progress`, `button`, `list` y `stack`.
  - El host valida esquema y límites, y el cliente la dibuja sin HTML del plugin.
  - El cronómetro lo anima el cliente a partir de ticks.
  - Los botones vuelven al plugin (`onUiAction`), y solo se aceptan acciones que el plugin está mostrando.
- **`players.read`**: lista de jugadores y avisos de entrada y salida.
- **Game Mode `checkpoint-race`**:
  - Componente `Checkpoint` (orden y radio) y prefab «Anillo de control».
  - Cuenta atrás con el jugador retenido en la salida.
  - Anillos en orden y vueltas, con un marcador flotante sobre el siguiente anillo.
  - HUD con anillo y cronómetro, tiempo límite opcional, y victoria con tiempo y parciales.
  - La lógica de carrera es una función pura con tests.
- **Mundo semilla `circuito`**: cuatro anillos; el tercero está en una plataforma alta a la que solo se llega con la plataforma de salto (jump-pads).
- Motor:
  - Forma `torus` en `core:Renderable`.
  - Campo `rules` en el documento de mundo (aditivo, con valor por defecto; el formato sigue en v1).
- Cliente:
  - PLAY ofrece **MODO LIBRE** (Genesis) y **CARRERA** (Circuito); SERVIDOR queda pendiente (Fase 9). Cada mundo tiene su propio espacio local.
  - HUD de plugins.
  - Pantalla final con resultado, tiempo y parciales, y botones «Repetir», «Seguir explorando» y «Menú».
  - En **Plugins**: selector de modo de juego (libre o Game Mode) y formulario de reglas generado desde el esquema.
- Tests (154 en total: 64 del motor, 50 del runtime de plugins y 6 de checkpoint-race):
  - Ciclo de partida completo y reglas por defecto y no válidas.
  - Game Mode no elegido.
  - Botones de la UI, y UI sin capacidad, mal formada o demasiado grande.
  - Resultados de quien no es el Game Mode.
  - Carrera de extremo a extremo en el Circuito: cuenta atrás, orden de anillos, victoria con tiempo y parciales, y tiempo agotado.
  - Ruta física de la plataforma de salto a la plataforma alta.

Verificación en el navegador integrado (`?renderer=null`):

- PLAY → CARRERA carga el Circuito con los dos plugins en workers.
- Cuenta atrás; recorrer los anillos da «¡VICTORIA!» con tiempo y parciales, y el HUD termina en «Meta».
- «Repetir» empieza una partida nueva.
- Aplicar un tiempo límite de 2 s termina en «FIN DE LA PARTIDA».
- Cambiar a modo libre conserva los anillos como datos huérfanos, y volver a la carrera los recupera.

La fase 11 comprueba el aspecto de los anillos y el paso por el primero con teclado. La ruta de la plataforma de salto sí está probada con física real en los tests.

Pendiente:

- Pantallas con entrada de texto y posiciones de UI a elección del plugin.
- Partidas multijugador reales (9).
- ~~Selector de mundos y SETTINGS (5).~~ Hecho en la Fase 5.

Más detalles en [ADR 0008](adr/0008-game-modes-y-ui-declarativa.md).

### Fase 5 — Shell de interfaz ✅

Funciona:

- **Menú principal** con PLAY y SETTINGS activos. COMMUNITY (Fase 6) y CONTRIBUTE (Fase 8) están desactivados, con su fase y una cinta de obra.
- **Navegación**: ruta de migas bajo el título, y Escape vuelve atrás en los menús.
- **PLAY** tiene tres opciones: **MUNDOS LOCALES**, y **CONECTAR A SERVIDOR** y **EXPLORAR SERVIDORES**, estas dos marcadas como pendientes (Fase 9).
- **Mundos locales** (`WorldLibrary`, [ADR 0010](adr/0010-biblioteca-de-mundos-locales.md)):
  - La lista une los mundos guardados con los mundos semilla aún sin guardar.
  - Crear desde una plantilla, renombrar, duplicar, exportar e importar `.world` (siempre como mundo nuevo).
  - Papelera con restaurar y «Eliminar para siempre» con confirmación.
  - Cada cambio crea una revisión; ninguno sobrescribe.
  - Al salir de un mundo se vuelve a la lista.
  - Un mundo importado no tiene versión original: «Restablecer» queda desactivado.
- **SETTINGS** (`localStorage`, validado con Zod; un valor dañado vuelve al de serie sin perder el resto):
  - Gráficos: renderizado automático (WebGPU o WebGL2) o WebGL2 forzado, resolución al 100, 75 o 50 % y mostrar u ocultar FPS.
  - Cámara: sensibilidad (`FollowCamera.setControls`) e invertir el eje vertical.
  - Lista de controles.
  - Cambiar las teclas y el audio quedan marcados como pendientes.
- **Motor**: entrada `@universe/engine/storage` (sin Babylon) y `FollowCamera.setControls`.
- **Repositorio**: `.gitattributes` fija los finales de línea en LF. Sin él, Git en Windows los convertía a CRLF y `pnpm check` fallaba en Prettier.
- **Tests**: 185 unitarios (69 del motor y 26 del cliente: biblioteca, ajustes y menús) y 8 e2e con Playwright (`pnpm e2e`):
  - Recorren todo el menú y comprueban lo pendiente.
  - Crear, renombrar, duplicar, papelera, restaurar y eliminar, sobreviviendo a recargar.
  - Importar archivos válidos y no válidos.
  - Jugar, guardar y volver a la lista.
  - Restablecer.
  - Los ajustes se guardan y se aplican.

Verificación en el navegador integrado (`?renderer=null`): crear, jugar, guardar, papelera, restaurar y SETTINGS, sin errores en consola.

Pendiente:

- Reasignar teclas y audio.
- Los e2e no forman parte de `pnpm check`: necesitan Chromium (`pnpm --filter @universe/client e2e:install`). El workflow los ejecuta por separado desde la Fase 7.

### Fase 6 — Gobernanza y COMMUNITY

- Fastify publica el contrato en `/docs/json`. Drizzle aplica las migraciones de PostgreSQL y ejecuta las consultas parametrizadas. PGlite permite ejecutar las mismas pruebas con una base efímera.
- La identidad web se comprueba por Steam OpenID. La cookie de sesión, el token de juego Ed25519 y las credenciales de agente tienen usos independientes. El simulador solo funciona en local y se rechaza en producción.
- COMMUNITY incluye propuestas, filtros, historial de aprobaciones, cambios, permisos y resultados. El voto es único por SteamID y propuesta. La política se lee al abrir y se conserva al cierre. La [ADR 0011](adr/0011-gobernanza-y-publicacion.md) describe la política de perfiles privados y la revisión de arquitectura.

### Fase 7 — Git, CI y publicación local

- El servicio de repositorio usa Git bare independiente, ramas de propuesta, rutas restringidas, un clon temporal por operación y comprobación de la revisión. Para plugins nuevos genera el paquete y actualiza el lockfile. El cliente descubre los bundles compilados y las nuevas semillas.
- La CI ejecuta las comprobaciones y la compilación en contenedores distintos, sin red y con recursos limitados. El cliente puede abrir una preview firmada en un origen local independiente mediante `pnpm preview:package`.
- Tras la aprobación, un mantenedor inicia el rebase y una segunda validación antes de publicar main, etiqueta y paquete firmado. La plataforma no publica en el remoto de desarrollo. [Guía de configuración y pruebas](AGENT_API.md).

### Fase 8 — CONTRIBUTE y agentes

- CONTRIBUTE ofrece borradores, seguimiento, concesión y revocación de permisos. Los permisos distinguen creación, escritura, repetición de pruebas y solicitud de integración. Las acciones conservan el titular y el identificador de agente.
- [REST y MCP por stdio](AGENT_API.md) permiten leer el código y la documentación del repositorio de publicación. El [ejemplo](../examples/agent-demo/index.mjs) añade un prefab de baliza con un test y obtiene una preview.
- Pendientes de validación externa el acceso con una cuenta Steam real y el workflow en GitHub.

### Fase 9 — Servidor dedicado y multijugador

- [ADR 0012](adr/0012-servidor-autohosteado.md). Una sala Colyseus por mundo y proceso con NullEngine, Havok y un aislamiento V8 por plugin. El host valida los comandos y dirige el HUD de carrera al jugador correspondiente.
- PLAY admite dirección, código y exploración del directorio. Tras revisar los permisos, el cliente solicita una reserva y envía acciones. Interpola las réplicas y anticipa el desplazamiento horizontal propio. El editor local queda separado.
- La plataforma emite identidades Ed25519 ligadas al origen del servidor. Los operadores gestionan claves del directorio con Steam. Un desafío verifica que el servidor responde antes de incluirlo en el listado durante 60 segundos.
- SQLite guarda revisiones, copias y vetos. [Guía de alojamiento](SELF_HOSTING.md) con CLI, Docker, comandos de administración y restauración.
- Dos contextos Chromium jugaron en la misma sala de Circuito con Steam simulado.

### Fase 10 — Escritorio

- [ADR 0013](adr/0013-escritorio.md). Electron carga el cliente compilado y ofrece un puente limitado al marco local. La biblioteca usa WorldStore en archivos con revisiones atómicas.
- PLAY → HOSTEAR PARTIDA abre una sala privada en loopback o una IPv4 de red local. El servidor dedicado ejecuta los plugins en un proceso de Node separado. Las copias multijugador se identifican por la huella del documento de partida y persisten en SQLite.
- El anfitrión y otro cliente Chromium entraron en Circuito con contraseña. La prueba verifica los dos jugadores, el cierre y la conservación del mundo individual.
- La [guía de escritorio](DESKTOP.md) cubre el paquete para Windows x64 y Steam OpenID con plataforma configurada. Quedan pendientes el App ID, los tickets, el navegador de Steam y Steam Datagram Relay.

### Fase 11 — Iluminación, sombras y materiales

- El [ADR 0014](adr/0014-entorno-visual.md) describe la separación entre las preferencias visuales y los datos del mundo. En local y en red, el cliente aplica los ajustes de sombras, cielo y niebla al crear el runtime.
- `babylon/environment.ts` coordina la luz ambiental, la luz solar y el contraluz. `sky.ts` genera una panorámica determinista. `RenderBridge` registra los objetos que proyectan sombras y `MaterialCache` comparte las texturas de paneles, retículas y cilindros.
- La cámara conserva la órbita al desplazarse. El editor registra el módulo de intersección de rayos de Babylon para seleccionar las mallas con el puntero.
- En esta fase las pruebas gráficas cubrían la edición en Genesis y la carrera de Circuito. El escenario jugable y las pruebas gráficas cambiaron en la fase 12.

### Fase 12 — Personaje humano y movimiento

- `main.tsx` carga `Player.tsx` en web y escritorio. Solo la compilación separada `workshop` carga `App.tsx` para regresión. [ADR 0015](adr/0015-personaje.md).
- `game/movement.ts` crea la superficie y el punto de aparición en memoria. El personaje transitorio recibe el modelo incrustado `human.glb` y un controlador físico. No se monta el editor ni se abre la biblioteca. No hay plugins, pantallas, servicios ni audio en esta escena.
- A 60 Hz, `Movement` aplica aceleración, frenada y giro a las acciones. Havok resuelve el desplazamiento. `LocomotionAnimator` mezcla las pistas del esqueleto por articulación y sincroniza los dos saltos con el despegue, el vuelo y la llegada al suelo.
- El ejecutable carga `apps/desktop/src/player.ts` con perfil separado, sin puente nativo y con el audio silenciado. `pnpm desktop:graphics` captura la marcha, la carrera y los saltos en modo automático y WebGL2.

### Fase 13 — Propuestas mediante pull requests

- [ADR 0016](adr/0016-propuestas-por-pull-request.md). Las pull requests abiertas hacia `main` son las propuestas. `vanilla` conserva el juego original.
- `packages/shared/src/pulls.ts` lee GitHub y resume la descripción y la CI. Lo usa el juego cuando el servidor de votos no responde, y describe las respuestas que espera de él.
- El servidor de votos está en `Juategi/beyond_universe_votes` ([ADR 0017](adr/0017-servidor-de-votos-aparte.md)). Guarda un voto por cuenta de Steam y propuesta, junto con el commit votado, y sirve también el juego web.
- `Player.tsx` carga `proposals/Proposals.tsx` al pulsar P. Mientras está abierto, el personaje no recibe acciones.
- En escritorio, `remote.ts` reenvía `/api` al servidor de votos y abre el acceso con Steam. Lo comparten el juego y la aplicación del taller. Los permisos se limitan a escribir texto en el portapapeles.
