import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  DollarSign,
  Download,
  Eye,
  Film,
  Loader2,
  RefreshCw,
  XCircle,
} from 'lucide-react';
import type { Campaign, RemixJob } from '../../shared/types';
import { api } from '../lib/api';
import { PhoneMockup3D } from './3d/PhoneMockup3D';
import { RenderPipeline3D } from './ui/RenderPipeline3D';
import { SpatialCard3D } from './ui/SpatialCard3D';
import { useToast } from './ui/ToastStack';

interface MyClipsTabProps {
  jobs: RemixJob[];
  campaigns?: Campaign[];
  onGoToTracker?: () => void;
  onJobRetried?: (job: RemixJob) => void;
}

export function MyClipsTab({
  jobs,
  campaigns = [],
  onGoToTracker,
  onJobRetried,
}: MyClipsTabProps) {
  const { pushToast } = useToast();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [trackingJobId, setTrackingJobId] = useState<string | null>(null);
  const [postUrlInput, setPostUrlInput] = useState('');
  const [loggingClip, setLoggingClip] = useState(false);
  const [retryingId, setRetryingId] = useState<string | null>(null);
  const [showPreviewMap, setShowPreviewMap] = useState<Record<string, boolean>>({});

  function copyCaption(text: string, id: string) {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedId(id);
    pushToast({
      kind: 'success',
      title: 'Verified Caption Copied',
      detail: 'Ready to paste directly into TikTok, Reels, or Shorts.',
    });
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1600);
  }

  async function handleRetryJob(job: RemixJob) {
    setRetryingId(job.id);
    try {
      const res = await api.startRemix({
        campaignId: job.campaignId,
        sourceVideoUrl: job.resolvedMp4Url || 'https://assets.mixkit.co/videos/preview/mixkit-digital-animation-of-screens-and-code-31940-large.mp4',
        directMp4Url: job.resolvedMp4Url,
        aspectRatio: job.aspectRatio || '9:16',
        captionStyle: job.captionStyle || 'bold_hormozi',
      });
      if (res?.job) {
        onJobRetried?.(res.job);
        pushToast({
          kind: 'success',
          title: 'Remix Job Retried',
          detail: 'New rendering pipeline started successfully.',
        });
      }
    } catch (err) {
      pushToast({
        kind: 'error',
        title: 'Retry Failed',
        detail: err instanceof Error ? err.message : 'Unable to restart job.',
      });
    } finally {
      setRetryingId(null);
    }
  }

  async function handleSubmitTrackerLog(e: React.FormEvent, job: RemixJob) {
    e.preventDefault();
    if (!postUrlInput.trim()) return;
    setLoggingClip(true);
    try {
      await api.addTrackerClip({
        campaignId: job.campaignId,
        postUrl: postUrlInput.trim(),
      });
      pushToast({
        kind: 'success',
        title: 'Clip Logged to Earnings Tracker',
        detail: `${job.campaignTitle} added with live CPM view tracking.`,
      });
      setPostUrlInput('');
      setTrackingJobId(null);
      onGoToTracker?.();
    } catch (err) {
      pushToast({
        kind: 'error',
        title: 'Unable to Log Clip',
        detail: err instanceof Error ? err.message : 'Check post URL format.',
      });
    } finally {
      setLoggingClip(false);
    }
  }

  if (jobs.length === 0) {
    return (
      <SpatialCard3D className="p-8 text-center space-y-2">
        <Film className="w-6 h-6 text-[#71717A] mx-auto" />
        <p className="text-xs text-[#71717A]">
          No remixed clips yet
        </p>
      </SpatialCard3D>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {jobs.map((job) => {
        const isDone = job.status === 'completed';
        const isFailed = job.status === 'failed';
        const isRunning = !isDone && !isFailed;
        const previewUrl = job.outputMp4Url || job.resolvedMp4Url;
        const showPreview = Boolean(showPreviewMap[job.id]);
        const matchedCampaign =
          campaigns.find((c) => c.id === job.campaignId) ||
          ({
            id: job.campaignId,
            title: job.campaignTitle,
            rules: {
              aiBanned: false,
              aiBanReasons: [],
              mandatoryHashtags: [],
              requiredPhrases: [],
              requiredBioUrls: [],
              contentRules: [],
              prohibitedContent: [],
              otherRequirements: [],
            },
          } as unknown as Campaign);

        return (
          <SpatialCard3D
            key={job.id}
            variant={isDone ? 'emerald' : isFailed ? 'amber' : isRunning ? 'cyan' : 'default'}
            className="p-5 space-y-4 flex flex-col justify-between"
          >
            <div className="space-y-4">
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
                      ? 'text-[#F59E0B]'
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
                <RenderPipeline3D
                  mode="remix"
                  progress={job.progress}
                  jobStatus={job.status}
                  stageMessage={job.stageMessage}
                  compact
                />
              )}

              {isDone && previewUrl && (
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <button
                      type="button"
                      onClick={() =>
                        setShowPreviewMap((prev) => ({
                          ...prev,
                          [job.id]: !prev[job.id],
                        }))
                      }
                      className="text-xs text-[#06B6D4] hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      {showPreview ? 'Hide 3D Feed Preview' : 'Show 3D Feed Preview'}
                    </button>
                  </div>
                  {showPreview && (
                    <div className="pt-1">
                      <PhoneMockup3D
                        campaign={matchedCampaign}
                        caption={job.generatedCaption}
                        videoUrl={previewUrl}
                        idPrefix={`clip-${job.id}`}
                      />
                    </div>
                  )}
                </div>
              )}

              {isFailed && (
                <div className="space-y-2">
                  {job.errorMessage && (
                    <div className="p-3 rounded-lg bg-[#F43F5E]/10 border border-[#F43F5E]/30 text-xs text-[#F43F5E]">
                      {job.errorMessage}
                    </div>
                  )}
                  <button
                    type="button"
                    disabled={retryingId === job.id}
                    onClick={() => handleRetryJob(job)}
                    className="px-3.5 py-2 rounded-lg bg-[#06B6D4] hover:bg-[#0891B2] disabled:opacity-50 text-[#09090B] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    {retryingId === job.id ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <RefreshCw className="w-3.5 h-3.5" />
                    )}
                    {retryingId === job.id ? 'Retrying Remix...' : 'Retry Remix'}
                  </button>
                </div>
              )}

              <div className="p-3 rounded-lg bg-[#09090B]/90 border border-white/10 space-y-1">
                <div className="flex items-center justify-between text-[11px] text-[#71717A]">
                  <span>Rule-Verified Caption</span>
                  <span
                    className={
                      job.captionCompliant ? 'text-[#10B981]' : 'text-[#F59E0B]'
                    }
                  >
                    {job.captionCompliant ? 'Compliant' : 'Review Tags'}
                  </span>
                </div>
                <p className="text-xs text-[#FAFAFA] break-words">
                  {job.generatedCaption}
                </p>
              </div>
            </div>

            <div className="space-y-3 pt-2 border-t border-white/10">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => copyCaption(job.generatedCaption, job.id)}
                  className="flex-1 py-2 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-medium text-[#FAFAFA] flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
                >
                  {copiedId === job.id ? (
                    <Check className="w-3.5 h-3.5 text-[#10B981]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-[#06B6D4]" />
                  )}
                  {copiedId === job.id ? 'Copied Caption' : 'Copy Verified Caption'}
                </button>

                {isDone && previewUrl && (
                  <a
                    href={previewUrl}
                    download
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-shimmer flex-1 py-2 px-3 rounded-lg bg-[#06B6D4] hover:bg-[#0891B2] text-[#09090B] text-xs font-semibold flex items-center justify-center gap-1.5 whitespace-nowrap"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Download MP4
                  </a>
                )}

                {isDone && (
                  <button
                    type="button"
                    onClick={() => {
                      setTrackingJobId((prev) =>
                        prev === job.id ? null : job.id
                      );
                      setPostUrlInput('');
                    }}
                    className="py-2 px-3 rounded-lg bg-[#10B981]/15 hover:bg-[#10B981]/25 border border-[#10B981]/30 text-xs font-semibold text-[#10B981] flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <DollarSign className="w-3.5 h-3.5" />
                    Log to Earnings Tracker
                  </button>
                )}

                {job.crayoEditUrl && (
                  <a
                    href={job.crayoEditUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="py-2 px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/10 text-xs font-medium text-[#A1A1AA] hover:text-[#FAFAFA]"
                  >
                    Open in Crayo
                  </a>
                )}
              </div>

              {trackingJobId === job.id && (
                <form
                  onSubmit={(e) => handleSubmitTrackerLog(e, job)}
                  className="p-3 rounded-lg bg-[#09090B]/95 border border-[#10B981]/30 flex flex-col sm:flex-row gap-2"
                >
                  <input
                    type="url"
                    required
                    value={postUrlInput}
                    onChange={(e) => setPostUrlInput(e.target.value)}
                    placeholder="Paste your published TikTok / Reels / Shorts URL..."
                    className="flex-1 px-3 py-1.5 rounded-md bg-[#121216] border border-white/10 text-xs text-[#FAFAFA] focus:border-[#10B981] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={loggingClip}
                    className="px-3.5 py-1.5 rounded-md bg-[#10B981] hover:bg-[#059669] disabled:opacity-50 text-[#09090B] text-xs font-semibold whitespace-nowrap cursor-pointer"
                  >
                    {loggingClip ? 'Logging...' : 'Save Post'}
                  </button>
                </form>
              )}
            </div>
          </SpatialCard3D>
        );
      })}
    </div>
  );
}
