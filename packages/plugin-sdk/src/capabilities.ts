/**
 * Capacidades que un plugin puede solicitar en su manifiesto.
 * No existe ninguna capacidad de red externa, sistema de archivos, DOM ni eval.
 */
export const CAPABILITIES = {
  "world.read": "Consultar entidades y componentes.",
  "world.write:own":
    "Crear entidades propias y modificar las propias o las que llevan un componente del plugin.",
  "world.write:any": "Modificar cualquier entidad (solo Game Modes, revisión reforzada).",
  "physics.impulse": "Aplicar impulsos a cuerpos físicos.",
  "physics.query": "Hacer raycasts y consultas de solapamiento.",
  "input.read": "Leer acciones de entrada abstractas.",
  "ui.panel": "Declarar paneles de interfaz.",
  "ui.hud": "Declarar elementos de HUD.",
  "storage.world": "Persistir datos propios dentro del mundo.",
  "net.broadcast": "Enviar eventos a los jugadores de la sala.",
  "players.read": "Leer la lista de jugadores conectados (sin datos personales).",
} as const;

export type Capability = keyof typeof CAPABILITIES;

export const CAPABILITY_IDS = Object.keys(CAPABILITIES) as [Capability, ...Capability[]];
