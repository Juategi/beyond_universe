import { it, expect } from "vitest";
import { approach, predict } from "./network";
import { CharacterController } from "@universe/engine";
it("reconcilia solo entradas pendientes y limita la predicción a 150 ms", () => {
  const sample = { input: { yaw: 0, move: { x: 0, y: 1 }, sprint: true, jump: false }, dt: 0.1 };
  const samples = [
    { ...sample, seq: 1 },
    { ...sample, seq: 2 },
  ];
  const speeds = CharacterController.schema.parse({});
  expect(predict([0, 2, 0], samples, { ack: 1, speeds })).toEqual([0, 2, 0.8]);
  expect(predict([0, 2, 0], samples, { ack: 0, speeds })[2]).toBeCloseTo(1.2);
  expect(predict([0, 2, 0], samples, { ack: 2, speeds })).toEqual([0, 2, 0]);
});
it("interpola pasos cortos y aplica los teletransportes de inmediato", () => {
  expect(approach([0, 0, 0], [1, 0, 0], 0.5)).toEqual([0.5, 0, 0]);
  expect(approach([0, 0, 0], [20, 1, 0], 0.5)).toEqual([20, 1, 0]);
});
