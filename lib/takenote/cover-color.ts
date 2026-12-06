export function coverHue(pixels: Uint8ClampedArray) {
  let horizontal = 0;
  let vertical = 0;
  let totalWeight = 0;
  for (let index = 0; index < pixels.length; index += 4) {
    const [red, green, blue, alpha] = pixels.subarray(index, index + 4);
    const max = Math.max(red, green, blue);
    const min = Math.min(red, green, blue);
    const chroma = max - min;
    if (alpha < 128 || chroma < 30 || max < 48) continue;
    const sector = max === red ? (green - blue) / chroma :
      max === green ? 2 + (blue - red) / chroma : 4 + (red - green) / chroma;
    const angle = sector * Math.PI / 3;
    const weight = chroma * alpha;
    horizontal += Math.cos(angle) * weight;
    vertical += Math.sin(angle) * weight;
    totalWeight += weight;
  }
  if (!totalWeight || Math.hypot(horizontal, vertical) < totalWeight * 0.2) return;
  return Math.round((Math.atan2(vertical, horizontal) * 180 / Math.PI + 360) % 360);
}
