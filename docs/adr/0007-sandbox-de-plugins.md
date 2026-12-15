# ADR 0007 — Sandbox de plugins: un worker por plugin, ticks asíncronos y validación en el host

- Estado: aceptada
- Fecha: 2026-12-15
- Desarrolla: [ADR 0003](0003-plugins-datos-y-sandbox.md)

## Contexto

Un servidor de terceros puede enviar plugins al cliente (ADR 0004), así que el código de un plugin no es de confianza. Además, un plugin con un error no puede congelar el juego ni corromper el mundo.

## Decisión

- **Un sandbox por plugin**: un Web Worker en el cliente, `worker_threads` en Node (tests y herramientas) y, en el servidor dedicado, `isolated-vm` (Fase 9). El host habla con todos a través de la misma interfaz (`SandboxEndpoint`) y del mismo protocolo de mensajes (`protocol.ts`).
- **Ticks asíncronos con un tick de latencia.** Al final de cada tick fijo, el host envía a cada plugin una instantánea con solo las consultas que declaró. El plugin responde con un lote de comandos, que se aplica al principio del siguiente tick, antes de los sistemas del núcleo. Si un plugin aún no ha respondido, no se le envía otro tick: el tiempo se acumula y se le pasa en el siguiente. El mundo nunca espera a un plugin.
- **El host no confía en el sandbox.** Cada mensaje se valida con Zod. Cada comando se comprueba contra las capacidades concedidas, la propiedad de la entidad (`world.write:own` permite modificar las entidades creadas por el plugin y las que llevan alguno de sus componentes, porque quien se lo puso autorizó que el plugin las controle; destruir, solo las creadas), el esquema del componente, el límite de entidades y el rango de los vectores. Lo rechazado se registra y se devuelve al plugin. El SDK también comprueba las capacidades (`CapabilityError`), pero solo para dar mejores errores: la barrera es el host.
- **Vigilancia**: un tick sin respuesta en `hangTimeoutMs` (1 s) termina el sandbox (bucle infinito), y lo mismo ocurre con `onLoad` (3 s). Un plugin que supera su `tickBudgetMs` de forma continuada recibe un aviso y luego se desactiva; también se desactiva tras 30 ticks seguidos con excepciones. Un mensaje mal formado lo desactiva al momento.
- **Código CommonJS con `require` restringido.** `universe-plugin build` empaqueta el plugin con esbuild (`platform: neutral`), dejando fuera solo `@universe/plugin-sdk` y `zod`. El sandbox evalúa el bundle con un `require` que solo resuelve esos dos módulos. Así los bundles ocupan pocos kB y un import de Node falla al construir.
- **Integridad**: el build escribe `dist/meta.json` con la huella `sha256-…` del bundle. El host se niega a ejecutar código que no coincida.
- **Esquemas de componentes**: el plugin los declara con Zod y el sandbox los exporta a JSON Schema. El host acepta solo un subconjunto (objetos, números, enteros, textos con longitud máxima, enumeraciones, booleanos, listas y tuplas; sin `$ref`, `pattern` ni uniones, con límites de anidación y tamaño) y lo convierte a Zod. El editor genera los formularios a partir de esa misma descripción. Un plugin solo puede definir componentes en su espacio de nombres (`<id>:Nombre`) y deben coincidir con los de `plugin.json`.
- **Lockfile**: el campo `plugins` del mundo fija versiones exactas. Al cargar, `resolvePlugins` actualiza a una versión compatible más nueva (y lo avisa), y no carga versiones incompatibles, más antiguas ni para otro motor. Lo que no se carga deja sus componentes como huérfanos, sin pérdida de datos.
- Las entidades creadas por plugins son **transitorias**: no se guardan con el mundo. La persistencia propia llegará con `storage.world`.

## Consecuencias

- Un plugin colgado o lento no afecta al bucle del juego ni a los demás plugins (hay tests de ello). El coste es un tick de latencia (16 ms) entre lo que ve un plugin y el efecto de sus comandos, aceptable para mecánicas de juego.
- La instantánea se copia en cada tick (structured clone). Con pocas entidades es despreciable (jump-pads: ~0,005 ms por tick en el navegador). Si hiciera falta, se pueden enviar solo los cambios.
- Límites conocidos y honestos:
  - En el navegador, el sandbox quita del ámbito global `fetch`, `XMLHttpRequest`, `WebSocket`, `importScripts`, `indexedDB` y otras APIs. Un `import()` dinámico a otro dominio solo se puede bloquear con una cabecera CSP para el worker. Queda pendiente para la Fase 9, que es cuando llegan plugins de servidores de terceros; hasta entonces solo se ejecutan los plugins oficiales incluidos en el cliente, con huella verificada.
  - El presupuesto de CPU lo mide el propio sandbox, así que un plugin hostil podría falsearlo. El vigilante de bloqueos sí lo mide el host, y un worker ocupado no frena el hilo principal.
  - Los navegadores no permiten limitar la memoria de un Web Worker. En Node se usa `resourceLimits`, y en el servidor dedicado lo limitará `isolated-vm`.
  - `worker_threads` aísla bloqueos pero **no es una barrera de seguridad** en Node: solo se usa para tests y herramientas con plugins de confianza.
  - Pendiente: migraciones de componentes de plugins (las funciones de migración tendrían que ejecutarse en el sandbox), y las capacidades `storage.world` y `net.broadcast` (Fase 9). Se pueden declarar, pero aún no tienen API. `ui.hud`, `ui.panel` y `players.read` llegaron en la Fase 4 ([ADR 0008](0008-game-modes-y-ui-declarativa.md)).
