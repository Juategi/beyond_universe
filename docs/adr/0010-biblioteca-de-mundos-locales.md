# ADR 0010 — Biblioteca de mundos locales con papelera

- Estado: aceptada
- Fecha: 2026-12-20

## Contexto

Hasta la Fase 4 el cliente tenía dos espacios de mundo fijos (`genesis` y `circuito`), e importar un `.world` lo cargaba en el espacio actual. La Fase 5 pide un selector de mundos locales: crear, renombrar, duplicar, importar y quitar mundos. La regla 5 de `AGENTS.md` («no borres ni sobrescribas datos de mundos») choca con un botón de borrar normal. Además, el menú no debe descargar Babylon (~2,9 MB) solo para listar mundos.

## Decisión

- **`WorldLibrary`** (`apps/client/src/library/`) se apoya en el `WorldStore` (ADR 0006) y no cambia su formato. La lista une los mundos guardados con los mundos semilla que aún no se han guardado, que se muestran como «original · sin guardar». Los espacios `genesis` y `circuito` de antes siguen siendo esos mismos mundos, así que no hace falta migrar nada.
- **Plantillas**: un mundo nuevo es una copia de un mundo semilla con un id propio, sacado del nombre (minúsculas, sin acentos, con guiones y sufijo `-2`, `-3`… si ya existe). Todo cambio en la biblioteca (crear, renombrar, duplicar, importar) crea una revisión nueva con una nota. Ninguno sobrescribe revisiones.
- **Metadatos** en la clave `library/meta` del mismo backend: la plantilla de origen de cada mundo (para «Restablecer») y la fecha en que fue a la papelera. Se validan con Zod. Si están dañados, se ignoran: los mundos siguen apareciendo (como mucho, salen de la papelera) y nunca se pierde un mundo.
- **Papelera en dos pasos**: «Papelera» solo marca el mundo, que sigue completo con sus revisiones y se puede restaurar o exportar. «Eliminar para siempre» solo existe dentro de la papelera, pide confirmación y avisa de que no se puede deshacer. `purge` se niega a borrar un mundo que no esté en la papelera.
- **Importar desde el menú** añade siempre un mundo nuevo; si el id ya existe, se le da otro. Importar dentro de un mundo sigue creando una revisión nueva de ese mundo.
- **Un mundo importado no tiene versión original**: «Restablecer» queda desactivado y se usa el historial.
- **`@universe/engine/storage`**: entrada ligera del motor con `WorldStore`, los backends y `parseWorldDocument`, sin Babylon ni Havok. Un test recorre sus imports para garantizarlo. El menú solo carga React, Zod y las semillas; el motor se descarga al pulsar JUGAR.

## Consecuencias

- Borrar un mundo exige dos acciones deliberadas, y hasta la segunda se puede deshacer.
- El espacio que ocupan los mundos de la papelera no se libera hasta eliminarlos definitivamente.
- Un mundo semilla eliminado del todo vuelve a aparecer como original sin guardar: funciona como un «restablecer» completo.
- El servidor dedicado (Fase 9) y la app de escritorio (Fase 10) pueden reutilizar `WorldLibrary` con otro backend (archivos o SQLite).
