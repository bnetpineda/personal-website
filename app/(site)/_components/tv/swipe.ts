// A leftward swipe advances one preset. Leave taps and vertical scrolling alone.
export function swipeDirection(dx: number, dy: number, width: number) {
  const threshold = Math.min(76, Math.max(32, width * .15));
  if (Math.abs(dx) < threshold || Math.abs(dx) < Math.abs(dy) * 1.5) return 0;
  return dx < 0 ? 1 : -1;
}
