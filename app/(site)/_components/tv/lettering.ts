// Indices match the 8 × 8 Blender sheet. Every cell spans 168 design units,
// but letters advance by their actual sculpted widths plus the gap.
const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-.";
const widths = [
  91, 83, 83, 87, 76, 74, 93, 86, 54, 69, 85, 73, 99, 91, 97, 80, 99, 83, 78, 82, 89, 88, 121, 82, 86, 78,
  72, 72, 61, 72, 71, 56, 72, 71, 29, 44, 69, 29, 105, 71, 72, 72, 72, 52, 60, 56, 71, 70, 96, 65, 70, 60,
  80, 45, 73, 70, 83, 71, 74, 71, 75, 74, 53, 30,
];

export const titleWidth = 1120;
export const titleHeight = 260;

function advance(character: string) {
  return character === " " ? 31 : widths[letters.indexOf(character)] + 8;
}

function measure(line: string) {
  return Array.from(line).reduce((width, letter) => width + advance(letter), -8);
}

// Keep version numbers intact and balance longer model names across two
// lines. Fall back to wrapping native text if a name is too long or unusual.
export function clayTitleLayout(name: string) {
  if (!name.trim() || name.length > 50 || !/^[a-zA-Z0-9. -]+$/.test(name)) return null;
  let lines = [name];
  let widest = measure(name);
  if (widest > titleWidth - 20) {
    for (let i = 1; i < name.length - 1; i++) {
      if (name[i] !== " ") continue;
      const pair = [name.slice(0, i), name.slice(i + 1)];
      const width = Math.max(...pair.map(measure));
      if (width < widest) {
        lines = pair;
        widest = width;
      }
    }
  }
  const scale = Math.min(lines.length === 1 ? 1 : .84, (titleWidth - 20) / widest);
  if (scale < .7) return null;

  const tiles = [];
  for (const [row, line] of lines.entries()) {
    let x = (titleWidth - measure(line) * scale) / 2;
    const y = titleHeight / 2 + (row - (lines.length - 1) / 2) * 144 * scale;
    for (const letter of line) {
      const index = letters.indexOf(letter);
      if (index >= 0) {
        tiles.push({ index, x: x + (widths[index] / 2 - 84) * scale, y: y - 74 * scale });
      }
      x += advance(letter) * scale;
    }
  }
  return { tiles, size: 168 * scale };
}
