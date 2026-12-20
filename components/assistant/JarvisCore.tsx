"use client";
import { useEffect, useRef } from "react";
import type { AssistantState } from "@/lib/types";
export function JarvisCore({
  state,
  level,
  reducedMotion,
}: {
  state: AssistantState;
  level: number;
  reducedMotion: boolean;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const values = useRef({ state, level, reducedMotion });
  values.current = { state, level, reducedMotion };
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const ctx = el.getContext("2d");
    if (!ctx) return;
    let frame = 0;
    let last = 0;
    let angle = 0;
    let w = 0;
    let h = 0;
    const points = Array.from({ length: 1200 }, (_, i) => {
      const y = 1 - (i / 1199) * 2;
      const r = Math.sqrt(1 - y * y);
      const theta = i * 2.399963;
      return {
        x: Math.cos(theta) * r,
        y,
        z: Math.sin(theta) * r,
        size: 0.45 + (i % 7) / 12,
      };
    });
    const resize = () => {
      const box = el.getBoundingClientRect();
      const dpr = Math.min(devicePixelRatio || 1, 2);
      w = box.width;
      h = box.height;
      el.width = w * dpr;
      el.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    resize();
    const draw = (time: number) => {
      frame = requestAnimationFrame(draw);
      if (document.hidden || time - last < 32) return;
      last = time;
      const { state, level, reducedMotion } = values.current;
      const still =
        reducedMotion || matchMedia("(prefers-reduced-motion: reduce)").matches;
      angle += still
        ? 0
        : state === "THINKING"
          ? 0.008
          : state === "TRANSCRIBING"
            ? 0.004
            : 0.0018;
      const cx = w / 2,
        cy = h / 2,
        r = Math.min(w, h) * 0.235;
      ctx.clearRect(0, 0, w, h);
      const energy =
        state === "LISTENING" || state === "SPEAKING"
          ? level
          : state === "EXECUTING"
            ? still
              ? 0.1
              : (Math.sin(time * 0.008) + 1) * 0.1
            : 0;
      const scale =
        1 + energy * 0.06 + (still ? 0 : Math.sin(time * 0.0008) * 0.012);
      const amber = state === "ERROR";
      const offline = state === "OFFLINE";
      const color = amber ? "231,172,91" : "90,206,241";
      ctx.globalAlpha = offline ? 0.3 : state === "INITIALIZING" ? 0.2 : 1;
      const halo = ctx.createRadialGradient(cx, cy, r * 0.3, cx, cy, r * 1.9);
      halo.addColorStop(0, `rgba(${color},.035)`);
      halo.addColorStop(0.5, `rgba(${color},.05)`);
      halo.addColorStop(1, `rgba(${color},0)`);
      ctx.fillStyle = halo;
      ctx.fillRect(0, 0, w, h);
      // Projected orbital planes, with interrupted arcs and moving satellites.
      for (let j = 0; j < 5; j++) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(
          [-0.34, 0.3, -0.9, 0.75, 0][j] +
            (still ? 0 : angle * (j % 2 ? 1 : -1) * 0.13),
        );
        ctx.strokeStyle = `rgba(${color},${j === 4 ? 0.09 : 0.16})`;
        ctx.lineWidth = j === 4 ? 0.6 : 0.7;
        ctx.beginPath();
        ctx.ellipse(
          0,
          0,
          r * (1.3 + j * 0.16),
          r * (0.42 + j * 0.13),
          0,
          0.12,
          Math.PI * 1.94,
        );
        ctx.stroke();
        const a = angle * (j + 1) * 0.25 + j;
        ctx.fillStyle = `rgba(${color},.8)`;
        ctx.beginPath();
        ctx.arc(
          Math.cos(a) * r * (1.3 + j * 0.16),
          Math.sin(a) * r * (0.42 + j * 0.13),
          j % 2 ? 1.8 : 1.2,
          0,
          Math.PI * 2,
        );
        ctx.fill();
        ctx.restore();
      }
      if (state === "TRANSCRIBING") {
        ctx.strokeStyle = `rgba(${color},.45)`;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(cx, cy, r * 1.2, angle * 8, angle * 8 + 1.2);
        ctx.stroke();
      }
      const projected = points
        .map((p) => {
          const x = p.x * Math.cos(angle) - p.z * Math.sin(angle);
          const z = p.x * Math.sin(angle) + p.z * Math.cos(angle);
          return { x, y: p.y, z, size: p.size };
        })
        .sort((a, b) => a.z - b.z);
      for (const p of projected) {
        const depth = (p.z + 1) / 2;
        const sx = cx + p.x * r * scale,
          sy = cy + p.y * r * scale;
        ctx.fillStyle = `rgba(${color},${0.08 + depth * 0.7 + energy * 0.15})`;
        ctx.beginPath();
        ctx.arc(
          sx,
          sy,
          p.size * (0.55 + depth * 0.6) * (1 + energy * 0.7),
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }
      // Latitude contours convey the sphere without a solid surface.
      for (let j = -3; j <= 3; j++) {
        const y = j * 0.23;
        const rr = Math.sqrt(1 - y * y) * r;
        ctx.strokeStyle = `rgba(${color},.045)`;
        ctx.beginPath();
        ctx.ellipse(cx, cy + y * r, rr, rr * 0.13, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.strokeStyle = `rgba(${color},.2)`;
      ctx.lineWidth = 0.6;
      ctx.beginPath();
      ctx.arc(cx, cy, r * scale, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    };
    frame = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, []);
  return (
    <div className="core-wrap">
      <div className="core-coordinate coord-left">
        NEURAL INTERFACE
        <br />
        <span>J·01 / PERSONAL SYSTEM</span>
      </div>
      <canvas
        ref={canvas}
        aria-label={`JARVIS holographic core: ${state.toLowerCase()}`}
        role="img"
      />
      <div className="core-coordinate coord-right">
        VOICE & INTELLIGENCE
        <br />
        <span>HUMAN AT THE CENTER</span>
      </div>
      <div className="core-bottom">J . A . R . V . I . S .</div>
    </div>
  );
}
