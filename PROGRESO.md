# Progreso del proyecto

Estado del desarrollo de Universe: en qué fase estamos, qué se ha hecho en cada una, cómo se ha verificado y qué queda pendiente. La descripción de cada parte del proyecto está en [AGENTS.md](AGENTS.md), y el plan completo en [docs/PLAN.md](docs/PLAN.md).

Última actualización: 26 de diciembre de 2026.

## Resumen

**La fase 13 convierte las pull requests de GitHub en las propuestas del juego.** La tecla P abre un tablón donde cada persona da un voto a las que le gustan y copia un prompt para que su agente prepare la suya. La rama `vanilla` conserva el juego original. Los votos los guarda un servidor aparte, en el repositorio [`beyond_universe_votes`](https://github.com/Juategi/beyond_universe_votes). **Funciona en local y falta desplegarlo en la nube.** Hasta entonces, el resto de jugadores puede leer el tablón pero no votar.

El resto sigue como en la fase 12. Se puede mover a un personaje humano y girar o acercar la cámara sobre una superficie vacía. El paisaje es decorativo. No hay objetos interactivos, construcción, menús, objetivos, multijugador, música ni sonidos.

- `pnpm dev` abre el cliente web en desarrollo. `pnpm desktop` ejecuta la misma escena en Electron.
- WASD o flechas para caminar, Mayús para correr y Espacio para saltar. Arrastrar el ratón gira la cámara y la rueda ajusta la distancia.
- Los mundos guardados se conservan intactos. Las funciones de las fases anteriores se mantienen en el repositorio y se prueban en una compilación separada (`workshop`).
- `main` recibe las propuestas integradas y `vanilla` conserva el juego base, con el tablón de propuestas incluido y sin contribuciones de la comunidad.

| Fase | Nombre                                   | Estado                | Commit                       |
| ---- | ---------------------------------------- | --------------------- | ---------------------------- |
| 0    | Andamiaje del monorepo                   | ✅ Completada         | `d3a0d7e`                    |
| 1    | Núcleo del motor                         | ✅ Completada         | `d3a0d7e`                    |
| 2    | Mundos editables y persistencia local    | ✅ Completada         | `5aec16e`                    |
| 3    | Sistema de plugins                       | ✅ Completada         | `840e6b0`                    |
| 4    | Game Modes                               | ✅ Completada         | `3f20dc8`                    |
| 5    | Shell de interfaz                        | ✅ Completada         | rama `fase-5/shell-interfaz` |
| 6    | Plataforma, cuentas Steam y votación     | Implementada en local | —                            |
| 7    | Flujo Git, CI y releases                 | Implementada en local | —                            |
| 8    | API para agentes                         | Implementada en local | —                            |
| 9    | Servidor dedicado autohosteable          | Implementada en local | —                            |
| 10   | Escritorio (Electron y Steam OpenID)     | Implementada en local | —                            |
| 11   | Iluminación, sombras, cielo y materiales | Implementada en local | —                            |
| 12   | Personaje humano y movimiento            | Implementada en local | —                            |
| 13   | Propuestas mediante pull requests        | Falta la nube         | rama `vanilla`               |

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
| Biblioteca de mundos locales sobre `WorldStore`; borrar exige papelera y confirmación                 | ADR 0010           |
| Gobernanza, propuestas y publicación en un repositorio independiente                                  | ADR 0011           |
| Simulación autoritativa en servidores autohosteados                                                   | ADR 0012           |
| Electron, archivos y proceso hijo de Node para salas privadas                                         | ADR 0013           |
| Entorno y calidad gráfica por cliente, independientes de la simulación                                | ADR 0014           |
| Escena de movimiento aislada y mezcla de animaciones del personaje                                    | ADR 0015           |
| Propuestas como pull requests de GitHub, votos con Steam e integración manual                         | ADR 0016           |
| Servidor de votos en un repositorio propio, fuera del alcance de las propuestas                       | ADR 0017           |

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

### Fase 5 — Shell de interfaz ✅ (rama `fase-5/shell-interfaz`)

- **Menú principal**:
  - PLAY y SETTINGS activos.
  - COMMUNITY (Fase 6) y CONTRIBUTE (Fase 8) desactivados, con su fase y una cinta de obra.
  - Ruta de migas bajo el título; Escape vuelve atrás.
- **PLAY**: MUNDOS LOCALES; CONECTAR A SERVIDOR y EXPLORAR SERVIDORES pendientes (Fase 9).
- **Mundos locales** (`WorldLibrary`, ADR 0010):
  - La lista une los mundos guardados con los mundos semilla todavía sin guardar. Los espacios `genesis` y `circuito` de antes siguen ahí, sin migración.
  - Crear desde una plantilla (id único sacado del nombre), renombrar, duplicar, exportar e importar `.world` (siempre como mundo nuevo). Cada cambio crea una revisión nueva.
  - Papelera: oculta sin borrar; se puede restaurar o exportar. «Eliminar para siempre» solo desde la papelera y con confirmación.
  - Al salir de un mundo se vuelve a la lista.
  - «Restablecer» vuelve a la plantilla de origen; en un mundo importado queda desactivado.
- **SETTINGS** (en `localStorage`, validados con Zod):
  - Renderizado (automático o WebGL2), resolución (100, 75 o 50 %) y mostrar u ocultar FPS.
  - Sensibilidad e inversión del eje vertical de la cámara.
  - Lista de controles.
  - Reasignar teclas y audio: pendientes.
- **Motor**:
  - Entrada `@universe/engine/storage` sin Babylon: el menú lista mundos sin descargar el motor (un test lo garantiza).
  - `FollowCamera.setControls`.
- **Tests e2e** con Playwright (`apps/client/e2e`) sobre el build de producción y con `?renderer=null`: recorren todo el menú, el ciclo completo de los mundos, la importación, jugar y guardar, Restablecer y SETTINGS.
- **Errores encontrados y corregidos**:
  - En Windows, Git convertía los finales de línea a CRLF y `pnpm check` fallaba en Prettier en todos los archivos. `.gitattributes` fija LF.
  - El control de sensibilidad no tenía nombre accesible: la etiqueta se asociaba al `<output>`. Lo detectó el test e2e.
  - Dentro de un mundo, «Restablecer» no dejaba el mundo como no guardado; ahora sí.

### Fase 6 — Comunidad y votación

- PostgreSQL con Drizzle y migración inicial. El cliente usa cookies HttpOnly de mismo origen. Las credenciales de juego llevan el SteamID64 y se firman con Ed25519.
- COMMUNITY lista propuestas y resultados. Las reglas se leen por categoría desde `governance.yaml` al abrir la votación. La base de datos comprueba la identidad humana al votar y garantiza un voto por SteamID y propuesta.
- Probado con Steam simulado y respuestas OpenID controladas, PGlite y PostgreSQL 17. Falta validar una sesión real con Steam.

### Fase 7 — Integración técnica

- Git bare separado, ramas de propuesta, validación de rutas y manifiestos, pruebas y compilación en Docker sin red. La publicación repite la CI tras el rebase e incluye etiquetas, changelog, archivo y firma.
- El lector de paquetes comprueba la firma y sirve el cliente en memoria en un puerto local. La prueba usa un repositorio efímero. No se han publicado versiones externas.
- Pendientes la recuperación automática de trabajos interrumpidos y la resolución asistida de conflictos. Ver [ADR 0011](docs/adr/0011-gobernanza-y-publicacion.md).

### Fase 8 — Contribuciones mediante agentes

- CONTRIBUTE permite crear propuestas y administrar permisos revocables. Los agentes tienen REST y MCP por stdio, con atribución al titular. No pueden votar ni publicar.
- El ejemplo crea un plugin con una baliza para el editor y obtiene una preview mediante la CI. [Configuración y ejemplo](docs/AGENT_API.md).

### Fase 9 — Servidor dedicado autohosteable

- Colyseus, simulación a 60 Hz en NullEngine y Havok, predicción horizontal acotada e interpolación. HUD individual en la carrera y avisos de sala con `net.broadcast`. Los plugins de red se ejecutan en el servidor con `isolated-vm`. Ver [ADR 0012](docs/adr/0012-servidor-autohosteado.md).
- PLAY permite revisar permisos, versiones y huellas antes de reservar. La identidad Steam se verifica sin conexión, con credenciales específicas por origen. Los invitados solo se admiten en privado o sin listar.
- Directorio de servidores con claves revocables, comprobación de alcance y caducidad. Administración por consola y SteamID64. SQLite conserva revisiones y vetos. Hay copias rotativas y restauración como revisión adicional. [Guía de CLI y Docker](docs/SELF_HOSTING.md).

### Fase 10 — Escritorio

- Electron con cliente local aislado y biblioteca en archivos. El cliente web conserva IndexedDB. Se pueden intercambiar mundos mediante exportación e importación.
- HOSTEAR PARTIDA permite seleccionar un mundo, una interfaz privada, aforo, puerto y contraseña opcional. Se comparte dirección o código. La sala persiste en SQLite por separado del original. [ADR 0013](docs/adr/0013-escritorio.md).
- `pnpm desktop:package` crea una carpeta para Windows x64 con Electron, Node, mundos, plugins y servidor. La [guía](docs/DESKTOP.md) describe la configuración de Steam OpenID y los pasos pendientes de Steamworks.

### Fase 11 — Calidad visual

- Genesis y Circuito comparten un cielo panorámico de amanecer, niebla, iluminación cálida y fría, sombras dinámicas y materiales procedurales. Las montañas y el planeta forman parte del fondo.
- SETTINGS permite elegir sombras altas (2048 px), medias (1024 px) o desactivadas y quitar el cielo panorámico y la niebla. Se aplica al entrar en un mundo local o de red. Se conserva el formato de los mundos.
- La cámara mantiene el zoom al desplazarse y el editor reconoce los clics sobre las mallas. [ADR 0014](docs/adr/0014-entorno-visual.md).

### Fase 12 — Personaje y movimiento

- El cliente crea un suelo plano y una aparición en memoria. Solo se ve al personaje sobre el suelo, con iluminación y fondo de la fase 11.
- El [modelo de Quaternius](apps/client/src/assets/CREDITS.md) incluye cinco animaciones. Se mezclan reposo, marcha, carrera y dos saltos según el movimiento. Havok controla la altura y el aterrizaje.
- El ejecutable de Windows funciona sin servidor y mantiene el sonido silenciado. [ADR 0015](docs/adr/0015-personaje.md).

### Fase 13 — Propuestas mediante pull requests

- **Tablón** en el juego con título, resumen, estado de la CI y votos. Un voto por cuenta de Steam y propuesta, que se puede retirar. Avisa si la propuesta cambió después de recibir votos.
- **Prompt** copiable con la idea de cada persona. Guía al agente desde la descarga hasta la pull request e insiste en un título y un resumen claros.
- **Comprobación** del título y la descripción en cada pull request y en local, con plantilla de GitHub y [CONTRIBUTING.md](CONTRIBUTING.md).
- **Servidor de votos** en su propio repositorio, con composición de Docker, copias y restauración. El juego se prueba con uno ficticio (`apps/client/e2e/votes.mjs`).
- **Sin servidor de votos**, el juego lee las propuestas de GitHub y desactiva el voto.
- **Escritorio**: acceso con Steam, copia al portapapeles y enlaces en el navegador del sistema.
- **CI**: el primer envío a GitHub falló porque un test daba 300 ms a un plugin para arrancar. Ahora da 2 segundos.

## Tests

| Paquete                              | Tests   | Qué cubren                                                                                                                                                                                    |
| ------------------------------------ | ------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@universe/engine`                   | 76      | ECS, scheduler, migraciones, formato de mundo, almacén (3 backends y entrada sin Babylon), runtime headless con física, editor, cámara, assets, iluminación y sombras                         |
| `@universe/plugin-runtime`           | 52      | jump-pads y checkpoint-race de extremo a extremo, capacidades denegadas, aislamiento, Game Modes, UI, esquemas, lockfile, tipos del SDK                                                       |
| `@universe/plugin-sdk`               | 8       | API de plugins y Game Modes, manifiesto                                                                                                                                                       |
| `@universe/gamemode-checkpoint-race` | 6       | Lógica pura de la carrera                                                                                                                                                                     |
| `@universe/protocol`                 | 9       | Mensajes de red, `server.yaml` (incluidas las reglas de Steam) e información pública                                                                                                          |
| `@universe/contrib`                  | 12      | Texto de las pull requests, plantilla y rutas por categoría                                                                                                                                   |
| `@universe/shared`                   | 9       | Versiones, compatibilidad semver y lectura de pull requests                                                                                                                                   |
| `@universe/plugin-tools`             | 3       | Build de plugins e imports prohibidos                                                                                                                                                         |
| `@universe/plugin-jump-pads`         | 3       | Geometría de las plataformas                                                                                                                                                                  |
| `@universe/dedicated-server`         | 9       | Configuración, acceso, aforo, consola, SQLite y aislamiento                                                                                                                                   |
| `@universe/platform`                 | 18      | Directorio, OpenAPI, Steam, identidad, permisos, voto y cierre, revisión, rutas y MCP                                                                                                         |
| `@universe/client`                   | 34      | Prompt y tablón, movimiento, animaciones, física, predicción, interpolación y biblioteca de mundos (crear, renombrar, duplicar, importar, papelera), ajustes, menú principal, PLAY y SETTINGS |
| `@universe/desktop`                  | 7       | Enlaces permitidos, revisiones en archivos, papelera, validación de mensajes, recursos locales y orígenes permitidos                                                                          |
| **Total**                            | **246** |                                                                                                                                                                                               |
| `@universe/client` (e2e, Playwright) | 15      | Personaje, votación, copia del prompt y lectura sin plataforma. Regresión de los menús, mundos, multijugador y plataforma en la compilación separada                                          |
| Escritorio (Playwright)              | 3       | Inicio sin acceso a mundos y sin audio. Tablón, voto y prompt. Regresión de la sala privada en un perfil temporal                                                                             |
| Gráficos (Electron)                  | 2       | Reposo, marcha, carrera, salto desde parado y en carrera en modo automático y WebGL2                                                                                                          |

## Cómo se ha verificado

- Fase 12 en Windows x64. Vitest comprueba las pistas del esqueleto, el movimiento, los saltos y el aterrizaje con Havok. Playwright prueba el teclado, la ausencia de menús y las capturas del ejecutable en modo automático y WebGL2.

- Fase 11 en Windows x64 con Electron. Se revisaron las capturas de ambos mundos con WebGPU y WebGL2. La prueba gráfica seleccionó la caja en Genesis, la movió con el gizmo, deshizo la edición y cruzó el primer anillo de Circuito con el teclado. Se comprobó también el aspecto con las sombras y el cielo desactivados.

- Fase 10 en Windows x64 con Node 24.13, Electron y Chromium con NullEngine. Se abrió un mundo creado desde Circuito, se comprobó el HUD de ambos jugadores y la persistencia independiente de la sala. Se probó también el ejecutable empaquetado. El acceso a COMMUNITY se verificó con el simulador de Steam.

- Fase 9 en Node 24 y Docker Linux. Dos clientes Chromium con `?renderer=null` y Steam simulado entraron en Circuito por directorio y dirección. El jugador que cruzó el primer anillo avanzó al segundo mientras el otro seguía en el primero. La instancia privada dejó de aparecer. Se probaron también la restauración de SQLite y las rutas de plataforma con PostgreSQL 17.

- Fases 6–8 en Windows con Node 24.13 y Docker Linux. Pasaron `pnpm check`, `pnpm e2e` y los 16 tests de plataforma tanto en PGlite como en PostgreSQL 17.
- La integración con PostgreSQL 17 y Git temporal creó una propuesta desde el agente, ejecutó la CI sin red, emitió un voto de prueba y volvió a ejecutar la CI al integrar. Chromium verificó que el plugin de baliza se podía activar en Genesis desde la preview firmada y la versión local de prueba `v0.1.1`. No se creó ninguna etiqueta en el repositorio de desarrollo.
- La plataforma compilada redirigió a Steam. El retorno de OpenID se probó con respuestas controladas. Quedan pendientes el acceso con cuenta real y la ejecución del workflow en GitHub.

- Cada fase terminó con `pnpm check` en verde antes del commit. Desde la Fase 5 también con `pnpm e2e`.
- Las pruebas de interfaz se hicieron en el navegador integrado de desarrollo con `?renderer=null`, porque ese navegador no tiene GPU:
  - Editar, guardar, recargar, importar y exportar.
  - Plugins en Web Workers reales: el jugador sube unos 6 m con unos 0,005 ms por tick.
  - Activar y quitar plugins sin perder datos.
  - La carrera completa con victoria y tiempo límite, «Repetir», y el cambio entre modo libre y carrera.
  - Fase 5: crear un mundo, jugarlo, guardarlo, llevarlo a la papelera y restaurarlo, y SETTINGS, sin errores en consola.
- La física (saltos, colisiones, la ruta de la plataforma de salto a la plataforma alta) está probada en Node con Havok real.

## Límites conocidos

- **Votación**. El servidor de votos solo está desplegado en local, así que nadie más puede votar todavía. Faltan el alojamiento y el dominio, y fijar ese origen en el ejecutable de escritorio. El acceso con una cuenta real de Steam está sin probar. Sin `STEAM_API_KEY`, o con un perfil privado, una cuenta espera siete días desde su primer acceso para votar.
- **Ramas**. `main` y `vanilla` no tienen reglas de protección en GitHub.

El personaje actual tiene un único aspecto estilizado. Se controla con teclado y ratón. El suelo se repite y la escena se reinicia al cerrar.

### Límites de las fases 0–11

- **Tamaño de descarga**: el chunk del juego pesa ~2,9 MB (casi todo Babylon), más el WASM de Havok (~2 MB) y el worker de plugins (~400 kB, casi todo Zod). Solo se descargan al entrar en un mundo. Queda pendiente reducirlo (imports `.pure` de Babylon, un único backend de render).
- **Mundos y guardado**:
  - Los mundos de la papelera siguen ocupando espacio hasta eliminarlos definitivamente.
  - Guardar en modo juego guarda también el estado de la simulación.
  - Cambiar los plugins o el modo de un mundo lo recarga: se conservan los cambios, pero el historial de deshacer empieza de cero.
- **Seguridad de los plugins**:
  - Un `import()` dinámico desde un plugin solo se puede bloquear con CSP en el worker. En solitario se ejecutan plugins del catálogo local. En red el navegador no ejecuta código de terceros.
  - En el navegador el presupuesto de CPU lo mide el propio sandbox. En el servidor lo mide el host mediante V8. El vigilante de bloqueos sí lo mide el host.
  - Los navegadores no permiten limitar la memoria de un Web Worker.
- **Simulación y Game Modes**:
  - Hay un tick de latencia (16 ms) entre lo que ve un plugin y el efecto de sus comandos.
  - Las entidades creadas por plugins no se guardan con el mundo (llegará `storage.world`).
  - Las migraciones de componentes de plugins aún no existen.
  - Las capacidades `physics.query` y `storage.world` se pueden declarar, pero aún no tienen API.
- **Multijugador**. Pendientes los modelos glTF remotos, la reconexión automática, la edición compartida y la verificación en Internet con Steam real y TLS. La insignia compara los metadatos declarados con la distribución local. No acredita qué binario ejecuta un tercero.
- **Interfaz**:
  - Los ajustes se aplican al entrar en un mundo, no mientras se juega.
  - Los tests e2e no forman parte de `pnpm check`, porque necesitan Chromium (`pnpm --filter @universe/client e2e:install`). El workflow de CI los ejecuta por separado.
- **Detalles menores**:
  - Tras un salto, el personaje puede quedar hasta 7 cm más abajo que en reposo (margen de contacto de Havok; invisible a simple vista).
  - Las sombras se limitan a una zona de 48 m alrededor del objetivo de la cámara. No hay postproceso.

- **Escritorio**. Las pruebas usaron dos clientes en el mismo equipo. Pendientes las pruebas con dos equipos en red local, otras GPU, firma de distribución y Steam real.

## Trabajo posterior al plan 0–10

- La fase 11 mejoró los gráficos y la fase 12 acotó el juego al movimiento del personaje. El resto de los sistemas queda fuera de esta versión.

- Resolver la decisión sobre el App ID antes de integrar tickets de sesión, navegador de servidores de Steam y Steam Datagram Relay. La [guía de escritorio](docs/DESKTOP.md) recoge los pasos.

## Decisiones pendientes

Decisiones del responsable del proyecto que aún no están confirmadas. Las opciones implementadas son valores por defecto que se pueden cambiar.

| Decisión                                | Fase | Estado                            | Detalle                                                                                                                                                                                                                                                           |
| --------------------------------------- | ---- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Qué lleva SETTINGS                      | 5    | Propuesta aplicada, sin confirmar | Hoy: renderizado (automático o WebGL2), resolución, sombras, cielo y niebla, FPS, sensibilidad e inversión de la cámara, y lista de controles. Reasignar teclas y audio, pendientes. Falta confirmar si sobra o falta algo (por ejemplo, idioma o accesibilidad). |
| Cómo se borran los mundos locales       | 5    | Propuesta aplicada, sin confirmar | Papelera que oculta sin borrar, y «Eliminar para siempre» solo desde ella y con confirmación (ADR 0010). Alternativa: borrar directamente con confirmación y exportación previa.                                                                                  |
| GitHub o git propio                     | 7    | Resuelta, GitHub (ADR 0016)       | Git independiente con simple-git y Docker sin red según el plan. El workflow de GitHub verifica el repositorio de desarrollo. Queda abierta la alternativa de GitHub App.                                                                                         |
| Clave de la Steam Web API               | 6    | Propuesta aplicada, sin confirmar | Opcional. Si la fecha no está disponible se cuenta desde la primera sesión Steam verificada. La espera por defecto es de siete días.                                                                                                                              |
| Pagar un App ID de Steam (Steam Direct) | 10   | Abierta                           | Sin App ID solo funciona el inicio de sesión con Steam OpenID. Con él llegan los session tickets en escritorio, el navegador de servidores de Steam y Steam Datagram Relay.                                                                                       |

## Historial de commits

| Commit    | Fecha            | Descripción                                                   |
| --------- | ---------------- | ------------------------------------------------------------- |
| `c537e78` | 2026-12-26       | Fases 6 a 12                                                  |
| `a54f247` | 2026-12-20       | Fase 5, menú, mundos locales y SETTINGS                       |
| `95dda5a` | 2026-12-15 16:52 | Cuentas solo con Steam                                        |
| `3f20dc8` | 2026-12-15 16:44 | Fase 4: Game Modes, UI declarativa y carrera checkpoint-race  |
| `840e6b0` | 2026-12-15 16:23 | Fase 3: sistema de plugins con sandbox y plugin jump-pads     |
| `5aec16e` | 2026-12-15 15:56 | Fase 2: mundos editables y persistencia local                 |
| `d3a0d7e` | 2026-12-15 13:03 | Fases 0 y 1: monorepo y núcleo del motor (Babylon.js + Havok) |
