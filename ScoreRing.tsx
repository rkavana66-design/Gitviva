"use client";

import { animate, motion, useMotionValue, useReducedMotion, useTransform } from "framer-motion";
import { useEffect, useId } from "react";

interface ScoreRingProps {
  value: number;
  max?: number;
  size?: number;
  stroke?: number;
  caption?: string;
  delay?: number;
}

function tone(pct: number): [string, string] {
  if (pct >= 70) return ["#34d399", "#22d3ee"];
  if (pct >= 45) return ["#fbbf24", "#34d399"];
  return ["#fb7185", "#fbbf24"];
}

export default function ScoreRing({ value, max = 100, size = 160, stroke = 10, caption, delay = 0.15 }: ScoreRingProps) {
  const reduce = useReducedMotion();
  const gradientId = `ring-${useId().replace(/:/g, "")}`;
  const pct = Math.max(0, Math.min(100, (value / max) * 100));
  const radius = (size - stroke) / 2;
  const center = size / 2;
  const [from, to] = tone(pct);
  const count = useMotionValue(0);
  const display = useTransform(count, (v) => String(Math.round((v / 100) * max)));
  const duration = reduce ? 0 : 1.4;

  useEffect(() => {
    const controls = animate(count, pct, { duration, delay: reduce ? 0 : delay, ease: "easeOut" });
    return () => controls.stop();
  }, [count, pct, duration, delay, reduce]);

  return (
    <div
      className="relative inline-flex items-center justify-center"
      style={{ width: size, height: size }}
      role="img"
      aria-label={`${caption ?? "Score"}: ${Math.round((pct / 100) * max)} out of ${max}`}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ filter: `drop-shadow(0 0 ${size / 18}px ${from}55)` }}>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={from} />
            <stop offset="100%" stopColor={to} />
          </linearGradient>
        </defs>
        <circle cx={center} cy={center} r={radius} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={stroke} />
        <g transform={`rotate(-90 ${center} ${center})`}>
          <motion.circle
            cx={center} cy={center} r={radius} fill="none" stroke={`url(#${gradientId})`}
            strokeWidth={stroke} strokeLinecap="round"
            pathLength={1} strokeDasharray={1}
            initial={{ strokeDashoffset: 1 }} animate={{ strokeDashoffset: 1 - pct / 100 }}
            transition={{ duration, delay: reduce ? 0 : delay, ease: "easeOut" }}
          />
        </g>
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <motion.span className="font-semibold tabular-nums text-white" style={{ fontSize: size * 0.28, lineHeight: 1 }}>
          {display}
        </motion.span>
        {caption && <span className="mt-1 text-zinc-400" style={{ fontSize: Math.max(10, size * 0.08) }}>{caption}</span>}
      </div>
    </div>
  );
}
