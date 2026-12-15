# ADR 0005 — ECS propio basado en datos y simulación a paso fijo

- Estado: aceptada
- Fecha: 2026-12-15

## Contexto

Los plugins no pueden tocar Babylon (ADR 0003). Los mundos se guardan en local o en servidores de terceros (ADR 0004). El mismo código debe simular en el cliente y en el servidor.

## Decisión

- ECS propio y pequeño (`packages/engine/src/ecs`): entidades numéricas y componentes de datos JSON validados con Zod, versionados y con nombre `espacio:Nombre`. Se descarta bitECS (arrays tipados) porque prima la legibilidad para agentes y la serialización directa sobre el rendimiento bruto. Se puede revisar si el perfilado lo pide.
- Babylon es un backend: `RenderBridge` crea los nodos a partir de `core:Renderable` y sincroniza `core:Transform`.
- La simulación se hace a paso fijo (1/60 s) en el `Scheduler`. La física Havok se avanza explícitamente (`scene.physicsEnabled = false` + `HavokPlugin.executeStep`), no dentro de `scene.render()`.
- En los cuerpos dinámicos manda la física: su `Transform` se actualiza tras cada paso. En el resto manda el ECS.
- Los personajes usan `PhysicsCharacterController` (cápsula cinemática) y su entrada son acciones abstractas (`PlayerInput`), preparadas para enviarse al servidor.
- Lo que el motor no entiende (componentes de plugins ausentes o de otra versión) se conserva como huérfano y se reescribe al guardar.

## Consecuencias

- Un servidor dedicado puede ejecutar el mismo `Runtime` con `NullEngine` (ya se prueba así en CI).
- Validar con Zod en cada `add` tiene coste. Los sistemas del núcleo modifican los datos in situ con `get`. En la Fase 3, los plugins pasarán por comandos validados.
- La física no es determinista entre plataformas: el servidor será la autoridad (ADR 0004).
