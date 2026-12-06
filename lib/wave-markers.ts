type Marker = { seconds: number; label: string };

function chunk(id: string, payload: Blob) {
  const header = new Uint8Array(8);
  header.set(new TextEncoder().encode(id));
  new DataView(header.buffer).setUint32(4, payload.size, true);
  return new Blob([header, payload, new Uint8Array(payload.size % 2)]);
}

function wave(chunks: Blob[]) {
  const body = new Blob(chunks);
  if (body.size + 4 > 0xffffffff) throw new Error("El audio supera el límite del contenedor WAV RIFF.");
  const header = new Uint8Array(12);
  header.set(new TextEncoder().encode("RIFF"));
  header.set(new TextEncoder().encode("WAVE"), 8);
  new DataView(header.buffer).setUint32(4, body.size + 4, true);
  return new Blob([header, body], { type: "audio/wav" });
}

export async function markWave(file: Blob, markers: Marker[]) {
  const signature = new DataView(await file.slice(0, 12).arrayBuffer());
  if (signature.byteLength !== 12 || signature.getUint32(0) !== 0x52494646 || signature.getUint32(8) !== 0x57415645) {
    throw new Error("Para conservar el audio original se requiere un WAV RIFF.");
  }
  const end = signature.getUint32(4, true) + 8;
  if (end > file.size || end < 12) throw new Error("El WAV está incompleto.");
  const chunks: Blob[] = [];
  const oldLabels: Blob[] = [];
  const oldCues: Blob[] = [];
  const usedIds = new Set<number>();
  let sampleRate = 0;
  let blockAlign = 0;
  let audioBytes = 0;
  let offset = 12;
  for (; offset + 8 <= end;) {
    const header = new DataView(await file.slice(offset, offset + 8).arrayBuffer());
    const id = header.getUint32(0);
    const size = header.getUint32(4, true);
    const from = offset + 8;
    const next = from + size + (size % 2);
    if (next > end) throw new Error("El WAV contiene un bloque incompleto.");
    let replaced = false;
    if (id === 0x666d7420 && size >= 16) {
      const format = new DataView(await file.slice(from, from + Math.min(size, 40)).arrayBuffer());
      let codec = format.getUint16(0, true);
      if (codec === 0xfffe && size >= 40) codec = format.getUint16(24, true);
      if (codec !== 1 && codec !== 3) throw new Error("Las marcas directas requieren WAV PCM o flotante.");
      sampleRate = format.getUint32(4, true);
      blockAlign = format.getUint16(12, true);
    }
    if (id === 0x64617461) audioBytes = size;
    if (id === 0x63756520 && size >= 4) {
      const count = new DataView(await file.slice(from, from + 4).arrayBuffer()).getUint32(0, true);
      if (count > 100000 || count * 24 + 4 > size) throw new Error("No se pudieron conservar las marcas existentes del WAV.");
      const entries = file.slice(from + 4, from + 4 + count * 24);
      const view = new DataView(await entries.arrayBuffer());
      for (let i = 0; i < count; i++) usedIds.add(view.getUint32(i * 24, true));
      oldCues.push(entries);
      replaced = true;
    }
    if (id === 0x4c495354 && size >= 4) {
      const kind = new DataView(await file.slice(from, from + 4).arrayBuffer()).getUint32(0);
      if (kind === 0x6164746c) {
        oldLabels.push(file.slice(from + 4, from + size));
        replaced = true;
      }
    }
    if (!replaced) chunks.push(file.slice(offset, next));
    offset = next;
  }
  if (offset !== end || !sampleRate || !blockAlign || !audioBytes) throw new Error("No se pudo leer el audio PCM del WAV.");
  const frames = Math.floor(audioBytes / blockAlign);
  const accepted = markers.filter(marker => Number.isFinite(marker.seconds) && marker.seconds >= 0 &&
    Math.round(marker.seconds * sampleRate) < frames);
  const cues = new ArrayBuffer(accepted.length * 24);
  const cueData = new DataView(cues);
  const labels = [...oldLabels];
  let id = 0;
  for (const [index, marker] of accepted.entries()) {
    do { id++; } while (usedIds.has(id));
    const sample = Math.round(marker.seconds * sampleRate);
    const pos = index * 24;
    cueData.setUint32(pos, id, true);
    cueData.setUint32(pos + 4, sample, true);
    cueData.setUint32(pos + 8, 0x64617461);
    cueData.setUint32(pos + 20, sample, true);
    const labelId = new ArrayBuffer(4);
    new DataView(labelId).setUint32(0, id, true);
    labels.push(chunk("labl", new Blob([labelId, new TextEncoder().encode(marker.label), new Uint8Array(1)])));
  }
  const count = new ArrayBuffer(4);
  new DataView(count).setUint32(0, oldCues.reduce((sum, entries) => sum + entries.size / 24, accepted.length), true);
  return wave([...chunks, chunk("cue ", new Blob([count, ...oldCues, cues])), chunk("LIST", new Blob(["adtl", ...labels]))]);
}

