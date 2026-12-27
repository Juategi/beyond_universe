import { it, expect } from "vitest";
import { inputSchema, seatSchema, serverConfigSchema, originSchema } from "./index.js";

it("only accepts normalized actions, with no state or identity", () => {
  const input = { seq: 1, move: { x: 0, y: 1 }, jump: false, sprint: true, yaw: 3 };
  expect(inputSchema.parse(input)).toEqual(input);
  for (const patch of [
    { seq: -1 },
    { move: { x: 1, y: 1 } },
    { player: "P2" },
    { position: [1, 2, 3] },
    { yaw: Infinity },
  ])
    expect(inputSchema.safeParse({ ...input, ...patch }).success).toBe(false);
});
it("the server cannot redirect a seat reservation to a third party", () => {
  const seat = { roomId: "a", sessionId: "b", processId: "c", name: "world" };
  expect(seatSchema.parse({ ...seat, publicAddress: "evil.test" })).toEqual(seat);
  for (const address of ["https://user@example.com", "https://example.com/a", "file:///tmp/"])
    expect(originSchema.safeParse(address).success).toBe(false);
});
it("does not accept paths, ban lists without Steam or open version ranges", () => {
  for (const patch of [
    { world: "../x" },
    { auth: "none", bans: ["76561198000000001"] },
    { plugins: { demo: "^1.0.0" } },
  ])
    expect(serverConfigSchema.safeParse({ name: "x", universeVersion: "0.1.0", ...patch }).success).toBe(
      false,
    );
});
