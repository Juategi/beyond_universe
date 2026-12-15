# ADR 0008 — Game Modes como plugins con ciclo de partida, y UI declarativa

- Estado: aceptada
- Fecha: 2026-12-15
- Desarrolla: [ADR 0003](0003-plugins-datos-y-sandbox.md) y [ADR 0007](0007-sandbox-de-plugins.md)

## Contexto

El núcleo es neutral (sin objetivos ni puntuación), pero el juego necesita partidas con reglas, victoria y una interfaz propia. Esas partidas las escribirá la comunidad, así que su código corre en el sandbox como el de cualquier plugin y nunca toca el DOM.

## Decisión

- **Un Game Mode es un plugin `kind: "gamemode"`** que, además de componentes, sistemas y prefabs, declara `rules` (esquema Zod) y el ciclo `onStart`, `onPlayerJoin` / `onPlayerLeave`, `checkVictory` y `onEnd`. Se define con `defineGameMode`.
- **El mundo elige su Game Mode**: `gameMode` (id o `free`) y `rules` en el documento, con el Game Mode fijado en el lockfile `plugins`. El host solo carga el Game Mode que elige el mundo y le envía sus reglas. El propio Game Mode las valida en el sandbox; si no son válidas, no se carga y la partida queda como fallida, con el motivo.
- **`checkVictory` se llama después de los sistemas, en cada tick.** El primer resultado termina la partida: `{ winners, reason, time?, details? }`. El host lo valida y solo lo acepta del Game Mode activo, una vez. El estado de la partida (`host.match`) es `none`, `running`, `ended` o `failed`.
- **UI declarativa**: un plugin no dibuja, describe. `ctx.ui.setHud(node)` (capacidad `ui.hud`) y `ctx.ui.setScreen(node)` (`ui.panel`) reciben un árbol de nodos `text`, `timer`, `progress`, `button`, `list` y `stack`. El host lo valida (esquema, 5 niveles, 128 nodos, textos de 200 caracteres) y el cliente lo dibuja con sus propios componentes: nunca hay HTML del plugin.
  - El sandbox solo envía la UI cuando cambia.
  - El cronómetro (`timer`) se expresa en ticks y lo anima el cliente, así que el plugin no tiene que mandar la hora 60 veces por segundo.
  - Los botones devuelven `onUiAction(ctx, action, playerId)` al plugin en el siguiente tick. El host solo acepta acciones de botones que el plugin está mostrando.
- **`players.read`** da a los plugins la lista de jugadores (id y entidad del personaje), y con ella los avisos de entrada y salida.
- **Pantalla final estándar**: el cliente muestra el resultado (victoria o fin, motivo, tiempo, parciales) con «Repetir», «Seguir explorando» y «Menú». Un Game Mode puede añadir su propia pantalla.
- **Repetir** recarga el mundo tal como se abrió: worker nuevo y estado limpio, sin depender de que el Game Mode sepa reiniciarse.

## Consecuencias

- La misma partida funcionará en el servidor dedicado (Fase 9): el ciclo y la UI ya pasan por mensajes, y `players.read` prepara el multijugador.
- El primer Game Mode, `checkpoint-race`, tiene la lógica de carrera como función pura con tests propios. Necesitó `world.write:any` para retener al jugador durante la cuenta atrás (solo los Game Modes la reciben) y un componente de forma nuevo en el núcleo, el toroide, para los anillos.
- La respuesta de un tick se aplica en el siguiente, así que la UI y el resultado llegan con 16 ms de retraso. En carreras, el tiempo se mide en ticks dentro del Game Mode, así que no le afecta.
- Pendiente: pantallas con formularios (entrada de texto), estilos o posiciones de la UI a elección del plugin, y partidas multijugador con más de un jugador real (Fase 9).
