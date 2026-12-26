import type { WorldStore } from "@universe/engine/storage";
import type { HostRequest } from "@universe/protocol";

export type LocalWorldStore = Pick<WorldStore, "save" | "load" | "revisions" | "list" | "remove">;
export interface DesktopBridge extends LocalWorldStore {
  readonly platformEnabled: boolean;
  getMeta(): Promise<string>;
  setMeta(value: string): Promise<void>;
  addresses(): Promise<string[]>;
  start(options: HostRequest): Promise<string>;
  stop(): Promise<void>;
}
declare global {
  interface Window {
    universeDesktop?: DesktopBridge;
  }
}
export const desktop = typeof window === "undefined" ? undefined : window.universeDesktop;
