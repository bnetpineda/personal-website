/**
 * Cabinet coordinates use the artwork's 900 × 770 front elevation, y down,
 * z towards the viewer. Each section describes the profile of a milled part.
 */
export const materials = {
  case: 0,
  steel: 1,
  seal: 2,
  glass: 3,
  rubber: 4,
  key: 5,
  home: 6,
  work: 7,
  about: 8,
  contact: 9,
} as const;

// The legends sit on the same projected face, in the 116:198:120:148 grid in tv-channels:
// each column is its key plus half of the 6-unit seam on either side. The widths leave
// even padding round each label at its 11px phone size, where LightPhrase is tightest.
export const presets = [
  { x: 217, width: 110, material: materials.home },
  { x: 374, width: 192, material: materials.work },
  { x: 533, width: 114, material: materials.about },
  { x: 667, width: 142, material: materials.contact },
] as const;
export const powerX = 813;

type Material = (typeof materials)[keyof typeof materials];
type Outline = [inset: number, z: number, angle: number];
type Profile = [Outline, ...Outline[]];

export function makeCabinet() {
  const vertices: number[] = [];
  const indices: number[] = [];

  // Join rings of identical topology. The normal angles specify smooth
  // tangents across the bevels without smoothing over the hard trim seams.
  function part(
    material: Material, x: number, y: number, width: number, height: number,
    radius: number, section: Profile, cap = true, steps = 16,
  ) {
    const stride = (steps + 1) * 4;
    const halfX = width / 2 - radius;
    const halfY = height / 2 - radius;
    for (const [ring, [inset, z, angle]] of section.entries()) {
      const start = vertices.length / 7;
      const slope = angle * Math.PI / 180;
      for (let i = 0; i < stride; i++) {
        const corner = Math.floor(i / (steps + 1));
        const t = (corner + i % (steps + 1) / steps) * Math.PI / 2;
        const nx = Math.cos(t);
        const ny = Math.sin(t);
        vertices.push(
          x + (corner === 0 || corner === 3 ? halfX : -halfX) + nx * (radius - inset),
          y + (corner < 2 ? halfY : -halfY) + ny * (radius - inset),
          z, nx * Math.sin(slope), ny * Math.sin(slope), Math.cos(slope), material,
        );
        const a = start + i;
        const b = start + (i + 1) % stride;
        if (ring > 0) indices.push(a - stride, b - stride, a, a, b - stride, b);
        if (cap && ring === section.length - 1) indices.push(start + stride, a, b);
      }
    }
    if (cap) vertices.push(x, y, section.at(-1)![1], 0, 0, 1, material);
  }

  function roundEdge(depth: number, bevel: number, steps = 12): Profile {
    const section: Profile = [[0, -depth, 90]];
    for (let i = 0; i <= steps; i++) {
      const theta = i * Math.PI / (steps * 2);
      section.push([
        bevel * (1 - Math.cos(theta)),
        bevel * (Math.sin(theta) - 1),
        90 * (1 - i / steps),
      ]);
    }
    return section;
  }

  const { case: shell, steel, seal, glass, rubber, key } = materials;
  part(shell, 450, 370, 912, 750, 107, [
    [54, -332, 180], [30, -327, 155], [11, -312, 132], [2, -293, 105],
    ...roundEdge(273, 72, 24),
  ], true, 28);

  for (const x of [143, 757]) {
    part(rubber, x, 755, 136, 54, 24, [[0, -234, 90], [0, -113, 90], [4, -105, 38], [12, -102, 0]]);
  }

  // Raised metal bezel, rubber gasket and the inner lip around the glass.
  function rim(material: Material, profile: Profile) {
    part(material, 450, 327, 802, 530, 78, profile, false, 24);
  }
  rim(steel, [[0, -9, 90], [0, 8, 85], [1.5, 14, 53], [5, 16, 16], [9, 16, -7], [11, 12, -70]]);
  rim(seal, [[10, 8, 90], [10, 15, 80], [12, 19, 41], [15, 21, 9], [18, 21, -18], [20, 19, -55], [21, 13, -80]]);
  rim(seal, [[21, 8, 85], [21, 17, 54], [23, 19, 8], [25, 18, -46], [30, 5, -64], [31, 0, -80]]);
  // Set the glass just above the enclosure to avoid coplanar faces.
  part(glass, 450, 327, 752, 480, 55, [[0, 2, 0]], true, 24);

  // The power switch has an inset surround and a separately sprung key.
  function dial(material: Material, r: number, profile: Profile, cap = false) {
    part(material, powerX, 656, 2 * r, 2 * r, r, profile, cap);
  }
  dial(seal, 47, [[0, -5, 90], [0, 5, 86], [2, 10, 32], [5, 10, -20], [8, 8, -60]]);
  dial(steel, 41, [[0, 6, 80], [1, 12, 48], [4, 14, 9], [6, 14, -18], [9, 9, -80]], true);
  dial(key, 34, [[0, 10, 88], [0, 21, 90], [1, 26, 61], [4, 29, 28], [8, 30, 5]], true);
  // A single chromed channel well with a dark rubber bed. Each key has
  // its own side walls and moves independently of the trim and its neighbours.
  part(steel, 450, 656, 600, 102, 23, [
    [0, -2, 88], [1, 4, 55], [3, 6, 18], [5, 6, -20], [7, 4, -65],
  ], false, 10);
  part(seal, 450, 656, 590, 92, 18, [
    [0, 3, 85], [1, 6, 24], [4, 6, -16], [7, 1, -73],
  ], true, 10);
  for (const { x, width, material } of presets) {
    part(material, x, 656, width, 78, 13, [
      [0, 1, 90], [0, 13, 84], [2, 19, 56], [5, 22, 30], [9, 24, 6],
    ], true, 10);
  }

  return { vertices: new Float32Array(vertices), indices: new Uint16Array(indices) };
}
