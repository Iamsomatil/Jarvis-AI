export class AudioQueue {
  private jobs: {
    text: string;
    speed: number;
    controller: AbortController;
    blob?: Promise<Blob>;
  }[] = [];
  private controllers = new Set<AbortController>();
  private running = false;
  private epoch = 0;
  private audio: HTMLAudioElement | null = null;
  private url: string | null = null;
  private finish: (() => void) | null = null;
  private context: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private source: MediaElementAudioSourceNode | null = null;
  private raf = 0;
  private paused = false;
  volume = 0.8;
  onPlaying = (playing: boolean) => {};
  onLevel = (level: number) => {};
  onError = (text: string, error: string) => {};
  onIdle = () => {};
  unlock() {
    // Audio visualization is optional; unsupported audio must never block typed commands.
    if (typeof AudioContext === "undefined") return;
    try {
      this.context ??= new AudioContext();
      void this.context.resume().catch(() => {});
    } catch {
      /* Playback reports any remaining audio error through onError. */
    }
  }

  enqueue(text: string, speed: number) {
    if (this.jobs.length >= 80) {
      this.onError(
        text,
        "Voice queue is full. Read the remaining text or retry voice.",
      );
      return;
    }
    const controller = new AbortController();
    this.controllers.add(controller);
    this.jobs.push({ text, speed, controller });
    this.prefetch();
    void this.drain(this.epoch);
  }
  private prefetch() {
    // One active segment plus at most two prefetched segments bounds network concurrency.
    for (const job of this.jobs.slice(0, 2)) {
      if (job.blob) continue;
      job.blob = fetch("/api/speech", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: job.text, speed: job.speed }),
        signal: job.controller.signal,
      })
        .then(async (r) => {
          if (!r.ok)
            throw Error((await r.json()).error ?? "Speech synthesis failed.");
          return r.blob();
        })
        .finally(() => this.controllers.delete(job.controller));
      void job.blob.catch(() => {});
    }
  }
  private async drain(epoch: number) {
    if (this.running) return;
    this.running = true;
    try {
      while (this.jobs.length && epoch === this.epoch) {
        this.prefetch();
        const job = this.jobs.shift()!;
        try {
          const blob = await job.blob!;
          if (epoch !== this.epoch) return;
          const url = URL.createObjectURL(blob);
          this.url = url;
          const audio = new Audio(url);
          this.audio = audio;
          audio.volume = this.volume;
          this.paused = false;
          if (this.context) {
            this.source = this.context.createMediaElementSource(audio);
            this.analyser = this.context.createAnalyser();
            this.analyser.fftSize = 256;
            this.source.connect(this.analyser);
            this.analyser.connect(this.context.destination);
          }
          this.prefetch();
          await new Promise<void>((resolve, reject) => {
            this.finish = resolve;
            audio.onended = resolve as () => void;
            audio.onerror = () => reject(Error("Audio playback failed."));
            audio.onplaying = () => {
              if (epoch !== this.epoch || this.audio !== audio) return;
              this.onPlaying(true);
              this.sample();
            };
            audio.onpause = () => {
              if (epoch === this.epoch && this.audio === audio)
                this.onPlaying(false);
            };
            void audio.play().catch(reject);
          });
        } catch (err) {
          if (epoch === this.epoch) {
            this.onError(
              [job.text, ...this.jobs.map((j) => j.text)].join(" "),
              err instanceof Error ? err.message : "Speech unavailable.",
            );
            for (const c of this.controllers) c.abort();
            this.controllers.clear();
            this.jobs = [];
          }
        } finally {
          if (epoch === this.epoch) this.release();
        }
      }
    } finally {
      if (epoch === this.epoch) {
        this.running = false;
        this.onIdle();
      }
    }
  }
  private sample() {
    cancelAnimationFrame(this.raf);
    const tick = () => {
      if (!this.audio || this.audio.paused) return;
      if (this.analyser) {
        const samples = new Uint8Array(this.analyser.frequencyBinCount);
        this.analyser.getByteTimeDomainData(samples);
        const rms = Math.sqrt(
          samples.reduce((s, v) => s + ((v - 128) / 128) ** 2, 0) /
            samples.length,
        );
        this.onLevel(Math.min(1, rms * 4));
      }
      this.raf = requestAnimationFrame(tick);
    };
    tick();
  }
  private release() {
    cancelAnimationFrame(this.raf);
    this.source?.disconnect();
    this.analyser?.disconnect();
    this.source = null;
    this.analyser = null;
    if (this.audio) {
      this.audio.pause();
      this.audio.removeAttribute("src");
      this.audio.load();
      this.audio = null;
    }
    if (this.url) URL.revokeObjectURL(this.url);
    this.url = null;
    this.finish = null;
    this.onPlaying(false);
    this.onLevel(0);
  }
  stop() {
    this.epoch++;
    for (const c of this.controllers) c.abort();
    this.controllers.clear();
    this.jobs = [];
    this.finish?.();
    this.release();
    this.running = false;
    this.paused = false;
  }
  pause() {
    if (!this.audio) return;
    this.paused = !this.paused;
    if (this.paused) this.audio.pause();
    else
      void this.audio
        .play()
        .catch(() => this.onError("", "Press play again to allow audio."));
    return this.paused;
  }
  setVolume(v: number) {
    this.volume = v;
    if (this.audio) this.audio.volume = v;
  }
  get busy() {
    return this.running || this.jobs.length > 0;
  }
  dispose() {
    this.stop();
    void this.context?.close();
    this.context = null;
  }
}
