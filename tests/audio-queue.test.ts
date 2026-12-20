import { it, expect, vi, beforeEach, afterEach } from "vitest";
import { AudioQueue } from "@/lib/voice/audio-queue";
class FakeAudio {
  static instances: FakeAudio[] = [];
  onplaying: (() => void) | null = null;
  onpause: (() => void) | null = null;
  onended: (() => void) | null = null;
  onerror: (() => void) | null = null;
  volume = 1;
  paused = true;
  src: string;
  constructor(src: string) {
    this.src = src;
    FakeAudio.instances.push(this);
  }
  play() {
    this.paused = false;
    this.onplaying?.();
    return Promise.resolve();
  }
  pause() {
    this.paused = true;
    this.onpause?.();
  }
  removeAttribute() {}
  load() {}
  end() {
    this.onended?.();
  }
}
const settle = () => new Promise((r) => setTimeout(r, 0));
beforeEach(() => {
  FakeAudio.instances = [];
  vi.stubGlobal("Audio", FakeAudio);
  vi.stubGlobal("requestAnimationFrame", () => 1);
  vi.stubGlobal("cancelAnimationFrame", () => {});
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:test");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
it("plays synthesized sentences in order even when later audio arrives first", async () => {
  let resolveFirst!: (r: Response) => void;
  const mock = vi
    .fn()
    .mockImplementationOnce(() => new Promise((r) => (resolveFirst = r)))
    .mockResolvedValue(new Response(new Blob(["second"])));
  vi.stubGlobal("fetch", mock);
  const q = new AudioQueue();
  const playing = vi.fn();
  q.onPlaying = playing;
  q.enqueue("First.", 1);
  q.enqueue("Second.", 1);
  await settle();
  expect(FakeAudio.instances).toHaveLength(0);
  expect(playing).not.toHaveBeenCalled();
  resolveFirst(new Response(new Blob(["first"])));
  await settle();
  expect(FakeAudio.instances).toHaveLength(1);
  FakeAudio.instances[0].end();
  await settle();
  expect(FakeAudio.instances).toHaveLength(2);
  FakeAudio.instances[1].end();
  await settle();
  expect(q.busy).toBe(false);
  q.dispose();
});
it("discards late synthesis after interruption and allows a new turn", async () => {
  let resolveOld!: (r: Response) => void;
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockImplementationOnce(() => new Promise((r) => (resolveOld = r)))
      .mockResolvedValue(new Response(new Blob(["new"]))),
  );
  const q = new AudioQueue();
  q.enqueue("Old answer", 1);
  q.stop();
  q.enqueue("New answer", 1);
  await settle();
  expect(FakeAudio.instances).toHaveLength(1);
  resolveOld(new Response(new Blob(["old"])));
  await settle();
  expect(FakeAudio.instances).toHaveLength(1);
  expect(FakeAudio.instances[0].paused).toBe(false);
  q.dispose();
  expect(FakeAudio.instances[0].paused).toBe(true);
});
it("stops playback and aborts prefetched audio on interruption", async () => {
  const signals: AbortSignal[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((_url, init) => {
      signals.push(init.signal);
      return Promise.resolve(new Response(new Blob(["audio"])));
    }),
  );
  const q = new AudioQueue();
  q.enqueue("First.", 1);
  q.enqueue("Second.", 1);
  await settle();
  q.stop();
  expect(q.busy).toBe(false);
  expect(FakeAudio.instances[0].paused).toBe(true);
  expect(URL.revokeObjectURL).toHaveBeenCalled();
  await settle();
  expect(FakeAudio.instances).toHaveLength(1);
  q.dispose();
});
it("keeps failed text retryable and never enters speaking", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValue(
        Response.json({ error: "Provider unavailable" }, { status: 503 }),
      ),
  );
  const q = new AudioQueue();
  q.onError = vi.fn();
  q.onPlaying = vi.fn();
  q.enqueue("Keep this sentence.", 1);
  await settle();
  expect(q.onError).toHaveBeenCalledWith(
    "Keep this sentence.",
    "Provider unavailable",
  );
  expect(q.onPlaying).not.toHaveBeenCalledWith(true);
  expect(FakeAudio.instances).toHaveLength(0);
  q.dispose();
});
it("pauses and resumes actual audio and applies volume", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(new Response(new Blob(["audio"]))),
  );
  const q = new AudioQueue();
  q.enqueue("Hello", 1);
  await settle();
  q.setVolume(0.3);
  expect(FakeAudio.instances[0].volume).toBe(0.3);
  expect(q.pause()).toBe(true);
  expect(FakeAudio.instances[0].paused).toBe(true);
  expect(q.pause()).toBe(false);
  q.dispose();
});

it("ignores a stale playing event after stopping the queue", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(new Response(new Blob(["audio"]))),
  );
  const q = new AudioQueue();
  q.onPlaying = vi.fn();
  q.enqueue("First.", 1);
  await settle();
  const old = FakeAudio.instances[0];
  q.stop();
  vi.mocked(q.onPlaying).mockClear();
  old.onplaying?.();
  expect(q.onPlaying).not.toHaveBeenCalledWith(true);
  q.dispose();
});
