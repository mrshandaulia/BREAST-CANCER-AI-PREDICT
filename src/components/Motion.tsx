import React, { useEffect, useRef, useState } from "react";

interface CountUpProps {
  value: number;
  duration?: number;
  decimals?: number;
  format?: (value: number) => string;
}

// Menganimasikan angka dari nilai sebelumnya ke nilai baru (tampilan saja).
export function CountUp({ value, duration = 1100, decimals, format }: CountUpProps) {
  const places = decimals ?? (String(value).split(".")[1]?.length ?? 0);
  const [display, setDisplay] = useState(0);
  const fromRef = useRef(0);

  useEffect(() => {
    const from = fromRef.current;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || from === value) {
      fromRef.current = value;
      setDisplay(value);
      return;
    }
    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min((now - start) / duration, 1);
      const eased = 1 - Math.pow(1 - progress, 4);
      const current = from + (value - from) * eased;
      fromRef.current = current;
      setDisplay(current);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [value, duration]);

  const rounded = Number(display.toFixed(places));
  return <>{format ? format(rounded) : rounded.toFixed(places)}</>;
}

interface ConfidenceRingProps {
  value: number;
  size?: number;
  children?: React.ReactNode;
}

// Cincin progres untuk skor model; angka di tengah tetap diberikan oleh pemanggil.
export function ConfidenceRing({ value, size = 92, children }: ConfidenceRingProps) {
  const stroke = 7;
  const radius = (size - stroke) / 2;
  const length = 2 * Math.PI * radius;
  const offset = length * (1 - Math.min(Math.max(value, 0), 100) / 100);

  return (
    <div className="confidence-ring relative inline-grid place-items-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="currentColor" strokeOpacity={0.15} strokeWidth={stroke} />
        <circle
          className="progress"
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={length}
          strokeDashoffset={offset}
          style={{ "--ring-length": length } as React.CSSProperties}
        />
      </svg>
      <div className="absolute inset-0 grid place-items-center text-center">{children}</div>
    </div>
  );
}
