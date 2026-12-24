/**
 * Continuous Ring-Buffer AudioWorklet Player for 24kHz Gemini Live PCM16 output.
 * Eliminates boundary clicks / "scratchy voice" caused by spawning many short AudioBufferSourceNodes.
 */
class PCMPlayerProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.queue = [];
    this.readOffset = 0;
    this.playing = false;

    this.port.onmessage = (ev) => {
      if (ev.data === "FLUSH") {
        this.queue = [];
        this.readOffset = 0;
        if (this.playing) {
          this.playing = false;
          this.port.postMessage("IDLE");
        }
        return;
      }
      if (ev.data instanceof Float32Array && ev.data.length > 0) {
        this.queue.push(ev.data);
        if (!this.playing) {
          this.playing = true;
          this.port.postMessage("PLAYING");
        }
      }
    };
  }

  process(_inputs, outputs) {
    const out = outputs[0]?.[0];
    if (!out) return true;

    let writeIdx = 0;
    while (writeIdx < out.length && this.queue.length > 0) {
      const head = this.queue[0];
      const available = head.length - this.readOffset;
      const needed = out.length - writeIdx;
      const take = Math.min(available, needed);

      for (let i = 0; i < take; i++) {
        out[writeIdx + i] = head[this.readOffset + i];
      }

      writeIdx += take;
      this.readOffset += take;
      if (this.readOffset >= head.length) {
        this.queue.shift();
        this.readOffset = 0;
      }
    }

    while (writeIdx < out.length) {
      out[writeIdx++] = 0;
    }

    if (this.queue.length === 0 && this.playing) {
      this.playing = false;
      this.port.postMessage("IDLE");
    }

    return true;
  }
}

registerProcessor("pcm-player", PCMPlayerProcessor);
