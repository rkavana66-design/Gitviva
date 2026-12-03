"use client";

import { motion } from "framer-motion";
import type { MouseEvent, ReactNode } from "react";
import { fadeUp } from "@/lib/motion";

interface GlassCardProps {
  children: ReactNode;
  className?: string;
  glow?: boolean;
}

export default function GlassCard({ children, className = "", glow = true }: GlassCardProps) {
  const onMove = (e: MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--mx", `${e.clientX - rect.left}px`);
    e.currentTarget.style.setProperty("--my", `${e.clientY - rect.top}px`);
  };
  return (
    <motion.div
      variants={fadeUp}
      onMouseMove={glow ? onMove : undefined}
      className={`group relative overflow-hidden rounded-2xl border border-white/10 bg-zinc-900/60 backdrop-blur-xl transition-colors duration-300 hover:border-emerald-400/30 ${className}`}
    >
      {glow && (
        <div
          aria-hidden
          className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-300 group-hover:opacity-100"
          style={{ background: "radial-gradient(260px circle at var(--mx, 50%) var(--my, 50%), rgba(52,211,153,0.14), transparent 70%)" }}
        />
      )}
      <div className="relative">{children}</div>
    </motion.div>
  );
}
