import { describe, expect, it } from "vitest";
import { solve2DFrame } from "../engine/stiffness2d";
import type { Element2D, Node2D } from "../types/structural";

const E = 200e9;
const I = 1e-6;
const A = 0.01;

describe("2D Euler-Bernoulli frame solver", () => {
  it("solves central point load on a simply supported beam", () => {
    const L = 6;
    const P = 10000;
    const nodes: Node2D[] = [
      { id: "i", x: 0, y: 0, restraint: { ux: true, uy: true, rz: false } },
      { id: "m", x: L / 2, y: 0, restraint: { ux: false, uy: false, rz: false } },
      { id: "j", x: L, y: 0, restraint: { ux: false, uy: true, rz: false } },
    ];
    const elements: Element2D[] = [
      { id: "b1", nodeI: "i", nodeJ: "m", eModulusPa: E, areaM2: A, inertiaM4: I },
      { id: "b2", nodeI: "m", nodeJ: "j", eModulusPa: E, areaM2: A, inertiaM4: I },
    ];
    const loaded = solve2DFrame(nodes, elements, [
      { nodeId: "m", fx: 0, fy: -P, mz: 0 },
    ]);
    expect(loaded.converged).toBe(true);
    expect(Math.abs(loaded.supportReactions.i.ry - P / 2)).toBeLessThan(P * 1e-4);
    expect(Math.abs(loaded.supportReactions.j.ry - P / 2)).toBeLessThan(P * 1e-4);
    expect(Math.abs(loaded.nodalDisplacements.m.uy + P * L ** 3 / (48 * E * I))).toBeLessThan(1e-7);
    expect(Math.abs(Math.abs(loaded.elements[0].stations.at(-1)!.momentM) - P * L / 4)).toBeLessThan(1e-3);
  });

  it("solves a cantilever tip load", () => {
    const L = 4;
    const nodes: Node2D[] = [
      { id: "i", x: 0, y: 0, restraint: { ux: true, uy: true, rz: true } },
      { id: "j", x: L, y: 0, restraint: { ux: false, uy: false, rz: false } },
    ];
    const element: Element2D = {
      id: "cantilever", nodeI: "i", nodeJ: "j",
      eModulusPa: E, areaM2: A, inertiaM4: I,
    };
    const P = 5000;
    const result = solve2DFrame(nodes, [element], [
      { nodeId: "j", fx: 0, fy: -P, mz: 0 },
    ]);
    expect(result.converged).toBe(true);
    expect(Math.abs(result.supportReactions.i.ry - P)).toBeLessThan(P * 1e-6);
    expect(Math.abs(result.supportReactions.i.mz - P * L)).toBeLessThan(P * L * 1e-6);
    expect(Math.abs(result.nodalDisplacements.j.uy + P * L ** 3 / (3 * E * I))).toBeLessThan(1e-7);
    expect(Math.abs(result.elements[0].stations.at(-1)!.deflectionVLocal - result.nodalDisplacements.j.uy)).toBeLessThan(1e-9);
  });

  it("solves a simply supported beam with UDL", () => {
    const L = 6;
    const w = 2000;
    const nodes: Node2D[] = [
      { id: "i", x: 0, y: 0, restraint: { ux: true, uy: true, rz: false } },
      { id: "m", x: L / 2, y: 0, restraint: { ux: false, uy: false, rz: false } },
      { id: "j", x: L, y: 0, restraint: { ux: false, uy: true, rz: false } },
    ];
    const element1: Element2D = {
      id: "b1", nodeI: "i", nodeJ: "m", eModulusPa: E,
      areaM2: A, inertiaM4: I, udlLocalY: -w,
    };
    const element2: Element2D = {
      id: "b2", nodeI: "m", nodeJ: "j", eModulusPa: E,
      areaM2: A, inertiaM4: I, udlLocalY: -w,
    };
    const result = solve2DFrame(nodes, [element1, element2], []);
    expect(result.converged).toBe(true);
    expect(Math.abs(result.supportReactions.i.ry - w * L / 2)).toBeLessThan(1e-3);
    expect(Math.abs(result.supportReactions.j.ry - w * L / 2)).toBeLessThan(1e-3);
    const midStation = result.elements[0].stations.at(-1)!;
    expect(Math.abs(Math.abs(midStation.momentM) - w * L ** 2 / 8)).toBeLessThan(1);
    expect(Math.abs(result.nodalDisplacements.m.uy + 5 * w * L ** 4 / (384 * E * I))).toBeLessThan(1e-8);
    expect(midStation.deflectionVLocal).toBeLessThan(0);
    expect(Math.abs(result.elements[1].stations[0].deflectionVLocal - result.nodalDisplacements.m.uy)).toBeLessThan(1e-9);
  });

  it("solves an off-center point load with the correct reactions and deflection", () => {
    const L = 6;
    const a = 2;
    const b = L - a;
    const P = 9000;
    const nodes: Node2D[] = [
      { id: "i", x: 0, y: 0, restraint: { ux: true, uy: true, rz: false } },
      { id: "m", x: a, y: 0, restraint: { ux: false, uy: false, rz: false } },
      { id: "j", x: L, y: 0, restraint: { ux: false, uy: true, rz: false } },
    ];
    const elements: Element2D[] = [
      { id: "b1", nodeI: "i", nodeJ: "m", eModulusPa: E, areaM2: A, inertiaM4: I },
      { id: "b2", nodeI: "m", nodeJ: "j", eModulusPa: E, areaM2: A, inertiaM4: I },
    ];
    const result = solve2DFrame(nodes, elements, [
      { nodeId: "m", fx: 0, fy: -P, mz: 0 },
    ]);

    expect(result.converged).toBe(true);
    expect(result.supportReactions.i.ry).toBeCloseTo(P * b / L, 6);
    expect(result.supportReactions.j.ry).toBeCloseTo(P * a / L, 6);
    expect(Math.abs(result.nodalDisplacements.m.uy)).toBeCloseTo(P * a ** 2 * b ** 2 / (3 * E * I * L), 8);
    expect(Math.abs(result.elements[0].stations.at(-1)!.momentM)).toBeCloseTo(P * a * b / L, 5);
    expect(Math.abs(result.equilibriumResidual.sumFy)).toBeLessThan(1e-5);
    expect(Math.abs(result.equilibriumResidual.sumMzAboutOrigin)).toBeLessThan(1e-5);
  });

  it("preserves equilibrium for an inclined element", () => {
    const nodes: Node2D[] = [
      { id: "i", x: 0, y: 0, restraint: { ux: true, uy: true, rz: true } },
      { id: "j", x: 3, y: 4, restraint: { ux: false, uy: false, rz: false } },
    ];
    const element: Element2D = {
      id: "inclined", nodeI: "i", nodeJ: "j",
      eModulusPa: E, areaM2: A, inertiaM4: I,
    };
    const result = solve2DFrame(nodes, [element], [
      { nodeId: "j", fx: 1000, fy: -2000, mz: 300 },
    ]);
    expect(result.converged).toBe(true);
    expect(Math.abs(result.equilibriumResidual.sumFx)).toBeLessThan(1e-5);
    expect(Math.abs(result.equilibriumResidual.sumFy)).toBeLessThan(1e-5);
    expect(Math.abs(result.equilibriumResidual.sumMzAboutOrigin)).toBeLessThan(1e-5);
  });

  it("detects an unstable mechanism", () => {
    const result = solve2DFrame(
      [{ id: "i", x: 0, y: 0, restraint: { ux: false, uy: false, rz: false } }],
      [],
      [],
    );
    expect(result.converged).toBe(false);
  });

  it("calculates rebar unit weight", () => {
    const diameterMm = 16;
    expect(diameterMm ** 2 / 162).toBeCloseTo(1.5802469136, 8);
  });
});
