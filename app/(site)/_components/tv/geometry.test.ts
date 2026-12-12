import { expect, test } from "bun:test";
import { makeCabinet, materials, powerX, presets } from "./geometry";

test("the cabinet is a single 16-bit indexed mesh with a normal and material at every vertex", () => {
  const { vertices, indices } = makeCabinet();
  const count = vertices.length / 7;
  expect(Number.isInteger(count)).toBe(true);
  expect(count).toBeLessThan(65536);
  expect(vertices.every(Number.isFinite)).toBe(true);
  expect(indices.length % 3).toBe(0);
  expect(indices.every((index) => index < count)).toBe(true);
  expect(new Set(indices).size).toBe(count);

  const surfaces = new Set<number>();
  let maxError = 0;
  for (let i = 0; i < vertices.length; i += 7) {
    const magnitude = Math.hypot(vertices[i + 3], vertices[i + 4], vertices[i + 5]);
    maxError = Math.max(maxError, Math.abs(1 - magnitude));
    surfaces.add(vertices[i + 6]);
  }
  expect(maxError).toBeLessThan(1e-6);
  expect(surfaces).toEqual(new Set(Object.values(materials)));
});

test("each preset has a separate moving cap below the glass, clear of the power switch", () => {
  const { vertices } = makeCabinet();
  let right = 150;
  for (const key of presets) {
    const xs: number[] = [];
    const ys: number[] = [];
    for (let i = 0; i < vertices.length; i += 7) {
      if (vertices[i + 6] !== key.material) continue;
      xs.push(vertices[i]);
      ys.push(vertices[i + 1]);
    }
    expect(Math.min(...xs)).toBeGreaterThan(right);
    expect(Math.min(...ys) - 4).toBeGreaterThan(592);
    expect(Math.max(...ys) + 1).toBeLessThan(707);
    expect(Math.max(...xs) - Math.min(...xs)).toBe(key.width);
    right = Math.max(...xs);
  }
  expect(right).toBeLessThan(powerX - 47);
});
