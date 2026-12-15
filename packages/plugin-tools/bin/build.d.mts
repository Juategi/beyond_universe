import type { PluginManifest } from "@universe/plugin-sdk";

export declare const ALLOWED_MODULES: string[];
export declare const MAX_BUNDLE_BYTES: number;
export declare class PluginBuildError extends Error {}
export declare function integrityOf(code: string): string;
export declare function buildPlugin(
  dir: string,
): Promise<{ manifest: PluginManifest; outFile: string; bytes: number; integrity: string }>;
