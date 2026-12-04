import React, { useRef, useState } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion';

export type SpatialCardVariant = 'default' | 'cyan' | 'emerald' | 'amber';

interface SpatialCard3DProps {
  children: React.ReactNode;
  className?: string;
  rank?: number;
  variant?: SpatialCardVariant;
  disableTilt?: boolean;
}

export function SpatialCard3D({
  children,
  className = '',
  rank,
  variant = 'default',
  disableTilt = false,
}: SpatialCard3DProps) {
  const cardRef = useRef<HTMLDivElement | null>(null);
  const [spotlight, setSpotlight] = useState({ x: 50, y: 50, active: false });

  const mouseX = useMotionValue(0);
  const mouseY = useMotionValue(0);

  const smoothX = useSpring(mouseX, { stiffness: 220, damping: 24, mass: 0.6 });
  const smoothY = useSpring(mouseY, { stiffness: 220, damping: 24, mass: 0.6 });

  const rotateX = useTransform(smoothY, [-0.5, 0.5], [4.5, -4.5]);
  const rotateY = useTransform(smoothX, [-0.5, 0.5], [-4.5, 4.5]);

  const canTilt =
    !disableTilt &&
    typeof window !== 'undefined' &&
    window.matchMedia?.('(pointer: fine)').matches &&
    !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const el = cardRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;

    setSpotlight({
      x: Math.round(px * 100),
      y: Math.round(py * 100),
      active: true,
    });

    if (canTilt) {
      mouseX.set(px - 0.5);
      mouseY.set(py - 0.5);
    }
  }

  function handlePointerLeave() {
    setSpotlight((prev) => ({ ...prev, active: false }));
    mouseX.set(0);
    mouseY.set(0);
  }

  const borderClass =
    rank === 1
      ? 'border-amber-400/50 shadow-[0_0_28px_rgba(251,191,36,0.12),inset_0_1px_0_rgba(255,255,255,0.12)]'
      : rank === 2
      ? 'border-slate-300/40 shadow-[0_0_22px_rgba(203,213,225,0.08),inset_0_1px_0_rgba(255,255,255,0.1)]'
      : rank === 3
      ? 'border-orange-400/40 shadow-[0_0_20px_rgba(251,146,60,0.08),inset_0_1px_0_rgba(255,255,255,0.08)]'
      : variant === 'cyan'
      ? 'border-[#06B6D4]/30 shadow-[0_0_24px_rgba(6,182,212,0.08)]'
      : variant === 'emerald'
      ? 'border-[#10B981]/30 shadow-[0_0_24px_rgba(16,185,129,0.08)]'
      : variant === 'amber'
      ? 'border-[#F59E0B]/30'
      : 'border-white/10 hover:border-white/20';

  const spotlightTint =
    rank === 1
      ? 'rgba(251, 191, 36, 0.12)'
      : variant === 'emerald'
      ? 'rgba(16, 185, 129, 0.13)'
      : 'rgba(6, 182, 212, 0.14)';

  return (
    <motion.div
      ref={cardRef}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      style={{
        perspective: 1000,
        rotateX: canTilt ? rotateX : 0,
        rotateY: canTilt ? rotateY : 0,
        transformStyle: 'preserve-3d',
      }}
      className={`relative isolate rounded-xl bg-[#121216]/85 backdrop-blur-xl border transition-colors overflow-hidden ${borderClass} ${className}`}
    >
      {/* Dynamic Cursor Radial Spotlight */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 rounded-[inherit] transition-opacity duration-300"
        style={{
          opacity: spotlight.active ? 1 : 0,
          background: `radial-gradient(380px circle at ${spotlight.x}% ${spotlight.y}%, ${spotlightTint}, transparent 70%)`,
        }}
      />
      {children}
    </motion.div>
  );
}