export function decodedWave(audio: Pick<AudioBuffer, "sampleRate" | "length" | "numberOfChannels" | "getChannelData">, sourceBits?: number, restoreSourceLattice = true) {
  const bits = sourceBits && sourceBits <= 24 ? Math.max(8, Math.ceil(sourceBits / 8) * 8) : 32;
  const floating = bits === 32;
  const channels = audio.numberOfChannels;
  const data = Array.from({ length: channels }, (_, index) => audio.getChannelData(index));
  const align = channels * bits / 8;
  const fmt = new ArrayBuffer(16);
  const format = new DataView(fmt);
  format.setUint16(0, floating ? 3 : 1, true);
  format.setUint16(2, channels, true);
  format.setUint32(4, audio.sampleRate, true);
  format.setUint32(8, audio.sampleRate * align, true);
  format.setUint16(12, align, true);
  format.setUint16(14, bits, true);
  const chunks = [chunk("fmt ", new Blob([fmt]))];
  if (floating) {
    const fact = new ArrayBuffer(4);
    new DataView(fact).setUint32(0, audio.length, true);
    chunks.push(chunk("fact", new Blob([fact])));
  }
  const pcm = new ArrayBuffer(audio.length * align);
  const view = new DataView(pcm);
  const scale = 2 ** (bits - 1);
  // Some browser decoders divide positive integers by their positive maximum.
  // Pick the inverse that best reconstructs the source integer lattice.
  let positiveScale = scale;
  if (!floating && sourceBits && restoreSourceLattice) {
    const sourceScale = 2 ** (sourceBits - 1);
    let symmetricError = 0;
    let asymmetricError = 0;
    const stride = Math.max(1, Math.floor(audio.length / 8192));
    for (const channel of data) {
      for (let frame = 0; frame < audio.length; frame += stride) {
        if (channel[frame] <= 0) continue;
        const symmetric = channel[frame] * sourceScale;
        const asymmetric = channel[frame] * (sourceScale - 1);
        symmetricError += Math.abs(symmetric - Math.round(symmetric));
        asymmetricError += Math.abs(asymmetric - Math.round(asymmetric));
      }
    }
    if (asymmetricError < symmetricError) positiveScale = sourceScale - 1;
    else positiveScale = sourceScale;
  }
  const sourceScale = sourceBits && !floating && restoreSourceLattice ? 2 ** (sourceBits - 1) : scale;
  const shift = scale / sourceScale;
  for (let frame = 0, offset = 0; frame < audio.length; frame++) {
    for (const channel of data) {
      const sample = channel[frame];
      if (floating) view.setFloat32(offset, sample, true);
      else {
        const value = Math.max(-scale, Math.min(scale - 1, Math.round(sample * (sample > 0 ? positiveScale : sourceScale)) * shift));
        if (bits === 8) view.setUint8(offset, value + 128);
        else if (bits === 16) view.setInt16(offset, value, true);
        else {
          view.setUint16(offset, value & 65535, true);
          view.setInt8(offset + 2, value >> 16);
        }
      }
      offset += bits / 8;
    }
  }
  return wave([...chunks, chunk("data", new Blob([pcm]))]);
}
