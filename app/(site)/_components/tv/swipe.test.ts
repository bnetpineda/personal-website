import { expect, test } from "bun:test";
import { swipeDirection } from "./swipe";

test("a deliberate horizontal swipe steps a single channel in either direction", () => {
  expect(swipeDirection(-48, 10, 300)).toBe(1);
  expect(swipeDirection(48, -10, 300)).toBe(-1);
  expect(swipeDirection(-600, 30, 680)).toBe(1);
});

test("a tap, short drag, diagonal or vertical scroll leaves the channel alone", () => {
  expect(swipeDirection(0, 0, 260)).toBe(0);
  expect(swipeDirection(20, 0, 185)).toBe(0);
  expect(swipeDirection(-45, 0, 590)).toBe(0);
  expect(swipeDirection(-90, 85, 300)).toBe(0);
  expect(swipeDirection(15, 125, 300)).toBe(0);
});
