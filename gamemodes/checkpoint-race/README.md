# checkpoint-race

Game Mode de ejemplo: carrera por anillos de control.

- **Componente** `checkpoint-race:Checkpoint`: `order` (los anillos se pasan de menor a mayor; el último es la meta) y `radius`.
- **Prefab** «Anillo de control»: toroide vertical con el componente.
- **Reglas** (`rules` del mundo): `laps` (vueltas), `countdown` (s) y `timeLimit` (s, 0 = sin límite).
- **Partida**: cuenta atrás con el jugador retenido en la salida, cronómetro en el HUD, marcador sobre el siguiente anillo, victoria con tiempo y parciales, o derrota si se agota el tiempo.
- **Capacidades**: `world.read`, `world.write:any` (retener al jugador; solo Game Modes), `players.read` y `ui.hud`.

La lógica de la carrera (`src/race.ts`) es pura y tiene tests propios. La prueba de extremo a extremo con el mundo `circuito` está en `packages/plugin-runtime/src/__tests__/checkpoint-race.test.ts`.
