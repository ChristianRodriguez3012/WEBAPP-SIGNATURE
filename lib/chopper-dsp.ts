export type ChopperPlan = { input: number[]; output: number[] };

export function chopperPlan(marks: number[], duration: number, bpm: number, meter: number): ChopperPlan {
  if (!Number.isFinite(duration) || !Number.isFinite(bpm) || bpm < 20 || bpm > 400 ||
      ![2, 3, 4].includes(meter) || marks.length < 2 || marks.some((mark, index) =>
        !Number.isFinite(mark) || mark < 0 || mark > duration || (index > 0 && mark - marks[index - 1] < 0.08))) {
    throw new Error("Revisa el BPM y el orden de las marcas de compás.");
  }
  const bar = 60 * meter / bpm;
  const input = [...marks];
  const output = marks.map((_, index) => marks[0] + index * bar);
  const last = marks.length - 1;
  if (marks[last] < duration) {
    input.push(duration);
    output.push(output[last] + (duration - marks[last]) * bar / (marks[last] - marks[last - 1]));
  }
  if (marks[0] > 0) { input.unshift(0); output.unshift(0); }
  for (let i = 1; i < input.length; i++) {
    const ratio = (output[i] - output[i - 1]) / (input[i] - input[i - 1]);
    if (ratio < 0.5 || ratio > 2) throw new Error("Hay un tramo que exige un ajuste extremo. Revisa las marcas o cambia el BPM objetivo.");
  }
  return { input, output };
}

// WSOLA aligns overlapping short grains to retain the source pitch while changing duration.
function stretch(source: Float32Array[], target: Float32Array[], from: number, to: number, out: number, length: number, rate: number) {
  const available = to - from;
  if (length === available) {
    source.forEach((channel, index) => target[index].set(channel.subarray(from, to), out));
    return;
  }
  const overlap = Math.min(Math.round(rate * 0.016), Math.floor(Math.min(available, length) / 3));
  const grain = 2 * overlap;
  if (overlap < 2) {
    source.forEach((channel, index) => {
      for (let i = 0; i < length; i++) target[index][out + i] = channel[from + Math.min(i, available - 1)];
    });
    return;
  }
  source.forEach((channel, index) => target[index].set(channel.subarray(from, from + grain), out));
  const search = Math.round(rate * 0.009);
  const stride = Math.max(2, Math.round(rate / 11000));
  const final = length - grain;
  for (let written = overlap; final > 0; written += overlap) {
    const position = Math.min(written, final);
    const blend = Math.min(overlap, position === final ? position % overlap || overlap : overlap);
    const predicted = Math.round(position * (available - grain) / final);
    let best = predicted;
    let bestScore = -Infinity;
    if (position !== final) {
      for (let offset = Math.max(0, predicted - search); offset <= Math.min(available - grain, predicted + search); offset += stride) {
        let aa = 0, bb = 0, ab = 0;
        for (let channel = 0; channel < source.length; channel++) {
          for (let i = 0; i < blend; i += stride * 2) {
            const a = target[channel][out + position + i];
            const b = source[channel][from + offset + i];
            aa += a * a;
            bb += b * b;
            ab += a * b;
          }
        }
        const score = ab / Math.sqrt(aa * bb + 1e-15) - 0.06 * Math.abs(offset - predicted) / Math.max(1, search);
        if (score > bestScore) { best = offset; bestScore = score; }
      }
    }
    // The last grain may start less than a hop after the preceding grain.
    const fade = position === final ? Math.min(grain - 1, grain - blend) : overlap;
    for (let channel = 0; channel < source.length; channel++) {
      for (let i = 0; i < grain; i++) {
        const at = out + position + i;
        const value = source[channel][from + best + i];
        target[channel][at] = i < fade ? target[channel][at] * (1 - i / fade) + value * (i / fade) : value;
      }
    }
    if (position === final) break;
  }
}

export function warpAudio(channels: Float32Array[], plan: ChopperPlan, rate: number) {
  const input = plan.input.map(time => Math.round(time * rate));
  const output = plan.output.map(time => Math.round(time * rate));
  const length = output[output.length - 1];
  if (length * channels.length * 4 > 160 * 1024 * 1024) {
    throw new Error("La copia PCM es demasiado grande para procesarla en el navegador. Prueba con un fragmento más corto.");
  }
  const result = channels.map(() => new Float32Array(length));
  for (let i = 1; i < input.length; i++) {
    stretch(channels, result, input[i - 1], input[i], output[i - 1], output[i] - output[i - 1], rate);
  }
  // Remove small sample discontinuities at joins without displacing any beat marker.
  for (const channel of result) {
    for (let index = 1; index + 1 < output.length; index++) {
      const boundary = output[index];
      const length = Math.min(Math.round(rate * 0.002), output[index + 1] - boundary);
      const jump = Math.max(-0.3, Math.min(0.3, channel[boundary - 1] - channel[boundary]));
      for (let i = 0; i < length; i++) channel[boundary + i] += jump * (1 - i / length);
    }
  }
  return result;
}
