/**
 * A speech-like audio MediaStream (a carrier tone with a ~4 Hz tremolo envelope)
 * for exercising the audio2expression transport without a live OpenAI session.
 * Stands in for the assistant output track in the "Test lip-sync" dev affordance.
 */
export function createSpeechLikeStream(): {
  stream: MediaStream;
  stop: () => void;
} {
  const ctx = new AudioContext();

  const carrier = ctx.createOscillator();
  carrier.frequency.value = 180;

  const gain = ctx.createGain();
  gain.gain.value = 0.4;

  const tremolo = ctx.createOscillator();
  tremolo.frequency.value = 4;
  const tremoloGain = ctx.createGain();
  tremoloGain.gain.value = 0.4;
  tremolo.connect(tremoloGain);
  tremoloGain.connect(gain.gain);

  const dest = ctx.createMediaStreamDestination();
  carrier.connect(gain);
  gain.connect(dest);

  carrier.start();
  tremolo.start();

  return { stream: dest.stream, stop: () => void ctx.close() };
}
