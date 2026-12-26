/* Offline stereo sampler for University of Iowa Steinway B recordings.
   Classic-script edition. Load samples.js before this file, including on file://. */
(() => {
  "use strict";
  const clamp = n => Math.min(1, Math.max(0, Number(n) || 0));
  const keys = Array.from({length: 88}, (_, i) => i + 21)
    .sort((a, b) => Math.abs(a - 62) - Math.abs(b - 62));
  const bank = window.PIANO_BANK;

  function layerFor(midi, v) {
    const layers = bank[midi];
    if (v < 0.4 && layers.pp) return "pp";
    if (v >= 0.83 && layers.ff) return "ff";
    return layers.mf ? "mf" : "ff";
  }

  // Predelay, first reflections and a progressively damped stereo tail.
  function roomImpulse(ctx) {
    const rate = ctx.sampleRate;
    const impulse = ctx.createBuffer(2, Math.ceil(rate * 2.25), rate);
    let seed = 3467593;
    for (let c = 0; c < 2; c++) {
      const channel = impulse.getChannelData(c);
      let low = 0;
      for (let i = Math.round(.029 * rate); i < channel.length; i++) {
        const t = i / rate;
        seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
        const white = seed / 2147483648 - 1;
        low += (white - low) * .38;
        channel[i] = (.52 * low + white * .28 * Math.exp(-3 * t)) * Math.exp(-3.25 * t);
      }
      [12, 19, 25, 34, 46, 61].forEach((ms, i) => {
        const t = ms + (i % 2 ? c : 1 - c) * 2.3;
        channel[Math.round(t * rate / 1000)] += (i % 2 ? -4 : 5) / (1 + i * .2);
      });
    }
    return impulse;
  }

  class PianoAudio {
    constructor(onProgress) {
      if (keys.some(m => !bank?.[m] || !(bank[m].mf || bank[m].ff))) {
        throw Error("钢琴采样不完整，请检查 audio/samples.js");
      }
      this.volume = .78;
      this.reverb = .18;
      this.sustain = false;
      this.held = new Map();
      this.voices = new Set();
      this.buffers = new Map();
      this.loading = new Map();
      this.preferred = .75;
      this.ctx = null;
      this.progress = 0;
      this.onProgress = onProgress;
      // Avoid opening the output device before the first user gesture.
      // A stereo 32 kHz cache keeps 88 long piano tails in about 200 MiB.
      const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      this.decoder = new Offline(2, 1, 32000);
      this.ready = this.preload();
    }

    async preload() {
      let index = 0, finished = 0;
      const worker = async () => {
        while (index < keys.length) {
          const midi = keys[index++];
          await this.decode(midi, layerFor(midi, this.preferred));
          this.progress = ++finished / keys.length;
          if (typeof this.onProgress === "function") this.onProgress(this.progress);
        }
      };
      await Promise.all([worker(), worker(), worker()]);
    }

    async prepareVelocity(value) {
      // Reuse hot notes when changing dynamics. Cancel obsolete warmup passes.
      const v = this.preferred = clamp(value);
      await this.ready;
      for (const midi of keys) {
        if (this.preferred !== v) return;
        await this.decode(midi, layerFor(midi, v));
      }
    }

    warmNote(midi, v) {
      return this.decode(midi, layerFor(midi, v));
    }

    decode(midi, layer) {
      const id = midi + layer;
      const cached = this.buffers.get(id);
      if (cached) {
        this.buffers.delete(id);
        this.buffers.set(id, cached);
        return Promise.resolve(cached);
      }
      if (this.loading.has(id)) return this.loading.get(id);
      const bytes = atob(bank[midi][layer]);
      const data = new Uint8Array(bytes.length);
      for (let i = 0; i < bytes.length; i++) data[i] = bytes.charCodeAt(i);
      const task = this.decoder.decodeAudioData(data.buffer).then(buffer => {
        this.buffers.set(id, buffer);
        // Keep the preferred 88 plus room for upcoming quiet / loud chords.
        if (this.buffers.size > 120) {
          for (const other of this.buffers.keys()) {
            const n = parseInt(other, 10);
            if (other !== n + layerFor(n, this.preferred)) {
              this.buffers.delete(other);
              break;
            }
          }
        }
        return buffer;
      }).finally(() => this.loading.delete(id));
      this.loading.set(id, task);
      return task;
    }

    unlock() {
      if (!this.ctx) {
        const Audio = window.AudioContext || window.webkitAudioContext;
        const ctx = this.ctx = new Audio({latencyHint: "interactive"});
        this.input = ctx.createGain();
        this.master = ctx.createGain();
        this.wet = ctx.createGain();
        this.master.gain.value = this.volume;
        this.wet.gain.value = this.reverb * 1.7;
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -5;
        limiter.knee.value = 9;
        limiter.ratio.value = 12;
        limiter.attack.value = .002;
        limiter.release.value = .20;
        this.input.connect(limiter);
        this.wet.connect(limiter);
        limiter.connect(this.master).connect(ctx.destination);
        this.impulse = roomImpulse(ctx);
        this.resetRoom();
      }
      if (this.ctx.state !== "running") return this.ctx.resume();
      return Promise.resolve();
    }

    resetRoom() {
      if (this.room) {
        this.input.disconnect(this.room);
        this.room.disconnect();
      }
      this.room = this.ctx.createConvolver();
      this.room.buffer = this.impulse;
      this.input.connect(this.room).connect(this.wet);
    }

    setVolume(value) {
      this.volume = clamp(value);
      if (this.ctx) this.master.gain.setTargetAtTime(this.volume, this.ctx.currentTime, .012);
    }

    setReverb(value) {
      this.reverb = clamp(value);
      if (this.ctx) this.wet.gain.setTargetAtTime(this.reverb * 1.7, this.ctx.currentTime, .022);
    }

    setSustain(enabled) {
      this.sustain = Boolean(enabled);
      if (!this.sustain) {
        for (const voice of this.voices) {
          if (!voice.down) this.damp(voice);
        }
      }
    }

    noteOn(midi, velocity = .75, automatic = false) {
      if (!Number.isInteger(midi) || !bank[midi]) return;
      const v = clamp(velocity);
      if (!v) return this.noteOff(midi);
      if (this.ctx?.state !== "running") this.unlock();
      this.noteOff(midi);
      // Retriggering the same strings transfers energy to the new strike.
      for (const other of this.voices) {
        if (other.midi === midi && !other.damped) this.damp(other, .067);
      }
      if (this.voices.size >= 96) this.damp(this.voices.values().next().value, .013);
      const layer = layerFor(midi, v);
      const voice = {midi, v, layer, down:true, damped:false, source:null};
      this.held.set(midi, voice);
      this.voices.add(voice);
      let buffer = this.buffers.get(midi + layer);
      if (!buffer && automatic) {
        // A seek or slow decoder can leave a sample pending on the beat.
        // Sound this key on time using its nearest ready layer. Preserve the
        // requested velocity and warm the preferred recording for the next hit.
        for (const alt of (layer === 'pp' ? ['mf','ff'] : layer === 'ff' ? ['mf','pp'] : ['pp','ff'])) {
          const loaded = this.buffers.get(midi + alt);
          if (!loaded) continue;
          buffer = loaded;
          voice.layer = alt;
          this.decode(midi, layer).catch(error => console.error('钢琴录音预载失败', midi, error));
          break;
        }
      }
      if (buffer) this.strike(voice, buffer);
      else this.decode(midi, layer).then(decoded => this.strike(voice, decoded))
        .catch(error => {
          this.forget(voice);
          console.error("钢琴录音解码失败", midi, error);
        });
    }

    strike(voice, buffer) {
      if (!this.voices.has(voice)) return;
      const ctx = this.ctx;
      const source = voice.source = ctx.createBufferSource();
      const gain = voice.gain = ctx.createGain();
      source.buffer = buffer;
      const v = voice.v;
      // Softer strikes lose upper partials even within one recorded layer.
      const tone = ctx.createBiquadFilter();
      tone.type = "lowpass";
      tone.frequency.value = Math.min(ctx.sampleRate * .46,
        1250 + 18500 * v ** 1.7 + Math.max(0, voice.midi - 60) * 105);
      tone.Q.value = -.75;
      gain.gain.value = .033 + 1.24 * v ** 1.65;
      source.connect(tone).connect(gain).connect(this.input);
      source.onended = () => {
        source.disconnect();
        tone.disconnect();
        gain.disconnect();
        this.forget(voice);
      };
      voice.start = ctx.currentTime;
      source.start(voice.start);
      if (!voice.down && !this.sustain) this.damp(voice);
    }

    noteOff(midi) {
      const voice = this.held.get(midi);
      if (!voice) return;
      voice.down = false;
      this.held.delete(midi);
      if (!this.sustain) this.damp(voice);
    }

    damp(voice, forced) {
      // The uppermost strings of an acoustic grand have no dampers.
      if (!forced && (voice.midi >= 90 || voice.damped)) return;
      if (!voice.source) {
        if (forced) this.forget(voice);
        return;
      }
      const gain = voice.gain.gain;
      const t = this.ctx.currentTime;
      const start = forced ? t : Math.max(t, voice.start + .029);
      const tau = forced || (.032 + .063 * Math.max(0, (83 - voice.midi) / 62));
      if (voice.damped) {
        if (typeof gain.cancelAndHoldAtTime === "function") gain.cancelAndHoldAtTime(t);
        else gain.cancelScheduledValues(t);
      }
      gain.setTargetAtTime(0, start, tau);
      voice.source.stop(start + tau * 7);
      voice.damped = true;
    }

    forget(voice) {
      this.voices.delete(voice);
      if (this.held.get(voice.midi) === voice) this.held.delete(voice.midi);
    }

    panic() {
      this.sustain = false;
      this.held.clear();
      for (const voice of this.voices) this.damp(voice, .005);
      this.voices.clear();
      if (this.ctx) this.resetRoom();
    }
  }
  window.PianoAudio = PianoAudio;
})();
