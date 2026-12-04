import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Download,
  Film,
  Loader2,
  XCircle,
} from 'lucide-react';
import type { RemixJob } from '../../shared/types';

interface MyClipsTabProps {
  jobs: RemixJob[];
}

export function MyClipsTab({ jobs }: MyClipsTabProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  function copyCaption(text: string, id: string) {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1600);
  }

  if (jobs.length === 0) {
    return (
      <div className="bg-[#121216] border border-[#27272A] rounded-xl p-10 text-center space-y-2">
        <Film className="w-8 h-8 text-[#71717A] mx-auto" />
        <h3 className="text-sm font-semibold text-[#FAFAFA]">
          No Remixed Clips Yet
        </h3>
        <p className="text-xs text-[#71717A] max-w-md mx-auto">
          Select Remix in Crayo on any competitor video in Top Videos, or upload a local .mp4 in Crayo AI Studio.
        </p>
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
      {jobs.map((job) => {
        const isDone = job.status === 'completed';
        const isFailed = job.status === 'failed';
        const isRunning = !isDone && !isFailed;
        const previewUrl = job.outputMp4Url || job.resolvedMp4Url;

        return (
          <div
            key={job.id}
            className="bg-[#121216] border border-[#27272A] rounded-xl p-5 space-y-4 flex flex-col justify-between"
          >
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-sm font-semibold text-[#FAFAFA] truncate">
                    {job.campaignTitle}
                  </div>
                  <div className="text-xs text-[#71717A] font-mono-num">
                    {new Date(job.createdAt).toLocaleString()}
                  </div>
                </div>
                <span
                  className={`text-xs font-medium whitespace-nowrap flex items-center gap-1 ${
                    isDone
                      ? 'text-[#10B981]'
                      : isFailed
                      ? 'text-[#F43F5E]'
                      : 'text-[#06B6D4]'
                  }`}
                >
                  {isDone && <CheckCircle2 className="w-3.5 h-3.5" />}
                  {isFailed && <XCircle className="w-3.5 h-3.5" />}
                  {isRunning && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  {isDone
                    ? 'Completed'
                    : isFailed
                    ? 'Failed (Refunded)'
                    : `${job.status} (${job.progress}%)`}
                </span>
              </div>

              {isRunning && (
                <div className="space-y-1.5">
                  <div className="w-full h-1.5 bg-[#09090B] rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#06B6D4] transition-all duration-300"
                      style={{ width: `${job.progress}%` }}
                    />
                  </div>
                  {job.stageMessage && (
                    <div className="text-[11px] text-[#A1A1AA]">
                      {job.stageMessage}
                    </div>
                  )}
                </div>
              )}

              {isDone && previewUrl && (
                <div className="rounded-lg overflow-hidden bg-[#09090B] border border-[#27272A]">
                  <video
                    src={previewUrl}
                    controls
                    preload="metadata"
                    className="w-full max-h-56 object-contain bg-black"
                  />
                </div>
              )}

              {isFailed && job.errorMessage && (
                <div className="p-3 rounded-lg bg-[#F43F5E]/10 border border-[#F43F5E]/30 text-xs text-[#F43F5E]">
                  {job.errorMessage}
                </div>
              )}

              <div className="p-3 rounded-lg bg-[#09090B] border border-[#27272A] space-y-1">
                <div className="flex items-center justify-between text-[11px] text-[#71717A]">
                  <span>Rule-Verified Caption</span>
                  <span className={job.captionCompliant ? 'text-[#10B981]' : 'text-[#F59E0B]'}>
                    {job.captionCompliant ? 'Compliant' : 'Review Tags'}
                  </span>
                </div>
                <p className="text-xs text-[#FAFAFA] break-words">
                  {job.generatedCaption}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#27272A]">
              <button
                type="button"
                onClick={() => copyCaption(job.generatedCaption, job.id)}
                className="flex-1 py-2 px-3 rounded-lg bg-[#18181B] hover:bg-[#27272A] border border-[#27272A] text-xs font-medium text-[#FAFAFA] flex items-center justify-center gap-1.5 cursor-pointer"
              >
                {copiedId === job.id ? (
                  <Check className="w-3.5 h-3.5 text-[#10B981]" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-[#06B6D4]" />
                )}
                {copiedId === job.id ? 'Copied Caption' : 'Copy Caption'}
              </button>

              {job.crayoEditUrl && (
                <a
                  href={job.crayoEditUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="py-2 px-3 rounded-lg bg-[#18181B] hover:bg-[#27272A] border border-[#27272A] text-xs font-medium text-[#A1A1AA] hover:text-[#FAFAFA]"
                >
                  Open in Crayo
                </a>
              )}

              {isDone && previewUrl && (
                <a
                  href={previewUrl}
                  download
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex-1 py-2 px-3 rounded-lg bg-[#06B6D4] hover:bg-[#0891B2] text-[#09090B] text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download MP4
                </a>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
