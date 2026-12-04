import React from 'react';
import { motion } from 'framer-motion';
import { Check, Cpu } from 'lucide-react';
import { derivePipelineStages } from '../../lib/spatialHelpers';

interface RenderPipeline3DProps {
  mode: 'extract' | 'remix';
  progress?: number;
  jobStatus?: string;
  stageMessage?: string;
  compact?: boolean;
}

export function RenderPipeline3D({
  mode,
  progress = 0,
  jobStatus,
  stageMessage,
  compact = false,
}: RenderPipeline3DProps) {
  const stages = derivePipelineStages({ mode, progress, jobStatus });
  const isCompleted = stages.every((s) => s.status === 'done');

  return (
    <div
      className={`relative overflow-hidden rounded-xl bg-[#09090B]/90 border ${
        isCompleted ? 'border-[#10B981]/40' : 'border-[#06B6D4]/25'
      } ${compact ? 'p-3.5' : 'p-5'} space-y-4`}
    >
      {/* Emerald Shockwave Pulse on Completion */}
      {isCompleted && (
        <motion.div
          aria-hidden="true"
          initial={{ scale: 0.4, opacity: 0.7 }}
          animate={{ scale: 2.2, opacity: 0 }}
          transition={{ duration: 0.9, ease: 'easeOut' }}
          className="pointer-events-none absolute inset-0 m-auto w-32 h-32 rounded-full bg-[#10B981]/25"
        />
      )}

      <div className="flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 font-semibold text-[#FAFAFA]">
          <Cpu
            className={`w-4 h-4 ${
              isCompleted ? 'text-[#10B981]' : 'text-[#06B6D4]'
            }`}
          />
          <span>
            {mode === 'extract'
              ? '3D Intelligence Extraction Pipeline'
              : 'Crayo 9:16 Cloud Render Pipeline'}
          </span>
        </div>
        <span className="font-mono-num text-[11px] text-[#06B6D4]">
          {isCompleted ? '100% READY' : `${Math.round(progress)}%`}
        </span>
      </div>

      {/* Isometric 5-Stage Depth Track */}
      <div
        className="grid grid-cols-5 gap-2"
        style={{ perspective: 900 }}
      >
        {stages.map((stage, idx) => {
          const isDone = stage.status === 'done';
          const isActive = stage.status === 'active';

          return (
            <motion.div
              key={stage.id}
              initial={{ opacity: 0.6, y: 4 }}
              animate={{
                opacity: 1,
                y: isActive ? -3 : 0,
                rotateX: 12,
              }}
              transition={{ duration: 0.35, delay: idx * 0.05 }}
              className={`relative rounded-lg border px-2 py-2.5 flex flex-col items-center text-center gap-1.5 transition-colors ${
                isDone
                  ? 'bg-[#10B981]/12 border-[#10B981]/40 text-[#10B981]'
                  : isActive
                  ? 'bg-[#06B6D4]/15 border-[#06B6D4]/60 text-[#FAFAFA] shadow-[0_0_20px_rgba(6,182,212,0.22)]'
                  : 'bg-[#121216]/70 border-white/10 text-[#71717A]'
              }`}
            >
              <div
                className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-mono-num font-bold ${
                  isDone
                    ? 'bg-[#10B981] text-[#09090B]'
                    : isActive
                    ? 'bg-[#06B6D4] text-[#09090B]'
                    : 'bg-[#18181B] text-[#71717A]'
                }`}
              >
                {isDone ? <Check className="w-3 h-3" /> : idx + 1}
              </div>

              <span className="text-[10px] font-medium leading-tight">
                {compact ? stage.shortLabel : stage.label}
              </span>

              {isActive && (
                <motion.div
                  layoutId="pipeline-active-beam"
                  className="absolute bottom-0 left-1 right-1 h-0.5 rounded-full bg-[#06B6D4]"
                />
              )}
            </motion.div>
          );
        })}
      </div>

      {stageMessage && (
        <div className="text-[11px] text-[#A1A1AA] font-mono-num truncate">
          {stageMessage}
        </div>
      )}
    </div>
  );
}
