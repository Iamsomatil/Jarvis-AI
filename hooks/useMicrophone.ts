"use client";
import { useRef, useEffect } from "react";
type Session = {
  rec: MediaRecorder;
  media: MediaStream;
  context: AudioContext;
  frame: number;
  timer: ReturnType<typeof setTimeout> | null;
  cancelled: boolean;
};
export function useMicrophone(onLevel: (v: number) => void) {
  const active = useRef<Session | null>(null);
  const token = useRef(0);
  function cleanup(s: Session) {
    cancelAnimationFrame(s.frame);
    if (s.timer) clearTimeout(s.timer);
    s.media.getTracks().forEach((t) => t.stop());
    if (s.context.state !== "closed") void s.context.close();
    if (active.current === s) {
      active.current = null;
      onLevel(0);
    }
  }
  function stop(cancel = false) {
    token.current++;
    const s = active.current;
    if (!s) return;
    s.cancelled = cancel;
    if (s.rec.state === "recording") s.rec.stop();
    cleanup(s);
  }
  async function start(deviceId: string, onComplete: (blob: Blob) => void) {
    stop(true);
    const turn = ++token.current;
    const media = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: deviceId ? { exact: deviceId } : undefined,
        echoCancellation: true,
        noiseSuppression: true,
      },
    });
    if (turn !== token.current) {
      media.getTracks().forEach((t) => t.stop());
      return;
    }
    let s: Session;
    try {
      const mime = [
        "audio/webm;codecs=opus",
        "audio/ogg;codecs=opus",
        "audio/mp4",
      ].find((t) => MediaRecorder.isTypeSupported(t));
      const rec = new MediaRecorder(
        media,
        mime ? { mimeType: mime } : undefined,
      );
      const context = new AudioContext();
      s = { rec, media, context, frame: 0, timer: null, cancelled: false };
      active.current = s;
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => {
        if (e.data.size) chunks.push(e.data);
      };
      rec.onstop = () => {
        cleanup(s);
        if (!s.cancelled) onComplete(new Blob(chunks, { type: rec.mimeType }));
      };
      rec.onerror = () => {
        s.cancelled = true;
        cleanup(s);
        onComplete(new Blob());
      };
      rec.start(200);
      const analyser = context.createAnalyser();
      analyser.fftSize = 256;
      context.createMediaStreamSource(media).connect(analyser);
      const values = new Uint8Array(256);
      const started = performance.now();
      let lastSpeech = started;
      let heard = false;
      const sample = () => {
        if (rec.state !== "recording" || active.current !== s) return;
        analyser.getByteTimeDomainData(values);
        const rms = Math.sqrt(
          values.reduce((sum, v) => sum + ((v - 128) / 128) ** 2, 0) /
            values.length,
        );
        onLevel(Math.min(1, rms * 6));
        const now = performance.now();
        if (rms > 0.018) {
          lastSpeech = now;
          heard = true;
        }
        if (heard && now - lastSpeech > 1500 && now - started > 1000) {
          stop();
          return;
        }
        if (!heard && now - started > 10000) {
          stop(true);
          onComplete(new Blob());
          return;
        }
        s.frame = requestAnimationFrame(sample);
      };
      sample();
      s.timer = setTimeout(() => {
        if (active.current === s) stop();
      }, 60000);
    } catch (err) {
      media.getTracks().forEach((t) => t.stop());
      throw err;
    }
  }
  useEffect(() => () => stop(true), []);
  return { start, stop };
}
