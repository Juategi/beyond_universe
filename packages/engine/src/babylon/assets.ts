import type { AssetContainer, InstantiatedEntries } from "@babylonjs/core/assetContainer.js";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader.js";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode.js";
import type { Scene } from "@babylonjs/core/scene.js";
import "@babylonjs/loaders/glTF/2.0/index.js";

/**
 * Asset URL policy: only paths relative to the game's assets folder or `data:` URIs.
 * This way a world or plugin cannot make requests to arbitrary servers (tracking, exfiltration).
 */
export function isAllowedAssetUrl(url: string): boolean {
  if (url.startsWith("data:")) return true;
  if (/^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith("//") || url.startsWith("/")) return false;
  if (url.includes("\\")) return false;
  return !url.split("/").some((segment) => segment === "..");
}

/** `data:` URIs have no extension: the format is derived from the MIME type. */
function dataUriOptions(url: string): { pluginExtension?: string } {
  if (!url.startsWith("data:")) return {};
  return { pluginExtension: url.startsWith("data:model/gltf+json") ? ".gltf" : ".glb" };
}

export interface AssetLoaderOptions {
  /** Prefix for relative paths, e.g. "/assets/". */
  baseUrl?: string;
  /** Third-party models are not loaded in networked play. */
  allowModels?: boolean;
  /** Models bundled by the client. The world only stores their logical name. */
  embedded?: ReadonlyMap<string, string>;
}

/** Loads glTF/GLB once per URL and creates independent instances for each entity. */
export class AssetLoader {
  readonly #containers = new Map<string, Promise<AssetContainer>>();
  readonly #baseUrl: string;

  constructor(
    private readonly scene: Scene,
    private readonly options: AssetLoaderOptions = {},
  ) {
    this.#baseUrl = options.baseUrl ?? "/assets/";
  }

  resolve(url: string): string {
    if (this.options.allowModels === false) throw new Error("Models are disabled in this session");
    if (!isAllowedAssetUrl(url)) throw new Error(`Asset URL not allowed: ${url.slice(0, 80)}`);
    const embedded = this.options.embedded?.get(url);
    if (embedded?.startsWith("data:model/gltf-binary;base64,")) return embedded;
    return url.startsWith("data:") ? url : this.#baseUrl + url;
  }

  async instantiate(url: string, parent: TransformNode): Promise<InstantiatedEntries | undefined> {
    const resolved = this.resolve(url);
    let container = this.#containers.get(resolved);
    if (!container) {
      container = LoadAssetContainerAsync(resolved, this.scene, dataUriOptions(resolved));
      this.#containers.set(resolved, container);
      container.catch(() => this.#containers.delete(resolved));
    }
    const loaded = await container;
    if (parent.isDisposed()) return;
    const instance = loaded.instantiateModelsToScene((name) => `${parent.name}/${name}`, false, {
      doNotInstantiate: true,
    });
    for (const node of instance.rootNodes) node.parent = parent;
    parent.onDisposeObservable.addOnce(() => {
      for (const group of instance.animationGroups) group.dispose();
      for (const skeleton of instance.skeletons) skeleton.dispose();
    });
    return instance;
  }

  dispose(): void {
    for (const p of this.#containers.values()) void p.then((c) => c.dispose()).catch(() => {});
    this.#containers.clear();
  }
}
