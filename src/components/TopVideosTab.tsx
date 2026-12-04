import React, { useState } from 'react';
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
            <div
              key={stat.platform}
              className="bg-[#121216] border border-[#27272A] rounded-xl p-4 space-y-3"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-semibold text-[#FAFAFA]">
                  {stat.platform}
                </h3>
                <span className={`text-xs font-medium capitalize ${statusColor}`}>
                  {stat.status}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1 border-t border-[#27272A]">
                <div>
                  <div className="text-[11px] text-[#71717A]">Found</div>
                  <div className="text-sm font-mono-num font-semibold text-[#FAFAFA]">
                    {stat.foundCount}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#71717A]">Tag / Date</div>
                  <div className="text-sm font-mono-num font-semibold text-[#06B6D4]">
                    {stat.matchedTagsDateCount}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-[#71717A]">Full Brief</div>
                  <div className="text-sm font-mono-num font-semibold text-[#10B981]">
                    {stat.passedFullBriefCount}
                  </div>
                </div>
              </div>

              {stat.errorMessage && (
                <div className="text-[11px] text-[#F59E0B] bg-[#F59E0B]/10 border border-[#F59E0B]/20 rounded-lg px-2.5 py-1.5 break-words">
                  {stat.errorMessage}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Add Video URL + Re-verify Bar */}
      <div className="bg-[#121216] border border-[#27272A] rounded-xl p-4 flex flex-col lg:flex-row lg:items-center gap-3">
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
            className="flex-1 px-3.5 py-2 rounded-lg bg-[#09090B] border border-[#27272A] focus:border-[#06B6D4] focus:outline-none text-sm text-[#FAFAFA]"
          />
          <button
            type="submit"
            disabled={adding || !manualUrl.trim()}
            className="px-4 py-2 rounded-lg bg-[#18181B] hover:bg-[#27272A] disabled:opacity-50 border border-[#27272A] text-sm font-medium text-[#FAFAFA] flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            {adding ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4 text-[#06B6D4]" />}
            Add Video URL
          </button>
        </form>

        <button
          type="button"
          onClick={handleReverify}
          disabled={reverifying}
          className="px-4 py-2 rounded-lg bg-[#18181B] hover:bg-[#27272A] disabled:opacity-50 border border-[#27272A] text-sm font-medium text-[#06B6D4] flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer"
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
        <div className="flex items-center gap-1 p-1 bg-[#121216] border border-[#27272A] rounded-lg">
          {(
            [
              ['qualifying', 'Verified & Near-Matches'],
              ['all', 'All Candidates'],
              ['rejected', 'Rejected'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilterTier(key)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                filterTier === key
                  ? 'bg-[#18181B] text-[#FAFAFA]'
                  : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <span className="text-xs text-[#71717A] font-mono-num">
          Showing {displayedVideos.length} of {campaign.videos.length} ranked by views
        </span>
      </div>

      {/* Ranked Competitor Cards */}
      {displayedVideos.length === 0 ? (
        <div className="bg-[#121216] border border-[#27272A] rounded-xl p-8 text-center space-y-2">
          <p className="text-sm font-medium text-[#FAFAFA]">
            No videos match this filter tier yet.
          </p>
          <p className="text-xs text-[#71717A]">
            Add a competitor video URL above or switch to All Candidates to inspect rejected clips.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {displayedVideos.map((video, index) => {
            const isFull = video.verificationTier === 'full_brief_match';
            const isNear = video.verificationTier === 'tag_date_near_match';

            return (
              <div
                key={`${video.id}_${index}`}
                className="bg-[#121216] border border-[#27272A] rounded-xl p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-5"
              >
                <div className="space-y-2.5 min-w-0 flex-1">
                  {/* Unboxed typographic metadata header */}
                  <div className="flex flex-wrap items-center gap-2 text-xs text-[#A1A1AA]">
                    <span className="font-mono-num font-semibold text-[#FAFAFA]">
                      #{index + 1}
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

                  <div className="text-xs text-[#A1A1AA]">
                    {video.matchExplanation}
                  </div>

                  <div className="flex flex-wrap items-center gap-4 pt-1">
                    <a
                      href={video.videoUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs text-[#06B6D4] hover:underline inline-flex items-center gap-1 truncate max-w-md"
                    >
                      {video.videoUrl}
                      <ExternalLink className="w-3 h-3 shrink-0" />
                    </a>
                  </div>
                </div>

                {/* Metrics & Action */}
                <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end justify-between gap-4 shrink-0 border-t lg:border-t-0 lg:border-l border-[#27272A] pt-4 lg:pt-0 lg:pl-5">
                  <div className="grid grid-cols-4 lg:grid-cols-2 gap-x-5 gap-y-2 text-right">
                    <div>
                      <div className="text-[11px] text-[#71717A]">Views</div>
                      <div className="text-sm font-mono-num font-semibold text-[#FAFAFA]">
                        {video.views.toLocaleString()}
                      </div>
                    </div>
                    <div>
                      <div className="text-[11px] text-[#71717A]">Eng. Rate</div>
                      <div className="text-sm font-mono-num font-semibold text-[#10B981]">
                        {video.engagementRate}%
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

                  <button
                    type="button"
                    disabled={aiBlockedForUser}
                    title={
                      aiBlockedForUser
                        ? 'Blocked: Campaign requires original creator footage (0 credits spent)'
                        : 'Open Crayo AI Remix Studio'
                    }
                    onClick={() => onOpenRemixModal(video)}
                    className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap ${
                      aiBlockedForUser
                        ? 'bg-[#18181B] border border-[#27272A] text-[#71717A] cursor-not-allowed opacity-60'
                        : 'bg-[#06B6D4] hover:bg-[#0891B2] text-[#09090B] cursor-pointer'
                    }`}
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    Remix in Crayo
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
