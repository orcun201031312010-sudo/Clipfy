import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  CheckCircle2,
  ExternalLink,
  Loader2,
  Plus,
  RefreshCw,
  Wand2,
} from 'lucide-react';
import type { Campaign, CandidateVideo, PublicUser } from '../../shared/types';
import { api } from '../lib/api';
import { AnimatedCounter } from './ui/AnimatedCounter';
import { SpatialCard3D } from './ui/SpatialCard3D';
import { useToast } from './ui/ToastStack';

interface TopVideosTabProps {
  campaign: Campaign;
  user: PublicUser;
  onCampaignUpdated: (campaign: Campaign) => void;
  onOpenRemixModal: (video: CandidateVideo) => void;
}

export function TopVideosTab({
  campaign,
  user,
  onCampaignUpdated,
  onOpenRemixModal,
}: TopVideosTabProps) {
  const { pushToast } = useToast();
  const [manualUrl, setManualUrl] = useState('');
  const [adding, setAdding] = useState(false);
  const [reverifying, setReverifying] = useState(false);
  const [filterTier, setFilterTier] = useState<'all' | 'qualifying' | 'rejected'>('qualifying');
  const [error, setError] = useState<string | null>(null);

  const aiBlockedForUser = campaign.rules.aiBanned && !user.is_admin;

  async function handleAddVideo(e: React.FormEvent) {
    e.preventDefault();
    if (!manualUrl.trim()) return;
    setError(null);
    setAdding(true);
    try {
      const res = await api.addManualVideo(campaign.id, manualUrl.trim());
      onCampaignUpdated(res.campaign);
      setManualUrl('');
      pushToast({
        kind: 'success',
        title: 'Competitor Video Added',
        detail: 'Verified against brief hashtags, date window, and conditional phrases.',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to add video URL.');
    } finally {
      setAdding(false);
    }
  }

  async function handleReverify() {
    setError(null);
    setReverifying(true);
    try {
      const res = await api.reverifyCampaign(campaign.id);
      onCampaignUpdated(res.campaign);
      pushToast({
        kind: 'success',
        title: 'Re-verification Complete (0 Credits)',
        detail: 'All stored candidate captions re-checked against latest brief rules.',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Re-verification failed.');
    } finally {
      setReverifying(false);
    }
  }

  const displayedVideos = campaign.videos.filter((v) => {
    if (filterTier === 'qualifying') return v.verificationTier !== 'rejected';
    if (filterTier === 'rejected') return v.verificationTier === 'rejected';
    return true;
  });

  return (
    <div className="space-y-6">
      {/* 3 Platform Status Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {campaign.platformStats.map((stat) => {
          const statusColor =
            stat.status === 'done'
              ? 'text-[#10B981]'
              : stat.status === 'blocked'
              ? 'text-[#F43F5E]'
              : 'text-[#F59E0B]';

          return (
            <SpatialCard3D key={stat.platform} className="p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#FAFAFA]">
                  {stat.platform}
                </h3>
                <span className={`text-xs font-medium capitalize ${statusColor}`}>
                  {stat.status}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1 border-t border-white/10">
                <div>
                  <div className="text-[11px] text-[#71717A]">Found</div>
                  <div className="text-sm font-mono-num font-semibold text-[#FAFAFA]">
                    <AnimatedCounter value={stat.foundCount} format="integer" />
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#71717A]">Tag / Date</div>
                  <div className="text-sm font-mono-num font-semibold text-[#06B6D4]">
                    <AnimatedCounter value={stat.matchedTagsDateCount} format="integer" />
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#71717A]">Full Brief</div>
                  <div className="text-sm font-mono-num font-semibold text-[#10B981]">
                    <AnimatedCounter value={stat.passedFullBriefCount} format="integer" />
                  </div>
                </div>
              </div>

              {stat.errorMessage && (
                <div className="text-[11px] text-[#F59E0B] bg-[#F59E0B]/10 border border-[#F59E0B]/20 rounded-lg px-2.5 py-1.5 break-words">
                  {stat.errorMessage}
                </div>
              )}
            </SpatialCard3D>
          );
        })}
      </div>

      {/* Add Video URL + Re-verify Bar */}
      <div className="bg-[#121216]/85 backdrop-blur-xl border border-white/10 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center gap-3">
        <form onSubmit={handleAddVideo} className="flex-1 flex flex-col sm:flex-row gap-2.5">
          <label htmlFor="add-video-url" className="sr-only">
            Add Video URL
          </label>
          <input
            id="add-video-url"
            type="url"
            value={manualUrl}
            onChange={(e) => setManualUrl(e.target.value)}
            placeholder="Paste TikTok, YouTube Shorts, or Instagram Reel URL..."
            className="flex-1 px-3.5 py-2 rounded-lg bg-[#09090B]/90 border border-white/10 focus:border-[#06B6D4] focus:outline-none text-sm text-[#FAFAFA]"
          />
          <button
            type="submit"
            disabled={adding || !manualUrl.trim()}
            className="px-4 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-50 border border-white/10 text-sm font-medium text-[#FAFAFA] flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            {adding ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Plus className="w-4 h-4 text-[#06B6D4]" />
            )}
            Add Video URL
          </button>
        </form>

        <button
          type="button"
          onClick={handleReverify}
          disabled={reverifying}
          className="px-4 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-50 border border-white/10 text-sm font-medium text-[#06B6D4] flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${reverifying ? 'animate-spin' : ''}`} />
          Re-verify stored videos (0 credits)
        </button>
      </div>

      {error && (
        <div
          role="alert"
          className="p-3 rounded-lg bg-[#F43F5E]/10 border border-[#F43F5E]/30 text-xs text-[#F43F5E]"
        >
          {error}
        </div>
      )}

      {/* Tier Filter Bar */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-1 p-1 bg-[#121216]/85 border border-white/10 rounded-xl">
          {(
            [
              ['qualifying', 'Verified & Near-Matches'],
              ['all', 'All Candidates'],
              ['rejected', 'Rejected'],
            ] as const
          ).map(([key, label]) => {
            const active = filterTier === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setFilterTier(key)}
                className={`relative px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active ? 'text-[#FAFAFA]' : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="video-tier-pill"
                    transition={{ type: 'spring', stiffness: 400, damping: 30 }}
                    className="absolute inset-0 rounded-lg bg-white/10"
                  />
                )}
                <span className="relative z-10">{label}</span>
              </button>
            );
          })}
        </div>
        <span className="text-xs text-[#71717A] font-mono-num">
          Showing {displayedVideos.length} of {campaign.videos.length} ranked by views
        </span>
      </div>

      {/* Ranked Competitor Cards */}
      {displayedVideos.length === 0 ? (
        <div className="bg-[#121216]/80 border border-white/10 rounded-xl p-8 text-center">
          <p className="text-xs text-[#71717A]">
            No videos in this tier
          </p>
        </div>
      ) : (
        <div className="space-y-3.5">
          {displayedVideos.map((video, index) => {
            const isFull = video.verificationTier === 'full_brief_match';
            const isNear = video.verificationTier === 'tag_date_near_match';
            const rank = index + 1;

            return (
              <motion.div
                key={`${video.id}_${index}`}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.28,
                  delay: Math.min(index * 0.035, 0.25),
                }}
              >
                <SpatialCard3D
                  rank={filterTier !== 'rejected' && rank <= 3 ? rank : undefined}
                  className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5"
                >
                  <div className="space-y-2.5 min-w-0 flex-1">
                    {/* Unboxed typographic metadata header */}
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#A1A1AA]">
                      <span
                        className={`font-mono-num font-bold ${
                          rank === 1
                            ? 'text-amber-400'
                            : rank === 2
                            ? 'text-slate-300'
                            : rank === 3
                            ? 'text-orange-400'
                            : 'text-[#FAFAFA]'
                        }`}
                      >
                        #{rank}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-[#06B6D4]">
                        {video.platform}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-[#FAFAFA]">
                        {video.authorHandle}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono-num">
                        {video.publishedAt.slice(0, 10)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span
                        className={`font-medium flex items-center gap-1 ${
                          isFull
                            ? 'text-[#10B981]'
                            : isNear
                            ? 'text-[#F59E0B]'
                            : 'text-[#F43F5E]'
                        }`}
                      >
                        {isFull ? (
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        ) : (
                          <AlertCircle className="w-3.5 h-3.5" />
                        )}
                        {isFull
                          ? 'Full Brief Match'
                          : isNear
                          ? 'Tag & Date Near-Match'
                          : 'Rejected'}
                      </span>
                    </div>

                    <p className="text-sm text-[#FAFAFA] break-words">
                      {video.caption}
                    </p>

                    {video.verificationTier === 'rejected' && (video.rejectionReason || video.matchExplanation) && (
                      <div className="text-xs text-[#F43F5E]">
                        {video.rejectionReason || video.matchExplanation}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-4 pt-1 min-w-0">
                      <a
                        href={video.videoUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs text-[#06B6D4] hover:underline inline-flex items-center gap-1 min-w-0 max-w-full"
                      >
                        <span className="truncate">{video.videoUrl}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                    </div>
                  </div>

                  {/* Metrics & Action */}
                  <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-4 lg:w-[210px] shrink-0 border-t lg:border-t-0 lg:border-l border-white/10 pt-4 lg:pt-0 lg:pl-5">
                    <div className="grid grid-cols-4 lg:grid-cols-2 gap-x-4 gap-y-2 text-left sm:text-right w-full sm:w-auto lg:w-full">
                      <div>
                        <div className="text-[11px] text-[#71717A]">Views</div>
                        <div className="text-sm font-mono-num font-semibold text-[#FAFAFA]">
                          <AnimatedCounter value={video.views} format="integer" />
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#71717A]">Eng. Rate</div>
                        <div className="text-sm font-mono-num font-semibold text-[#10B981]">
                          <AnimatedCounter
                            value={video.engagementRate}
                            format="percent"
                          />
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#71717A]">Likes</div>
                        <div className="text-xs font-mono-num text-[#A1A1AA]">
                          {video.likes.toLocaleString()}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#71717A]">Comments</div>
                        <div className="text-xs font-mono-num text-[#A1A1AA]">
                          {video.comments.toLocaleString()}
                        </div>
                      </div>
                    </div>

                    <motion.button
                      type="button"
                      whileTap={aiBlockedForUser ? undefined : { scale: 0.96 }}
                      disabled={aiBlockedForUser}
                      title={
                        aiBlockedForUser
                          ? 'Blocked: Campaign requires original creator footage (0 credits spent)'
                          : 'Open Crayo AI Remix Studio'
                      }
                      onClick={() => onOpenRemixModal(video)}
                      className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                        aiBlockedForUser
                          ? 'bg-white/[0.04] border border-white/10 text-[#71717A] cursor-not-allowed opacity-60'
                          : 'btn-shimmer bg-[#06B6D4] hover:bg-[#0891B2] text-[#09090B] shadow-[0_0_20px_rgba(6,182,212,0.22)] cursor-pointer'
                      }`}
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      Remix in Crayo
                    </motion.button>
                  </div>
                </SpatialCard3D>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}
