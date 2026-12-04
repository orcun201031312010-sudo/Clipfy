import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  DollarSign,
  ExternalLink,
  Loader2,
  Plus,
  RefreshCw,
  Trash2,
} from 'lucide-react';
import type { Campaign, PublicUser } from '../../shared/types';
import { api, type TrackerPayload } from '../lib/api';
import { AnimatedCounter } from './ui/AnimatedCounter';
import { SkeletonCards } from './ui/SkeletonShimmer';
import { SpatialCard3D } from './ui/SpatialCard3D';
import { useToast } from './ui/ToastStack';

interface EarningsTrackerTabProps {
  campaigns: Campaign[];
  user: PublicUser;
}

export function EarningsTrackerTab({
  campaigns,
  user,
}: EarningsTrackerTabProps) {
  const { pushToast } = useToast();
  const [data, setData] = useState<TrackerPayload>({
    clips: [],
    totalEstimatedEarnings: 0,
    totalViews: 0,
    hasLowBudgetWarning: false,
  });
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [campaignId, setCampaignId] = useState(campaigns[0]?.id || '');
  const [channelKitId, setChannelKitId] = useState(
    user.channelKits?.[0]?.id || ''
  );
  const [postUrl, setPostUrl] = useState('');
  const [initialViews, setInitialViews] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!campaignId && campaigns[0]?.id) {
      setCampaignId(campaigns[0].id);
    }
  }, [campaigns, campaignId]);

  async function loadClips() {
    setLoading(true);
    try {
      const payload = await api.listTrackerClips();
      setData(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load clips.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadClips();
  }, []);

  async function handleAddClip(e: React.FormEvent) {
    e.preventDefault();
    if (!campaignId || !postUrl.trim()) return;
    setError(null);
    setSubmitting(true);
    try {
      const payload = await api.addTrackerClip({
        campaignId,
        channelKitId: channelKitId || undefined,
        postUrl: postUrl.trim(),
        initialViews: initialViews ? Number(initialViews) : undefined,
      });
      setData(payload);
      setPostUrl('');
      setInitialViews('');
      pushToast({
        kind: 'success',
        title: 'Clip Added to Earnings Ledger',
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to track clip.');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSyncViews() {
    setSyncing(true);
    setError(null);
    try {
      const payload = await api.syncTrackerClips();
      setData(payload);
      pushToast({
        kind: 'success',
        title: 'Live Views Synced',
        detail: `Estimated payout: $${payload.totalEstimatedEarnings.toFixed(2)}`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Live sync failed.');
    } finally {
      setSyncing(false);
    }
  }

  async function handleDeleteClip(id: string) {
    const payload = await api.deleteTrackerClip(id);
    setData(payload);
    pushToast({ kind: 'info', title: 'Clip Removed from Tracker' });
  }

  function formatPlatform(platform: string): string {
    if (platform === 'tiktok') return 'TikTok';
    if (platform === 'youtube') return 'YouTube';
    if (platform === 'instagram') return 'Instagram';
    return platform;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-end">
        <button
          type="button"
          onClick={handleSyncViews}
          disabled={syncing || data.clips.length === 0}
          className="px-4 py-2 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] disabled:opacity-50 border border-white/10 text-xs font-semibold text-[#FAFAFA] flex items-center gap-2 whitespace-nowrap cursor-pointer"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 text-[#06B6D4] ${syncing ? 'animate-spin' : ''}`}
          />
          {syncing ? 'Syncing Live Views...' : 'Sync Live Views'}
        </button>
      </div>

      {/* Budget Burn Warning */}
      {data.hasLowBudgetWarning && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-[#F43F5E]/10 border border-[#F43F5E]/30 flex items-center gap-3 text-xs text-[#F43F5E]"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>
            Budget Burn Warning: One or more tracked campaigns have &lt;15% remaining budget. Verify payout pool before scaling additional uploads.
          </span>
        </div>
      )}

      {/* Earnings Summary KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <SpatialCard3D variant="emerald" className="p-5 space-y-1">
          <div className="text-xs text-[#A1A1AA]">Estimated Total Earnings</div>
          <div className="text-2xl font-mono-num font-bold text-[#10B981]">
            <AnimatedCounter value={data.totalEstimatedEarnings} format="currency" />
          </div>
        </SpatialCard3D>
        <SpatialCard3D variant="cyan" className="p-5 space-y-1">
          <div className="text-xs text-[#A1A1AA]">Total Tracked Views</div>
          <div className="text-2xl font-mono-num font-bold text-[#06B6D4]">
            <AnimatedCounter value={data.totalViews} format="integer" />
          </div>
        </SpatialCard3D>
        <SpatialCard3D className="p-5 space-y-1">
          <div className="text-xs text-[#A1A1AA]">Published Clips Logged</div>
          <div className="text-2xl font-mono-num font-bold text-[#FAFAFA]">
            <AnimatedCounter value={data.clips.length} format="integer" />
          </div>
        </SpatialCard3D>
      </div>

      {/* Submit Published Clip Form */}
      <SpatialCard3D className="p-5">
        <form onSubmit={handleAddClip} className="space-y-4">
          <div className="text-sm font-semibold text-[#FAFAFA]">
            Track Published Clip URL
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              aria-label="Select campaign"
              value={campaignId}
              onChange={(e) => setCampaignId(e.target.value)}
              required
              className="px-3 py-2 rounded-lg bg-[#09090B]/90 border border-white/10 text-xs text-[#FAFAFA]"
            >
              {campaigns.length === 0 && <option value="">No campaigns</option>}
              {campaigns.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.title}
                </option>
              ))}
            </select>

            <select
              aria-label="Select channel kit"
              value={channelKitId}
              onChange={(e) => setChannelKitId(e.target.value)}
              className="px-3 py-2 rounded-lg bg-[#09090B]/90 border border-white/10 text-xs text-[#FAFAFA]"
            >
              <option value="">Channel Kit (Optional)</option>
              {(user.channelKits || []).map((kit) => (
                <option key={kit.id} value={kit.id}>
                  {kit.name} ({kit.handle})
                </option>
              ))}
            </select>

            <input
              type="url"
              required
              value={postUrl}
              onChange={(e) => setPostUrl(e.target.value)}
              placeholder="https://www.tiktok.com/@.../video/..."
              className="px-3 py-2 rounded-lg bg-[#09090B]/90 border border-white/10 text-xs text-[#FAFAFA]"
            />

            <input
              type="number"
              min={0}
              value={initialViews}
              onChange={(e) => setInitialViews(e.target.value)}
              placeholder="Current Views (auto-synced if live)"
              className="px-3 py-2 rounded-lg bg-[#09090B]/90 border border-white/10 text-xs font-mono-num text-[#FAFAFA]"
            />
          </div>

          {error && (
            <div className="p-3 rounded-lg bg-[#F43F5E]/10 border border-[#F43F5E]/30 text-xs text-[#F43F5E]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting || !campaignId}
            className="btn-shimmer px-4 py-2 rounded-lg bg-[#06B6D4] hover:bg-[#0891B2] disabled:opacity-50 text-[#09090B] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            {submitting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Plus className="w-3.5 h-3.5" />
            )}
            Add Clip to Earnings Ledger
          </button>
        </form>
      </SpatialCard3D>

      {/* Clips Table */}
      <div className="rounded-xl bg-[#121216]/85 backdrop-blur-xl border border-white/10 overflow-x-auto">
        {loading ? (
          <div className="p-4">
            <SkeletonCards count={2} />
          </div>
        ) : data.clips.length === 0 ? (
          <div className="p-8 text-center text-xs text-[#71717A]">
            No clips tracked yet
          </div>
        ) : (
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-white/10 text-[#71717A]">
                <th className="py-3 px-4 font-medium">Campaign &amp; Post</th>
                <th className="py-3 px-4 font-medium">Platform</th>
                <th className="py-3 px-4 font-medium text-right">Views</th>
                <th className="py-3 px-4 font-medium text-right">CPM / Cap</th>
                <th className="py-3 px-4 font-medium text-right">Est. Earnings</th>
                <th className="py-3 px-4 font-medium text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {data.clips.map((clip: any) => {
                const pct = typeof clip.campaignBudgetPercent === 'number' ? clip.campaignBudgetPercent : 100;
                const badgeLabel = pct < 15 ? 'Low Budget <15%' : pct < 40 ? 'Fast Burn' : 'Healthy';
                const badgeColor = pct < 15 ? 'bg-[#F43F5E]/15 text-[#F43F5E] border-[#F43F5E]/30' : pct < 40 ? 'bg-[#F59E0B]/15 text-[#F59E0B] border-[#F59E0B]/30' : 'bg-[#10B981]/15 text-[#10B981] border-[#10B981]/30';

                return (
                  <tr key={clip.id} className="hover:bg-white/[0.03]">
                    <td className="py-3 px-4 max-w-xs">
                      <div className="font-semibold text-[#FAFAFA] truncate">
                        {clip.campaignTitle}
                      </div>
                      <a
                        href={clip.postUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[#06B6D4] hover:underline inline-flex items-center gap-1 truncate max-w-[240px]"
                      >
                        {clip.postUrl}
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                      <div className="mt-1.5 space-y-1">
                        <div className="flex items-center justify-between text-[10px] text-[#71717A]">
                          <span>Budget Health</span>
                          <span className={`px-1.5 py-0.5 rounded border text-[9px] font-semibold ${badgeColor}`}>
                            {badgeLabel} ({Math.round(pct)}% left)
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${pct < 15 ? 'bg-[#F43F5E]' : pct < 40 ? 'bg-[#F59E0B]' : 'bg-[#10B981]'}`}
                            style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
                          />
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-[#A1A1AA]">
                      {formatPlatform(clip.platform)}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-[#FAFAFA]">
                      {clip.views.toLocaleString()}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num text-[#A1A1AA]">
                      ${clip.cpmRate.toFixed(2)} / ${clip.maxPayoutPerClip}
                    </td>
                    <td className="py-3 px-4 text-right font-mono-num font-bold text-[#10B981]">
                      ${clip.estimatedEarnings.toFixed(2)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeleteClip(clip.id)}
                        aria-label={`Remove tracked clip ${clip.id}`}
                        className="p-1.5 rounded-lg text-[#71717A] hover:text-[#F43F5E] hover:bg-white/5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
