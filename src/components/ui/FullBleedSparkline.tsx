import React, { useRef, useState, useMemo } from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'framer-motion';

interface FullBleedSparklineProps {
  id: string;
  values: number[];
  color: string;
}

export function buildSmoothSparklinePath(
  values: number[],
  width = 300,
  height = 90
): { path: string; areaPath: string; points: { x: number; y: number; val: number }[] } {
  const safeValues =
    values.length >= 2
      ? values
      : values.length === 1
      ? [Math.max(0, values[0] * 0.45), Math.max(0, values[0] * 0.72), values[0]]
      : [12, 18, 15, 24, 22, 30];

  const min = Math.min(...safeValues);
  const max = Math.max(...safeValues);
  const span = max - min || 1;
  const padY = 10;
  const usableH = Math.max(10, height - padY * 2);

  const points = safeValues.map((val, idx) => {
    const x =
      safeValues.length === 1
        ? width / 2
        : (idx / (safeValues.length - 1)) * width;
    const normalized = (val - min) / span;
    const y = height - padY - normalized * usableH;
    return { x: Number(x.toFixed(1)), y: Number(y.toFixed(1)), val };
  });

  let path = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[Math.max(0, i - 1)];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[Math.min(points.length - 1, i + 2)];

    const cp1x = p1.x + (p2.x - p0.x) * 0.22;
    const cp1y = p1.y + (p2.y - p0.y) * 0.22;
    const cp2x = p2.x - (p3.x - p1.x) * 0.22;
    const cp2y = p2.y - (p3.y - p1.y) * 0.22;

    path += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x} ${p2.y}`;
  }

  const last = points[points.length - 1];
  const first = points[0];
  const areaPath = `${path} L ${last.x} ${height} L ${first.x} ${height} Z`;

  return { path, areaPath, points };
}

export function FullBleedSparkline({ id, values, color }: FullBleedSparklineProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [isHovered, setIsHovered] = useState(false);

  const mouseX = useMotionValue(0.5);
  const springX = useSpring(mouseX, { stiffness: 280, damping: 28 });
  
  const width = 300;
  const height = 90;

  const { path, areaPath, points } = useMemo(
    () => buildSmoothSparklinePath(values, width, height),
    [values, width, height]
  );

  const cursorSvgX = useTransform(springX, [0, 1], [0, width]);
  
  const cursorSvgY = useTransform(springX, (val) => {
    const clampedVal = Math.max(0, Math.min(1, val));
    const targetX = clampedVal * width;
    for (let i = 0; i < points.length - 1; i++) {
      const p1 = points[i];
      const p2 = points[i + 1];
      if (targetX >= p1.x && targetX <= p2.x) {
        const ratio = (targetX - p1.x) / (p2.x - p1.x || 1);
        return p1.y + ratio * (p2.y - p1.y);
      }
    }
    return points[points.length - 1]?.y || height / 2;
  });

  const scaleYSpring = useSpring(isHovered ? 1.22 : 1, { stiffness: 220, damping: 22 });
  const shiftXSpring = useSpring(isHovered ? 6 : 0, { stiffness: 200, damping: 20 });

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    const px = (e.clientX - rect.left) / rect.width;
    mouseX.set(Math.max(0, Math.min(1, px)));
  }

  function handlePointerEnter() {
    setIsHovered(true);
  }

  function handlePointerLeave() {
    setIsHovered(false);
    mouseX.set(0.5);
  }

  return (
    <div
      ref={containerRef}
      onPointerMove={handlePointerMove}
      onPointerEnter={handlePointerEnter}
      onPointerLeave={handlePointerLeave}
      className="absolute inset-x-0 bottom-0 z-0 h-[68%] w-full pointer-events-auto overflow-hidden rounded-b-xl"
    >
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className="w-full h-full overflow-visible"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`grad-full-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.4" />
            <stop offset="60%" stopColor={color} stopOpacity="0.12" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
          <filter id={`glow-${id}`} x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3.5" result="blur" />
            <feComposite in="SourceGraphic" in2="blur" operator="over" />
          </filter>
        </defs>

        <motion.g
          style={{
            scaleY: scaleYSpring,
            x: shiftXSpring,
            transformOrigin: `bottom center`,
          }}
          animate={{
            y: [0, -2.5, 0],
            scaleY: [1, 1.025, 1],
          }}
          transition={{
            duration: 4,
            repeat: Infinity,
            ease: 'easeInOut',
          }}
        >
          <motion.path
            d={areaPath}
            fill={`url(#grad-full-${id})`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.8 }}
          />

          <motion.path
            d={path}
            fill="none"
            stroke={color}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0, opacity: 0 } as any}
            animate={{ pathLength: 1, opacity: 0.85 } as any}
            transition={{ duration: 1.1, ease: 'easeOut' }}
          />

          <motion.path
            d={path}
            fill="none"
            stroke={color}
            strokeWidth="2.75"
            strokeLinecap="round"
            filter={`url(#glow-${id})`}
            initial={{ pathLength: 0.25, strokeDasharray: '30 240', strokeDashoffset: 0 } as any}
            animate={{ strokeDashoffset: -270 }}
            transition={{ duration: 3.2, repeat: Infinity, ease: 'linear' }}
          />
        </motion.g>

        {isHovered && (
          <g>
            <motion.line
              x1={cursorSvgX}
              x2={cursorSvgX}
              y1={0}
              y2={height}
              stroke={color}
              strokeWidth="1.25"
              strokeDasharray="3 3"
              initial={{ opacity: 0 }}
              animate={{ opacity: 0.7 }}
              exit={{ opacity: 0 }}
            />

            <motion.circle
              cx={cursorSvgX}
              cy={cursorSvgY}
              r={9}
              fill={color}
              initial={{ opacity: 0, scale: 0.5 }}
              animate={{ opacity: [0.3, 0.7, 0.3], scale: [1, 1.4, 1] }}
              transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut' }}
            />

            <motion.circle
              cx={cursorSvgX}
              cy={cursorSvgY}
              r={4.5}
              fill="#FFFFFF"
              stroke={color}
              strokeWidth={2.5}
              filter={`url(#glow-${id})`}
              initial={{ scale: 0 }}
              animate={{ scale: 1 }}
              transition={{ type: 'spring', stiffness: 400, damping: 25 }}
            />
          </g>
        )}
      </svg>
    </div>
  );
}
