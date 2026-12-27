# plugins/

Community plugins (content and systems). Each plugin lives in `plugins/<id>/` with its `plugin.json`.
The first example plugin (`jump-pads`) arrives in Phase 3. Plugins **cannot import Babylon or Node APIs**:
only `@universe/plugin-sdk` (ESLint checks this).
