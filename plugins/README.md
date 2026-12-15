# plugins/

Plugins de la comunidad (contenido y sistemas). Cada plugin vive en `plugins/<id>/` con su `plugin.json`.
El primer plugin de ejemplo (`jump-pads`) llega en la Fase 3. Los plugins **no pueden importar Babylon ni APIs de Node**:
solo `@universe/plugin-sdk` (lo comprueba ESLint).
