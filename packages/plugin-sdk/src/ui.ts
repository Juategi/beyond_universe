/**
 * Declarative interface: a plugin describes what to show with data and the client draws it.
 * There is never any HTML or plugin code in the page; only these nodes, which the engine validates.
 */
export type UiNode =
  | { type: "text"; text: string; variant?: "title" | "big" | "normal" | "muted" | "accent" }
  /** Timer drawn by the client: counts from tick `since`; if there is an `until`, it stops there. */
  | { type: "timer"; since: number; until?: number; label?: string }
  | { type: "progress"; value: number; max: number; label?: string }
  /** When pressed, the plugin receives `onUiAction(ctx, action, playerId)` on the next tick. */
  | { type: "button"; label: string; action: string }
  | { type: "list"; items: { label: string; value: string }[] }
  | { type: "stack"; direction?: "row" | "column"; children: UiNode[] };

/** Limits the engine applies to a UI tree. */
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
