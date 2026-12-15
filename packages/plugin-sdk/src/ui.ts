/**
 * Interfaz declarativa: un plugin describe qué mostrar con datos y el cliente lo dibuja.
 * Nunca hay HTML ni código del plugin en la página; solo estos nodos, que el motor valida.
 */
export type UiNode =
  | { type: "text"; text: string; variant?: "title" | "big" | "normal" | "muted" | "accent" }
  /** Cronómetro que dibuja el cliente: cuenta desde el tick `since`; si hay `until`, se detiene ahí. */
  | { type: "timer"; since: number; until?: number; label?: string }
  | { type: "progress"; value: number; max: number; label?: string }
  /** Al pulsarlo, el plugin recibe `onUiAction(ctx, action, playerId)` en el siguiente tick. */
  | { type: "button"; label: string; action: string }
  | { type: "list"; items: { label: string; value: string }[] }
  | { type: "stack"; direction?: "row" | "column"; children: UiNode[] };

/** Límites que aplica el motor a un árbol de UI. */
export const UI_LIMITS = { depth: 5, nodes: 128, text: 200, children: 32, items: 32 } as const;

export const ui = {
  text: (text: string, variant?: Extract<UiNode, { type: "text" }>["variant"]): UiNode =>
    variant ? { type: "text", text, variant } : { type: "text", text },
  timer: (since: number, until?: number, label?: string): UiNode => ({
    type: "timer",
    since,
    ...(until !== undefined ? { until } : {}),
    ...(label !== undefined ? { label } : {}),
  }),
  progress: (value: number, max: number, label?: string): UiNode => ({
    type: "progress",
    value,
    max,
    ...(label !== undefined ? { label } : {}),
  }),
  button: (label: string, action: string): UiNode => ({ type: "button", label, action }),
  list: (items: { label: string; value: string }[]): UiNode => ({ type: "list", items }),
  row: (...children: UiNode[]): UiNode => ({ type: "stack", direction: "row", children }),
  column: (...children: UiNode[]): UiNode => ({ type: "stack", direction: "column", children }),
};
