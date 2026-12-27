import { z } from "zod";
import { describe, expect, it, vi } from "vitest";
import { ComponentValidationError, defineComponent, defineResource, World } from "./index.js";

const Position = defineComponent(
  "test:Position",
  z.object({ x: z.number().default(0), y: z.number().default(0) }),
);
const Tag = defineComponent("test:Tag", z.object({ label: z.string() }));

describe("defineComponent", () => {
  it("requires namespaced PascalCase names", () => {
    expect(() => defineComponent("Position", z.object({}))).toThrow();
    expect(() => defineComponent("test:position", z.object({}))).toThrow();
  });
});

describe("World", () => {
  it("creates entities with increasing ids and respects explicit ids", () => {
    const w = new World();
    expect(w.create()).toBe(1);
    expect(w.create({ id: 10 })).toBe(10);
    expect(w.create()).toBe(11);
    expect(() => w.create({ id: 10 })).toThrow();
  });

  it("validates and completes data when adding components", () => {
    const w = new World();
    const e = w.create();
    expect(w.add(e, Position, { x: 3 })).toEqual({ x: 3, y: 0 });
    expect(() => w.add(e, Position, { x: "no" } as never)).toThrow(ComponentValidationError);
    expect(w.get(e, Position)).toEqual({ x: 3, y: 0 });
  });

  it("queries entities by combination of components", () => {
    const w = new World();
    const a = w.create();
    const b = w.create();
    w.add(a, Position, {});
    w.add(b, Position, {});
    w.add(b, Tag, { label: "b" });
    expect(w.query(Position)).toEqual([a, b]);
    expect(w.query(Position, Tag)).toEqual([b]);
    expect(w.query(Tag, Position)).toEqual([b]);
  });

  it("emits events on add, replace, remove and destroy", () => {
    const w = new World();
    const added = vi.fn();
    const removed = vi.fn();
    w.onAdded(Tag, added);
    w.onRemoved(Tag, removed);
    const e = w.create();
    w.add(e, Tag, { label: "1" });
    w.add(e, Tag, { label: "2" });
    expect(added).toHaveBeenCalledTimes(2);
    expect(removed).toHaveBeenCalledTimes(1);
    w.destroy(e);
    expect(removed).toHaveBeenCalledTimes(2);
    expect(w.exists(e)).toBe(false);
  });

  it("stores typed resources", () => {
    const w = new World();
    const Gravity = defineResource<number>("test:gravity");
    expect(w.getResource(Gravity)).toBeUndefined();
    w.setResource(Gravity, -9.81);
    expect(w.requireResource(Gravity)).toBe(-9.81);
  });
});
