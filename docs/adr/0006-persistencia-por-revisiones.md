# ADR 0006 — Persistencia local por revisiones inmutables y migraciones explícitas

- Estado: aceptada
- Fecha: 2026-12-15

## Contexto

Los mundos viven en el equipo del jugador o en el servidor de quien los aloja (ADR 0004). Una actualización del motor o de un plugin nunca debe destruir el trabajo de nadie.

## Decisión

- `WorldStore` guarda cada versión de un mundo como **revisión inmutable** (`worlds/<id>/rev/<n>`) más un índice. Se escribe primero el documento y después el índice, así que un fallo a medias no deja el índice apuntando a la nada. Se conservan las 20 últimas.
- El almacén se apoya en un backend clave-valor mínimo con tres implementaciones: memoria, IndexedDB (navegador) y archivos con escritura atómica (Node/Electron). El servidor dedicado añadirá SQLite.
- Los componentes declaran `version` y migraciones paso a paso (`n → n+1`). La carga migra en memoria y el documento original no se modifica. El siguiente guardado crea una revisión nueva con los datos migrados, y la anterior sigue disponible para volver atrás.
- Lo que no se puede migrar (falta un paso, versión más nueva o plugin ausente) se conserva como huérfano y se reescribe intacto.
- El documento tiene su propia versión de formato con una cadena de conversiones. Un documento de formato más nuevo se rechaza con un mensaje claro y no se interpreta a medias.
- El editor solo modifica el ECS mediante operaciones con instantáneas por entidad, lo que da deshacer/rehacer y detección de cambios sin guardar.

## Consecuencias

- Rollback local: el historial permite cargar cualquier revisión conservada.
- Coste en espacio: hasta 20 copias completas por mundo. Es aceptable para mundos pequeños; si crecen mucho, se pueden guardar diferencias entre revisiones.
- Los autores de plugins deben escribir migraciones al cambiar esquemas. `AGENTS.md` lo exige.
