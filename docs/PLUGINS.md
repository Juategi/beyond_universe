# Cómo escribir un plugin

Un plugin añade mecánicas o contenido al universo sin tocar el motor. Se ejecuta aislado en su propio worker: no ve Babylon, el DOM ni la red. Lee el mundo mediante consultas y lo modifica mediante comandos que el motor valida. El ejemplo completo es [`plugins/jump-pads`](../plugins/jump-pads).

## Estructura

```
plugins/<id>/
├─ plugin.json      # manifiesto
├─ package.json     # "build": "universe-plugin build"
├─ tsconfig.json
├─ src/index.ts     # export default definePlugin({...})
└─ src/*.test.ts    # tests de la lógica pura
```

La carpeta se llama igual que el `id` del plugin.

## Manifiesto (`plugin.json`)

```json
{
  "id": "jump-pads",
  "version": "1.0.0",
  "kind": "system",
  "engine": "^0.1.0",
  "entry": "dist/index.js",
  "runsOn": ["client", "server"],
  "permissions": ["world.read", "physics.impulse"],
  "limits": { "tickBudgetMs": 1, "maxEntities": 0, "memoryMb": 32 },
  "components": ["jump-pads:JumpPad"]
}
```

- `kind`: `content`, `system` o `gamemode`.
- `permissions`: solo las que necesites (ver tabla). `world.write:any` solo se concede a Game Modes.
- `limits.tickBudgetMs`: si tus sistemas tardan más de forma continuada, el plugin recibe un aviso y después se desactiva.
- `limits.maxEntities`: cuántas entidades puede crear el plugin (0 si no crea ninguna).
- `components`: todos los componentes que define el código, siempre con el prefijo `<id>:`.

## Capacidades

| Capacidad            | API                                                                                                                                                     | Estado             |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| `world.read`         | Las consultas devuelven cualquier entidad (sin ella, solo las propias)                                                                                  | Implementada       |
| `world.write:own`    | `ctx.world.create / set / remove / destroy` sobre entidades creadas por el plugin; `set / remove` también sobre las que llevan un componente del plugin | Implementada       |
| `world.write:any`    | Lo mismo sobre cualquier entidad (solo Game Modes)                                                                                                      | Implementada       |
| `physics.impulse`    | `ctx.physics.addVelocity`, `ctx.physics.impulse`                                                                                                        | Implementada       |
| `input.read`         | `ctx.input.get(playerId)`                                                                                                                               | Implementada       |
| `physics.query`      | Raycasts                                                                                                                                                | Pendiente          |
| `ui.hud`, `ui.panel` | `ctx.ui.setHud(node)`, `ctx.ui.setScreen(node)` (UI declarativa)                                                                                        | Implementada       |
| `storage.world`      | Datos persistentes del plugin                                                                                                                           | Pendiente          |
| `players.read`       | `ctx.players.list()` y avisos de entrada y salida en Game Modes                                                                                         | Implementada       |
| `net.broadcast`      | Eventos a los jugadores de la sala                                                                                                                      | Pendiente (Fase 9) |

## Código

```ts
import { CORE, component, definePlugin, defineSystem, z, type TransformData } from "@universe/plugin-sdk";

const Spinner = component(
  z.object({ speed: z.number().min(0).max(10).default(1).meta({ title: "Velocidad (rad/s)" }) }),
);

export default definePlugin({
  components: { Spinner }, // → "mi-plugin:Spinner"
  prefabs: {
    spinner: {
      label: "Peonza",
      components: {
        [CORE.Renderable]: { shape: { kind: "box", size: [1, 1, 1] } },
        "mi-plugin:Spinner": { speed: 2 },
      },
    },
  },
  systems: [
    defineSystem({
      name: "spin",
      queries: { spinners: ["mi-plugin:Spinner", CORE.Transform] },
      onTick(ctx, { spinners }, dt) {
        for (const e of spinners) {
          const t = e.get<TransformData>(CORE.Transform)!;
          // ...calcula la nueva rotación y la envía como comando. Con world.write:own se permite
          // porque la entidad lleva un componente del plugin (mi-plugin:Spinner).
          ctx.world.set(e.id, CORE.Transform, { ...t });
        }
      },
    }),
  ],
});
```

Este ejemplo necesita `world.read` y `world.write:own` en `permissions`.

Reglas:

