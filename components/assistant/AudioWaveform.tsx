"use client";
export function AudioWaveform({
  level,
  active,
}: {
  level: number;
  active: boolean;
}) {
  return (
    <div className={"waveform " + (active ? "active" : "")} aria-hidden="true">
      {Array.from({ length: 47 }, (_, i) => (
        <i
          key={i}
          style={{
            height: `${2 + (active ? level : 0) * 28 * (0.3 + Math.abs(Math.sin(i * 1.47))) * Math.sin(((i + 1) / 48) * Math.PI)}px`,
            opacity: active ? 0.45 + level * 0.5 : 0.2,
          }}
        />
      ))}
    </div>
  );
}
