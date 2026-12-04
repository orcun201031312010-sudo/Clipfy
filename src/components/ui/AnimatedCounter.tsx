import React, { useEffect, useState } from 'react';
import { animate, useMotionValue } from 'framer-motion';
import { formatCompactNumber } from '../../lib/spatialHelpers';

interface AnimatedCounterProps {
  value: number;
  format?: 'compact' | 'currency' | 'percent' | 'integer';
  decimals?: number;
  prefix?: string;
  suffix?: string;
  className?: string;
}

export function AnimatedCounter({
  value,
  format = 'integer',
  decimals = 2,
  prefix = '',
  suffix = '',
  className = '',
}: AnimatedCounterProps) {
  const safeTarget = Number.isFinite(value) ? value : 0;
  const motionVal = useMotionValue(safeTarget);
  const [displayValue, setDisplayValue] = useState(safeTarget);

  useEffect(() => {
    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (prefersReduced) {
      motionVal.set(safeTarget);
      setDisplayValue(safeTarget);
      return;
    }

    const controls = animate(motionVal, safeTarget, {
      duration: 0.75,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => {
        setDisplayValue(latest);
      },
    });
    return () => controls.stop();
  }, [safeTarget, motionVal]);

  let formatted = '';
  if (format === 'compact') {
    formatted = formatCompactNumber(displayValue);
  } else if (format === 'currency') {
    formatted = `$${displayValue.toFixed(decimals)}`;
  } else if (format === 'percent') {
    formatted = `${displayValue.toFixed(1)}%`;
  } else {
    formatted = Math.round(displayValue).toLocaleString();
  }

  return (
    <span className={`font-mono-num tabular-nums ${className}`}>
      {prefix}
      {formatted}
      {suffix}
    </span>
  );
}
