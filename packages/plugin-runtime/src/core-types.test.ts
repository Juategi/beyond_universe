import type {
  CharacterController,
  ComponentData,
  Name,
  PhysicsBody,
  PlayerControlled,
  Renderable,
  SpawnPoint,
  Transform,
} from "@universe/engine";
import type {
  CharacterControllerData,
  NameData,
  PhysicsBodyData,
  PlayerControlledData,
  RenderableData,
  SpawnPointData,
  TransformData,
} from "@universe/plugin-sdk";
import { CORE } from "@universe/plugin-sdk";
import { createCoreRegistry } from "@universe/engine";
import { describe, expect, expectTypeOf, it } from "vitest";

describe("core types in the SDK", () => {
  it("match the engine components", () => {
    expectTypeOf<ComponentData<typeof Transform>>().toEqualTypeOf<TransformData>();
    expectTypeOf<ComponentData<typeof Name>>().toEqualTypeOf<NameData>();
    expectTypeOf<ComponentData<typeof Renderable>>().toEqualTypeOf<RenderableData>();
    expectTypeOf<ComponentData<typeof PhysicsBody>>().toEqualTypeOf<PhysicsBodyData>();
    expectTypeOf<ComponentData<typeof CharacterController>>().toEqualTypeOf<CharacterControllerData>();
    expectTypeOf<ComponentData<typeof PlayerControlled>>().toEqualTypeOf<PlayerControlledData>();
    expectTypeOf<ComponentData<typeof SpawnPoint>>().toEqualTypeOf<SpawnPointData>();
  });

  it("the CORE names exist in the engine registry", () => {
    const registry = createCoreRegistry();
    expect(Object.values(CORE).every((n) => registry.has(n))).toBe(true);
    expect(Object.values(CORE).length).toBe(registry.names().length);
  });
});