- Solo puedes importar `@universe/plugin-sdk` y tu propio código. El build falla con cualquier otro import (Node, Babylon, paquetes de npm).
- Los componentes son datos JSON: declara el esquema con tipos simples (objetos, números, textos, enumeraciones, booleanos, listas y tuplas) y usa `.default()`, `.min()`, `.max()` y `.meta({ title, description })`. El editor genera el formulario a partir del esquema. No se admiten `regex`, uniones ni transformaciones.
- `onTick` recibe una **copia** del estado en ese tick. Tus comandos se aplican al principio del siguiente tick, después de que el motor los valide. Si alguno se rechaza, lo verás como aviso en el registro del plugin.
- Las entidades que crea un plugin reciben un id provisional negativo, que es válido en tus propios comandos. `ctx.world.resolve(ref)` devuelve el id definitivo a partir del tick siguiente. No se guardan con el mundo.
- En `onLoad` aún no hay mundo: no escribas en él desde ahí.
- Los datos de tipos del núcleo (`TransformData`, `RenderableData`, `PhysicsBodyData`…) y sus nombres (`CORE.Transform`…) están en el SDK. Un test comprueba que coinciden con el motor.

## Interfaz (UI declarativa)

Un plugin no dibuja: describe lo que quiere mostrar y el cliente lo pinta con sus propios componentes (nunca hay HTML del plugin).

```ts
import { ui } from "@universe/plugin-sdk";

ctx.ui.setHud(ui.row(ui.text("Anillo 2/4", "accent"), ui.timer(startTick))); // ui.hud
ctx.ui.setScreen(ui.column(ui.text("Pausa", "title"), ui.button("Seguir", "resume"))); // ui.panel
```

- Nodos: `text` (variantes `title`, `big`, `normal`, `muted`, `accent`), `timer` (cuenta desde un tick; con `until` se detiene), `progress`, `button`, `list` y `stack` (`row` o `column`).
- Límites: 5 niveles, 128 nodos y 200 caracteres por texto. Lo que no cumple se rechaza y aparece en el registro del plugin.
- Solo se envía cuando cambia. Usa `timer` para cronómetros en lugar de mandar el texto en cada tick.
- Al pulsar un botón, el plugin recibe `onUiAction(ctx, action, playerId)` al principio del siguiente tick.

## Game Modes

Un Game Mode es un plugin con `"kind": "gamemode"` en `plugin.json` y `defineGameMode` en el código. El ejemplo completo es [`gamemodes/checkpoint-race`](../gamemodes/checkpoint-race).

```ts
export default defineGameMode({
  rules: z.object({ laps: z.number().int().min(1).max(10).default(1).meta({ title: "Vueltas" }) }),
  components: { Checkpoint },
  systems: [race],
  onStart(ctx, rules) {
    /* primer tick: el mundo ya existe */
  },
  onPlayerJoin(ctx, player) {
    /* requiere players.read */
  },
  checkVictory(ctx) {
    return finished ? { winners: [playerId], reason: "Meta alcanzada", time, details } : null;
  },
  onEnd(ctx, result) {},
});
```

- El mundo elige su Game Mode con `gameMode` y guarda sus reglas en `rules`. En el editor: **Plugins → Modo de juego**, donde también se editan las reglas con un formulario generado desde su esquema.
- Solo se carga el Game Mode que usa el mundo. Si sus reglas no son válidas, no se carga y el jugador ve el motivo.
- `checkVictory` se llama después de los sistemas en cada tick. El primer resultado termina la partida y el cliente muestra la pantalla final («Repetir», «Seguir explorando», «Menú»). `winners` vacío significa que nadie ganó.
- Los Game Modes pueden recibir `world.write:any` (por ejemplo, para colocar a los jugadores en la salida).
- Separa la lógica de partida en funciones puras y pruébala sin sandbox, como `gamemodes/checkpoint-race/src/race.test.ts`.

## Construir y probar

```bash
pnpm --filter @universe/plugin-<id> build   # universe-plugin build → dist/index.js + dist/meta.json (huella sha256)
pnpm --filter @universe/plugin-<id> test
```

Separa la lógica pura (geometría, reglas) en funciones y pruébala sin sandbox, como `plugins/jump-pads/src/pads.test.ts`. Para una prueba de extremo a extremo con el motor headless y el plugin en un worker, sigue el modelo de `packages/plugin-runtime/src/__tests__/jump-pads.test.ts`.

## En el juego

- El campo `plugins` del mundo es su lockfile, con versiones exactas. En EDITAR → **Plugins** se activa o se quita un plugin del mundo. Quitarlo no borra sus datos: se conservan como huérfanos y vuelven a funcionar al activarlo.
- Los prefabs del plugin aparecen en la paleta del editor y sus componentes, en el inspector (también se pueden añadir a cualquier objeto).
- El diálogo **Plugins** muestra el estado (activo, aviso, desactivado, detenido o no se pudo cargar), las capacidades, el consumo por tick, los comandos rechazados y el registro.
- En PLAY → **MUNDOS LOCALES** están Genesis (modo libre) y Circuito (carrera con `checkpoint-race`), y se pueden crear mundos nuevos a partir de ellos.
- De momento el cliente solo incluye los plugins oficiales del repositorio (`apps/client/src/game/plugins.ts`). Los plugins de la comunidad llegan con el flujo de propuestas (Fase 7) y los de servidores de terceros, con el multijugador (Fase 9).
