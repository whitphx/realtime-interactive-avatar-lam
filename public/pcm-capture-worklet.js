// AudioWorklet that forwards mono Float32 PCM frames to the main thread, which
// downsamples them to 16 kHz and streams them to the audio2expression service.
// Lives in public/ so it's served as a standalone module (no bundler transform).
class PcmCaptureProcessor extends AudioWorkletProcessor {
  process(inputs) {
    const channel = inputs[0] && inputs[0][0];
    if (channel && channel.length) {
      this.port.postMessage(channel.slice(0));
    }
    return true;
  }
}
registerProcessor("pcm-capture", PcmCaptureProcessor);
