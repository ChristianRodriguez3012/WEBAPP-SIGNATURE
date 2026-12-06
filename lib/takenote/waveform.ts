export async function waveformPeaks(file: File, bins = 2400) {
  if (file.size > 180 * 1024 * 1024) throw new Error("El audio supera el tamaño que el navegador puede preparar para la forma de onda.");
  const decoder = new OfflineAudioContext(1, 1, 8000);
  const decoded = await decoder.decodeAudioData(await file.arrayBuffer());
  const peaks = new Float32Array(Math.min(bins, decoded.length));
  for (let channel = 0; channel < decoded.numberOfChannels; channel++) {
    const samples = decoded.getChannelData(channel);
    for (let bin = 0; bin < peaks.length; bin++) {
      const start = Math.floor(bin * samples.length / peaks.length);
      const end = Math.floor((bin + 1) * samples.length / peaks.length);
      let peak = peaks[bin];
      for (let sample = start; sample < end; sample++) peak = Math.max(peak, Math.abs(samples[sample]));
      peaks[bin] = peak;
    }
  }
  return peaks;
}
