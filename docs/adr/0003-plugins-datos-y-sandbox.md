# ADR 0003 — Plugins basados en datos, con capacidades y sandbox

- Estado: aceptada; implementada en la Fase 3 (detalles en [ADR 0007](0007-sandbox-de-plugins.md))
- Fecha: 2026-12-15

## Decisión

- Los plugins interactúan con el mundo mediante entidades y componentes serializables, nunca con objetos de Babylon.
- Cada plugin declara en `plugin.json` las capacidades que necesita. No existen capacidades de red externa, archivos, DOM ni `eval`.
- `world.write:any` solo está disponible para Game Modes.
- Ejecución aislada: un Web Worker por plugin en el cliente; `isolated-vm` en el servidor dedicado; contenedores sin red en CI.
- Presupuesto de tiempo por tick, límite de entidades y de memoria por plugin.

## Consecuencias

- Un servidor de terceros puede enviar plugins al cliente sin comprometerlo.
- La comunicación Worker↔motor añade latencia; se mitiga con lotes de comandos por tick (a medir en la Fase 3).
