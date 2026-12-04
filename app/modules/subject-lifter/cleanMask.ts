/**
 * Tidies the alpha mask of a background-removal result, in place (RGBA pixels):
 * - gaps fully enclosed by the garment are filled (a white shirt on a white wall comes back solid),
 * - stray specks far from the garment are dropped (keeps pieces at least a tenth the size of the
 *   biggest, so both shoes of a pair stay),
 * - soft edge pixels next to the garment keep their partial alpha.
 */
export function cleanMask(data: Uint8ClampedArray, width: number, height: number): void {
  const size = width * height;
  const solid = new Uint8Array(size);
  for (let i = 0; i < size; i++) solid[i] = data[i * 4 + 3] >= 128 ? 1 : 0;

  const stack = new Int32Array(size);

  // 1. Everything that can be reached from the picture's border without crossing the garment is
  //    background. Faint outlines count as walls, and gaps of a few pixels are closed first, so a light
  //    garment whose outline the model only half found still counts as enclosed.
  const reach = Math.max(2, Math.round(Math.max(width, height) * 0.012));
  const wall = new Uint8Array(size);
  for (let i = 0; i < size; i++) wall[i] = data[i * 4 + 3] >= 40 ? 1 : 0;
  const walls = dilate(wall, width, height, reach);
  const reached = new Uint8Array(size);
  let top = 0;
  const seed = (i: number) => {
    if (!walls[i] && !reached[i]) {
      reached[i] = 1;
      stack[top++] = i;
    }
  };
  for (let x = 0; x < width; x++) {
    seed(x);
    seed((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    seed(y * width);
    seed(y * width + width - 1);
  }
  while (top > 0) {
    const i = stack[--top];
    const x = i % width;
    if (x > 0) seed(i - 1);
    if (x < width - 1) seed(i + 1);
    if (i >= width) seed(i - width);
    if (i < size - width) seed(i + width);
  }
  // Grow the background back by the same amount, so the garment's own edge keeps its soft alpha.
  const outside = dilate(reached, width, height, reach);
  // Enclosed gaps become part of the garment, unless they are only slivers left by closing the gaps
  // (like the top of the space between the legs of trousers): those keep the model's alpha.
  const minGap = size * 0.003;
  const gap = new Uint8Array(size);
  for (let start = 0; start < size; start++) {
    if (outside[start] || solid[start] || gap[start]) continue;
    const members: number[] = [];
    top = 0;
    gap[start] = 1;
    stack[top++] = start;
    while (top > 0) {
      const i = stack[--top];
      members.push(i);
      const x = i % width;
      const next = [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i >= width ? i - width : -1, i < size - width ? i + width : -1];
      for (const j of next) {
        if (j >= 0 && !outside[j] && !solid[j] && !gap[j]) {
          gap[j] = 1;
          stack[top++] = j;
        }
      }
    }
    if (members.length >= minGap) for (const i of members) data[i * 4 + 3] = 255;
  }
  for (let i = 0; i < size; i++) if (data[i * 4 + 3] >= 128) solid[i] = 1;

  // 2. Label the solid pieces and keep the big ones.
  const label = new Int32Array(size);
  const areas: number[] = [0];
  for (let start = 0; start < size; start++) {
    if (!solid[start] || label[start]) continue;
    const id = areas.length;
    let area = 0;
    top = 0;
    label[start] = id;
    stack[top++] = start;
    while (top > 0) {
      const i = stack[--top];
      area++;
      const x = i % width;
      const next = [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i >= width ? i - width : -1, i < size - width ? i + width : -1];
      for (const j of next) {
        if (j >= 0 && solid[j] && !label[j]) {
          label[j] = id;
          stack[top++] = j;
        }
      }
    }
    areas.push(area);
  }
  let largest = 0;
  for (const a of areas) if (a > largest) largest = a;
  if (!largest) return;
  const keep = areas.map((a) => a >= largest * 0.1);

  // 3. A 2-pixel band around the kept pieces may keep its soft edge; everything else goes.
  const near = new Uint8Array(size);
  for (let i = 0; i < size; i++) near[i] = label[i] && keep[label[i]] ? 1 : 0;
  for (let pass = 0; pass < 2; pass++) {
    const grown = near.slice();
    for (let i = 0; i < size; i++) {
      if (near[i]) continue;
      const x = i % width;
      if ((x > 0 && near[i - 1]) || (x < width - 1 && near[i + 1]) || (i >= width && near[i - width]) || (i < size - width && near[i + width])) grown[i] = 1;
    }
    near.set(grown);
  }
  for (let i = 0; i < size; i++) {
    const kept = label[i] ? keep[label[i]] : near[i];
    if (!kept) data[i * 4 + 3] = 0;
  }
}

/** Grows a 0/1 mask by `r` pixels in every direction (square neighbourhood). */
function dilate(mask: Uint8Array, width: number, height: number, r: number): Uint8Array {
  const rows = new Uint8Array(mask.length);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let last = -Infinity; // last set pixel to the left
    for (let x = 0; x < width; x++) {
      if (mask[row + x]) last = x;
      if (x - last <= r) rows[row + x] = 1;
    }
    last = Infinity;
    for (let x = width - 1; x >= 0; x--) {
      if (mask[row + x]) last = x;
      if (last - x <= r) rows[row + x] = 1;
    }
  }
  const out = new Uint8Array(mask.length);
  for (let x = 0; x < width; x++) {
    let last = -Infinity;
    for (let y = 0; y < height; y++) {
      if (rows[y * width + x]) last = y;
      if (y - last <= r) out[y * width + x] = 1;
    }
    last = Infinity;
    for (let y = height - 1; y >= 0; y--) {
      if (rows[y * width + x]) last = y;
      if (last - y <= r) out[y * width + x] = 1;
    }
  }
  return out;
}
