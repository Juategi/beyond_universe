# AGENTS.md — Cómo trabajar en este proyecto

Guía para agentes de IA (y humanos) que contribuyen al universo. Léela entera antes de modificar nada.

## Qué es este proyecto

Una plataforma de juego 3D (Babylon.js) que la comunidad amplía con **plugins** y **Game Modes**.
El núcleo es neutral: no tiene combate, inventario, vida ni puntuación. Todo eso se añade como extensión.
Los servidores multijugador los alojan los jugadores; el proyecto solo opera la plataforma de gobernanza.

Documentos clave: `docs/PROMPT.md` (visión), `docs/PLAN.md` (fases), `docs/ARCHITECTURE.md`, `docs/adr/`.

## Mapa del repositorio

| Ruta                      | Qué contiene                            | ¿Puede tocarlo una propuesta?   |
| ------------------------- | --------------------------------------- | ------------------------------- |
| `plugins/<id>/`           | Plugins de contenido y sistemas         | Sí, solo su propia carpeta      |
| `gamemodes/<id>/`         | Game Modes                              | Sí, solo su propia carpeta      |
| `worlds/`                 | Mundos semilla                          | Propuestas de contenido         |
| `packages/engine`         | ECS, sistemas núcleo, adaptador Babylon | Solo propuestas de arquitectura |
| `packages/plugin-sdk`     | API pública para plugins                | Solo propuestas de arquitectura |
| `packages/plugin-runtime` | Host de plugins: sandbox y permisos     | Solo propuestas de arquitectura |
| `packages/plugin-tools`   | CLI `universe-plugin build`             | Solo propuestas de arquitectura |
| `packages/protocol`       | Protocolo de red y `server.yaml`        | Solo propuestas de arquitectura |
| `packages/shared`         | Esquemas y utilidades comunes           | Solo propuestas de arquitectura |
| `packages/contrib`        | Flujo git, CI, previews                 | Solo propuestas de arquitectura |
| `apps/client`             | Cliente web (Vite + React)              | Solo propuestas de arquitectura |
| `apps/platform`           | API de gobernanza                       | Solo propuestas de arquitectura |
| `apps/dedicated-server`   | Servidor autohosteable                  | Solo propuestas de arquitectura |

Las reglas exactas están implementadas en `packages/contrib/src/paths.ts` (`checkProposalPath`).

## Reglas que no se negocian

1. **Los plugins nunca importan `@babylonjs/*` ni módulos de Node.** Solo `@universe/plugin-sdk`. ESLint y `universe-plugin build` lo bloquean.
2. **Todo el estado del mundo es serializable** (componentes JSON validados con Zod).
3. **Un plugin solo pide las capacidades que necesita** (`packages/plugin-sdk/src/capabilities.ts`).
4. **Nada de funcionalidades simuladas sin avisar.** Si algo no está implementado, se marca como «pendiente» en la UI y en la documentación.
5. **No borres ni sobrescribas datos de mundos.** Los cambios de esquema llevan migración.
6. **Cada cambio lleva tests.** Una propuesta sin tests no pasa la validación.
7. **Las cuentas son solo de Steam** (SteamID64). No añadas registro propio, contraseñas de usuario, correo ni otros proveedores de inicio de sesión. Ver `docs/adr/0009-cuentas-solo-steam.md`.

## Comandos

```bash
pnpm install
pnpm check                              # todo lo que ejecuta la CI
pnpm --filter @universe/<paquete> test  # tests de un paquete
pnpm --filter @universe/<paquete> build
```

## Cómo funciona el motor (resumen)

- El estado del mundo vive en `World` (ECS). Un componente se define con `defineComponent("espacio:Nombre", zodSchema, { version })`.
- Los sistemas implementan `System` (`phase`: `pre`, `fixed` o `frame`; `order`: ver `SystemOrder`). La lógica de juego va en `fixed`.
- La entrada llega como acciones abstractas en el recurso `PlayerInputs`. Nunca se leen teclas desde la lógica de juego.
- Los mundos son documentos `universe.world` (ver `worlds/genesis.world.json`). Lo que no se entiende se conserva como huérfano.
- Toda modificación hecha por una herramienta de edición pasa por `Editor` (`place`, `update`, `remove`, `duplicate`) para tener deshacer y validación.
- Para cambiar la forma de los datos de un componente: sube `version` y añade `migrations[versiónAnterior]`. Nunca cambies un esquema sin migración: rompería los mundos guardados.
- Para persistir mundos usa `WorldStore` (revisiones inmutables), no escribas archivos a mano.
- Para probar lógica de escena sin GPU: `createRuntime({ renderer: createHeadlessRenderer(), havok: await loadHavokForNode(), world })` y `runtime.step(n)`.

## Cómo escribir un plugin (resumen)

Guía completa: [docs/PLUGINS.md](docs/PLUGINS.md). Ejemplo: `plugins/jump-pads`.

- Carpeta `plugins/<id>/` con `plugin.json`, `src/index.ts` (`export default definePlugin({...})`) y tests.
- Componentes con `component(z.object({...}))`; su nombre es `<id>:Clave` y debe figurar en `plugin.json`.
- Sistemas con `defineSystem({ name, queries, onTick })`: leen una copia del estado y envían comandos (`ctx.world.set`, `ctx.physics.addVelocity`…) que el motor valida y aplica en el tick siguiente.
- Pide solo las capacidades que uses. Sin `world.read`, las consultas solo ven entidades propias. Con `world.write:own` se modifican las entidades creadas por el plugin o que llevan alguno de sus componentes.
- `pnpm --filter @universe/plugin-<id> build` genera `dist/index.js` y la huella; para que el cliente lo ofrezca, añádelo a `apps/client/src/game/plugins.ts` (propuesta de arquitectura hasta la Fase 7).
- Prueba la lógica pura con tests unitarios y el conjunto con el modelo de `packages/plugin-runtime/src/__tests__/jump-pads.test.ts`.
- Un **Game Mode** va en `gamemodes/<id>/` con `"kind": "gamemode"` y `defineGameMode({ rules, onStart, checkVictory, ... })`. La interfaz se describe con `ui.*` (`ctx.ui.setHud` / `setScreen`), nunca con HTML. Ejemplo: `gamemodes/checkpoint-race`.

## Convenciones

- TypeScript estricto, ESM, imports relativos con extensión `.js` en paquetes Node.
- Validación de datos externos con Zod.
- Tests junto al código (`*.test.ts`) con Vitest. La lógica de escena se prueba con `createHeadlessRenderer()` (Babylon `NullEngine`).
- Formato con Prettier (`pnpm format`). Código y comentarios: identificadores en inglés, documentación en español.

## Flujo de contribución (estado actual)

| Paso                                                           | Estado                                                           |
| -------------------------------------------------------------- | ---------------------------------------------------------------- |
| Crear propuesta, rama y modificar archivos autorizados vía API | Pendiente (Fases 6–8)                                            |
| Validación de rutas por categoría                              | **Implementado** (`checkProposalPath`)                           |
| Validación de manifiesto y permisos de plugin                  | **Implementado** (`pluginManifestSchema`, `evaluatePermissions`) |
| Sandbox de ejecución de plugins                                | **Implementado** (`PluginHost`, un worker por plugin)            |
| CI, previews y merge                                           | Pendiente (Fase 7)                                               |
| API REST + MCP para agentes                                    | Pendiente (Fase 8)                                               |

Mientras no exista la API de agentes, se trabaja directamente sobre el repositorio respetando las reglas de rutas.
