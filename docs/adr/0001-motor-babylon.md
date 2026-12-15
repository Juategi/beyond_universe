# ADR 0001 — Babylon.js como motor 3D

- Estado: aceptada
- Fecha: 2026-12-15

## Contexto

El prompt inicial proponía PlayCanvas. El equipo ha decidido usar Babylon.js.

## Decisión

Usar Babylon.js con paquetes ES (`@babylonjs/core`, `@babylonjs/loaders`, `@babylonjs/gui`, `@babylonjs/havok`) e imports por módulo.
`WebGPUEngine` con fallback a `Engine` (WebGL2) en cliente; `NullEngine` en tests, CI y servidor dedicado.

## Consecuencias

- Babylon solo se importa desde `packages/engine`. Los plugins no lo ven (ADR 0003).
- `NullEngine` permite simular escenas sin GPU: pruebas de propuestas en CI y simulación autoritativa en el servidor.
- Física con Havok (física V2), detrás de una interfaz propia para poder cambiar a Rapier si hace falta determinismo.
- Desde Babylon 9 los módulos tienen variantes `.pure` (sin efectos secundarios). Importamos las variantes normales salvo que se optimice el bundle.
