const ticksPerBeat = 480;

function deltaBytes(delta: number) {
  const bytes = [delta & 0x7f];
  for (let remaining = delta >>> 7; remaining; remaining >>>= 7) bytes.unshift((remaining & 0x7f) | 0x80);
  return bytes;
}

export function gridMidi(beats: number[], meter: number) {
  if (beats.length < 2) throw new Error("Se necesitan dos tiempos para exportar el mapa MIDI.");

  const events: number[] = [];
  const encoder = new TextEncoder();
  let previousTick = 0;
  let previousTempo = 0;

  function meta(tick: number, type: number, data: Iterable<number>) {
    const bytes = [...data];
    events.push(...deltaBytes(tick - previousTick), 0xff, type, ...deltaBytes(bytes.length), ...bytes);
    previousTick = tick;
  }

  meta(0, 0x03, encoder.encode("SIGNATURE KEYSCAN"));
  meta(0, 0x58, [meter, 2, 24, 8]);
  for (let beat = 0; beat < beats.length; beat++) {
    const tick = beat * ticksPerBeat;
    if (beat % meter === 0) meta(tick, 0x06, encoder.encode("Compas " + (beat / meter + 1)));
    if (beat + 1 === beats.length) break;

    // Round the two timestamps separately so quantization error cannot accumulate.
    const from = Math.round((beats[beat] - beats[0]) * 1e6);
    const to = Math.round((beats[beat + 1] - beats[0]) * 1e6);
    const tempo = to - from;
    if (tempo <= 0 || tempo > 0xffffff) throw new Error("El mapa contiene un intervalo MIDI inválido.");
    if (tempo !== previousTempo) {
      meta(tick, 0x51, [tempo >>> 16, (tempo >>> 8) & 0xff, tempo & 0xff]);
      previousTempo = tempo;
    }
  }
  meta((beats.length - 1) * ticksPerBeat, 0x2f, []);

  const bytes = new Uint8Array(22 + events.length);
  bytes.set(encoder.encode("MThd"));
  bytes.set(encoder.encode("MTrk"), 14);
  const header = new DataView(bytes.buffer);
  header.setUint32(4, 6);
  header.setUint16(10, 1);
  header.setUint16(12, ticksPerBeat);
  header.setUint32(18, events.length);
  bytes.set(events, 22);
  return bytes;
}
