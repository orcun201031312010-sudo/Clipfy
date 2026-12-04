import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Bot,
  Compass,
  DollarSign,
  Film,
  Globe,
  LayoutGrid,
  Loader2,
  Plus,
  RefreshCw,
  Sparkles,
  TrendingUp,
  Wallet,
} from 'lucide-react';
import type { Campaign, PublicUser, RadarCampaign, RemixJob } from '../../shared/types';
import { api } from '../lib/api';
import { AnimatedCounter } from './ui/AnimatedCounter';
import { RenderPipeline3D } from './ui/RenderPipeline3D';
import { SpatialCard3D } from './ui/SpatialCard3D';
import { useToast } from './ui/ToastStack';

interface HomeOverviewTabProps {
  user: PublicUser;
  campaigns: Campaign[];
  jobs: RemixJob[];
  totalEarnings?: number;
  onSelectCampaign: (id: string) => void;
  onNavigateView: (view: 'home' | 'workspace' | 'radar' | 'tracker') => void;
  onOpenNewCampaign: () => void;
  onOpenSettings: (focus?: 'general' | 'cookies') => void;
  onCampaignCreated: (campaign: Campaign) => void;
}

export function HomeOverviewTab({
  user,
  campaigns,
  jobs,
  totalEarnings = 0,
  onSelectCampaign,
  onNavigateView,
  onOpenNewCampaign,
  onOpenSettings,
  onCampaignCreated,
}: HomeOverviewTabProps) {
  const { pushToast } = useToast();
  const [quickUrl, setQuickUrl] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [analyzeProgress, setAnalyzeProgress] = useState(20);
  const [radarPicks, setRadarPicks] = useState<RadarCampaign[]>([]);
  const [loadingRadar, setLoadingRadar] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoadingRadar(true);
    api
      .getCampaignRadar()
      .then((res) => {
        if (!cancelled && Array.isArray(res.radarCampaigns)) {
          // Sort by opportunity score descending and pick top 3
          const sorted = [...res.radarCampaigns].sort(
            (a, b) => (b.opportunityScore || 0) - (a.opportunityScore || 0)
          );
          setRadarPicks(sorted.slice(0, 3));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoadingRadar(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleQuickLaunch(e: React.FormEvent) {
    e.preventDefault();
    if (!quickUrl.trim() || analyzing) return;
    setError(null);
    setAnalyzing(true);
    setAnalyzeProgress(24);

    const timer = window.setInterval(() => {
      setAnalyzeProgress((p) => (p < 86 ? p + 14 : p));
    }, 600);

    try {
      const res = await api.analyzeCampaign(quickUrl.trim());
      setAnalyzeProgress(100);
      if (res?.campaign) {
        pushToast({
          kind: 'success',
          title: 'Brief Unlocked',
          detail: `${res.campaign.title} ready in Workspace.`,
        });
        onCampaignCreated(res.campaign);
        onSelectCampaign(res.campaign.id);
        onNavigateView('workspace');
        setQuickUrl('');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to analyze campaign.';
      setError(msg);
      pushToast({ kind: 'error', title: 'Analysis Failed', detail: msg });
    } finally {
      window.clearInterval(timer);
      setAnalyzing(false);
    }
  }

  const recentAudited = campaigns.slice(0, 4);
  const recentClips = jobs.slice(0, 3);

  return (
    <div className="space-y-6">
      {/* 1. Hero Command Bar with Quick URL Launchpad */}
      <SpatialCard3D variant="cyan" className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-[#06B6D4] uppercase tracking-wider">
              <Sparkles className="w-4 h-4" />
              <span>Creator Command Center</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#FAFAFA] tracking-tight mt-1">
              Welcome back, {user.name}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onOpenNewCampaign}
              className="btn-shimmer px-3.5 py-2 rounded-lg bg-gradient-to-r from-[#06B6D4] to-[#22D3EE] text-[#09090B] font-semibold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Audit</span>
            </button>
          </div>
        </div>

        {/* Instant Launchpad Input */}
        <form onSubmit={handleQuickLaunch} className="space-y-2">
          <div className="group relative rounded-xl p-[1px] bg-gradient-to-r from-[#06B6D4]/40 via-white/10 to-[#10B981]/40 focus-within:from-[#06B6D4] focus-within:to-[#10B981] transition-all shadow-[0_0_20px_rgba(6,182,212,0.1)]">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 bg-[#09090B]/95 rounded-[11px] p-1.5">
              <div className="relative flex-1 flex items-center">
                <Globe className="w-4 h-4 text-[#06B6D4] absolute left-3 pointer-events-none" />
                <input
                  type="url"
                  required
                  aria-label="Quick Campaign URL Launchpad"
                  value={quickUrl}
                  onChange={(e) => setQuickUrl(e.target.value)}
                  placeholder="Paste contentrewards.com campaign URL to unlock brief & viral clips..."
                  className="w-full pl-9 pr-3 py-2 bg-transparent text-xs sm:text-sm text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none"
                />
              </div>
              <button
                type="submit"
                disabled={analyzing || !quickUrl.trim()}
                className="btn-shimmer px-4 py-2 rounded-lg bg-[#06B6D4] hover:bg-[#0891B2] disabled:opacity-50 text-[#09090B] font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
              >
                {analyzing ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Sparkles className="w-4 h-4" />
                )}
                <span>{analyzing ? 'Unlocking Brief...' : 'Analyze Brief'}</span>
              </button>
            </div>
          </div>
        </form>

        {analyzing && (
          <RenderPipeline3D
            mode="extract"
            progress={analyzeProgress}
            stageMessage="Connecting failover shared bot session & extracting campaign rules..."
            compact
          />
        )}

        {error && (
          <div className="p-3 rounded-lg bg-[#F43F5E]/10 border border-[#F43F5E]/30 text-xs text-[#F43F5E]">
            {error}
          </div>
        )}
      </SpatialCard3D>

      {/* 2. 4-Card Overview Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Available Credits */}
        <SpatialCard3D variant="cyan" className="p-4 sm:p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
            <span>Available Credits</span>
            <Wallet className="w-4 h-4 text-[#06B6D4]" />
          </div>
          <div className="mt-2 text-2xl font-mono-num font-bold text-[#06B6D4]">
            <AnimatedCounter value={user.credits} format="integer" suffix=" cr" />
          </div>
          <button
            type="button"
            onClick={() => onOpenSettings('general')}
            className="mt-3 text-[11px] text-[#06B6D4] hover:underline flex items-center gap-1 cursor-pointer"
          >
            <span>+ Top Up / Ledger</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        </SpatialCard3D>

        {/* Audited Campaigns */}
        <SpatialCard3D className="p-4 sm:p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
            <span>Audited Campaigns</span>
            <LayoutGrid className="w-4 h-4 text-[#A1A1AA]" />
          </div>
          <div className="mt-2 text-2xl font-mono-num font-bold text-[#FAFAFA]">
            <AnimatedCounter value={campaigns.length} format="integer" />
          </div>
          <button
            type="button"
            onClick={() => onNavigateView('workspace')}
            className="mt-3 text-[11px] text-[#A1A1AA] hover:text-[#FAFAFA] flex items-center gap-1 cursor-pointer transition-colors"
          >
            <span>Open in Workspace</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        </SpatialCard3D>

        {/* Estimated Earnings */}
        <SpatialCard3D variant="emerald" className="p-4 sm:p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
            <span>Estimated Earnings</span>
            <DollarSign className="w-4 h-4 text-[#10B981]" />
          </div>
          <div className="mt-2 text-2xl font-mono-num font-bold text-[#10B981]">
            <AnimatedCounter value={totalEarnings} format="currency" />
          </div>
          <button
            type="button"
            onClick={() => onNavigateView('tracker')}
            className="mt-3 text-[11px] text-[#10B981] hover:underline flex items-center gap-1 cursor-pointer"
          >
            <span>Earnings &amp; Tracker</span>
            <ArrowRight className="w-3 h-3" />
          </button>
        </SpatialCard3D>

        {/* Shared Bot Pool */}
        <SpatialCard3D className="p-4 sm:p-5 flex flex-col justify-between">
          <div className="flex items-center justify-between text-xs text-[#A1A1AA]">
            <span>Shared Bot Pool</span>
            <Bot className="w-4 h-4 text-[#10B981]" />
          </div>
          <div className="mt-2 flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#10B981] animate-pulse" />
            <span className="text-base font-semibold text-[#10B981]">Active &amp; Ready</span>
          </div>
          <div className="mt-3 text-[11px] text-[#71717A] flex items-center justify-between">
            <span>Failover ready</span>
            <span className="text-[#10B981] font-mono-num font-medium">Auto-Join ON</span>
          </div>
        </SpatialCard3D>
      </div>

      {/* 3. 2-Column Action Grid (Fits Above the Fold) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Column: Recent Audited Campaigns (7 Cols) */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#FAFAFA] flex items-center gap-2">
              <LayoutGrid className="w-4 h-4 text-[#06B6D4]" />
              <span>Recent Audited Campaigns</span>
            </h2>
            {campaigns.length > 0 && (
              <button
                type="button"
                onClick={() => onNavigateView('workspace')}
                className="text-xs text-[#06B6D4] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <span>View all ({campaigns.length})</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            )}
          </div>

          {recentAudited.length === 0 ? (
            <SpatialCard3D className="p-8 text-center space-y-3">
              <LayoutGrid className="w-8 h-8 text-[#71717A] mx-auto" />
              <p className="text-xs text-[#71717A]">
                No campaigns audited yet. Paste a campaign link above to get started.
              </p>
            </SpatialCard3D>
          ) : (
            <div className="space-y-3">
              {recentAudited.map((camp) => {
                const score = camp.opportunityScore || 70;
                return (
                  <SpatialCard3D
                    key={camp.id}
                    className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 hover:border-white/20 transition-all"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-[#10B981] shrink-0" />
                        <h3 className="text-sm font-semibold text-[#FAFAFA] truncate">
                          {camp.title}
                        </h3>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 text-xs text-[#A1A1AA]">
                        <span>CPM ${camp.cpmRate?.toFixed(2) || '1.50'}</span>
                        <span aria-hidden="true">·</span>
                        <span>{camp.videos?.length || 0} top videos</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-semibold ${
                            score >= 75
                              ? 'text-[#10B981]'
                              : score >= 50
                              ? 'text-[#06B6D4]'
                              : 'text-[#F59E0B]'
                          }`}
                        >
                          Score {score}
                        </span>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        onSelectCampaign(camp.id);
                        onNavigateView('workspace');
                      }}
                      className="btn-shimmer px-3.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-[#06B6D4] flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap cursor-pointer transition-colors"
                    >
                      <span>Open Workspace</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </SpatialCard3D>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Column: Top Radar Opportunities & Latest Clips (5 Cols) */}
        <div className="lg:col-span-5 space-y-5">
          {/* Top Radar Picks */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#FAFAFA] flex items-center gap-2">
                <Compass className="w-4 h-4 text-[#06B6D4]" />
                <span>Top Radar Opportunities</span>
              </h2>
              <button
                type="button"
                onClick={() => onNavigateView('radar')}
                className="text-xs text-[#06B6D4] hover:underline flex items-center gap-1 cursor-pointer"
              >
                <span>Full Radar</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>

            {loadingRadar ? (
              <div className="p-4 rounded-xl bg-[#121216]/80 border border-white/10 text-center text-xs text-[#71717A] flex items-center justify-center gap-2">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[#06B6D4]" />
                <span>Scanning radar opportunities...</span>
              </div>
            ) : radarPicks.length === 0 ? (
              <div className="p-4 rounded-xl bg-[#121216]/80 border border-white/10 text-center text-xs text-[#71717A]">
                Discover high-yield pools in Campaign Radar.
              </div>
            ) : (
              <div className="space-y-2.5">
                {radarPicks.map((pick) => (
                  <div
                    key={pick.id}
                    className="p-3.5 rounded-xl bg-[#121216]/85 border border-white/10 flex items-center justify-between gap-3 hover:border-white/20 transition-colors"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-xs font-semibold text-[#FAFAFA] truncate">
                        {pick.title}
                      </div>
                      <div className="text-[11px] text-[#A1A1AA] flex items-center gap-2 font-mono-num">
                        <span>CPM ${pick.cpmRate.toFixed(2)}</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#06B6D4]">Beat #5: {pick.viewsToBeatTop5.toLocaleString()}</span>
                      </div>
                    </div>
                    <div className="shrink-0 flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-full bg-[#10B981]/15 border border-[#10B981]/30 text-[#10B981] font-mono-num text-xs font-bold">
                        {pick.opportunityScore}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Recent Rendered Clips */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#FAFAFA] flex items-center gap-2">
                <Film className="w-4 h-4 text-[#10B981]" />
                <span>Recent Rendered Clips</span>
              </h2>
              {jobs.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onNavigateView('workspace');
                  }}
                  className="text-xs text-[#10B981] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <span>My Clips ({jobs.length})</span>
                  <ArrowRight className="w-3 h-3" />
                </button>
              )}
            </div>

            {recentClips.length === 0 ? (
              <div className="p-4 rounded-xl bg-[#121216]/80 border border-white/10 text-center text-xs text-[#71717A]">
                No clips rendered yet. Use Crayo AI Studio in Workspace to remix viral shorts.
              </div>
            ) : (
              <div className="space-y-2.5">
                {recentClips.map((job) => (
                  <div
                    key={job.id}
                    className="p-3.5 rounded-xl bg-[#121216]/85 border border-white/10 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="text-xs font-semibold text-[#FAFAFA] truncate">
                        {job.campaignTitle}
                      </div>
                      <div className="text-[11px] text-[#71717A] truncate font-mono-num">
                        {new Date(job.createdAt).toLocaleDateString()}
                      </div>
                    </div>
                    <span
                      className={`text-xs font-medium px-2 py-0.5 rounded-full border ${
                        job.status === 'completed'
                          ? 'bg-[#10B981]/15 border-[#10B981]/30 text-[#10B981]'
                          : job.status === 'failed'
                          ? 'bg-[#F43F5E]/15 border-[#F43F5E]/30 text-[#F43F5E]'
                          : 'bg-[#06B6D4]/15 border-[#06B6D4]/30 text-[#06B6D4]'
                      }`}
                    >
                      {job.status === 'completed' ? 'Ready' : job.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
