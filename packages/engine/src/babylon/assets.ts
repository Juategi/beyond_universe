import type { AssetContainer, InstantiatedEntries } from "@babylonjs/core/assetContainer.js";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader.js";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode.js";
import type { Scene } from "@babylonjs/core/scene.js";
import "@babylonjs/loaders/glTF/2.0/index.js";

/**
 * Política de URLs de assets: solo rutas relativas a la carpeta de assets del juego o URIs `data:`.
 * Así un mundo o plugin no puede hacer peticiones a servidores arbitrarios (rastreo, exfiltración).
 */
export function isAllowedAssetUrl(url: string): boolean {
  if (url.startsWith("data:")) return true;
  if (/^[a-z][a-z0-9+.-]*:/i.test(url) || url.startsWith("//") || url.startsWith("/")) return false;
  if (url.includes("\\")) return false;
  return !url.split("/").some((segment) => segment === "..");
}

/** Las URIs `data:` no tienen extensión: se indica el formato a partir del tipo MIME. */
function dataUriOptions(url: string): { pluginExtension?: string } {
  if (!url.startsWith("data:")) return {};
  return { pluginExtension: url.startsWith("data:model/gltf+json") ? ".gltf" : ".glb" };
}

export interface AssetLoaderOptions {
  /** Prefijo para rutas relativas, p. ej. "/assets/". */
  baseUrl?: string;
  /** En red no se cargan modelos de terceros. */
  allowModels?: boolean;
  /** Modelos empaquetados por el cliente. El mundo solo guarda su nombre lógico. */
  embedded?: ReadonlyMap<string, string>;
}

/** Carga glTF/GLB una vez por URL y crea instancias independientes para cada entidad. */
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
    if (this.options.allowModels === false) throw new Error("Modelos desactivados en esta sesión");
    if (!isAllowedAssetUrl(url)) throw new Error(`URL de asset no permitida: ${url.slice(0, 80)}`);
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
