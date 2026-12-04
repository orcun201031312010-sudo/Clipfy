import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Compass,
  Globe,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
} from 'lucide-react';
import type { Campaign, RadarCampaign } from '../../shared/types';
import { api } from '../lib/api';
import { CreatorCore3D } from './3d/CreatorCore3D';
import { AnimatedCounter } from './ui/AnimatedCounter';
import { RenderPipeline3D } from './ui/RenderPipeline3D';
import { SkeletonCards } from './ui/SkeletonShimmer';
import { SpatialCard3D } from './ui/SpatialCard3D';
import { useToast } from './ui/ToastStack';

interface CampaignRadarTabProps {
  onAuditCampaignUrl: (campaign: Campaign) => void;
}

type SortKey = 'opportunityScore' | 'cpmRate' | 'viewsToBeatTop5' | 'budgetRemaining';

function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString();
}

function ScoreRing({ score }: { score: number }) {
  const clamped = Math.max(0, Math.min(100, Math.round(score)));
  const r = 18;
  const circ = 2 * Math.PI * r;
  const dashOffset = circ - (clamped / 100) * circ;
  const strokeColor =
    clamped >= 75 ? '#10B981' : clamped >= 50 ? '#06B6D4' : '#F59E0B';

  return (
    <div className="relative w-12 h-12 shrink-0 flex items-center justify-center">
      <svg className="w-12 h-12 -rotate-90" viewBox="0 0 44 44" aria-hidden="true">
        <circle
          cx="22"
          cy="22"
          r={r}
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="3.5"
        />
        <motion.circle
          cx="22"
          cy="22"
          r={r}
          fill="none"
          stroke={strokeColor}
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray={circ}
          initial={{ strokeDashoffset: circ }}
          animate={{ strokeDashoffset: dashOffset }}
          transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
        />
      </svg>
      <span
        className={`absolute text-xs font-mono-num font-bold ${
          clamped >= 75
            ? 'text-[#10B981]'
            : clamped >= 50
            ? 'text-[#06B6D4]'
            : 'text-[#F59E0B]'
        }`}
      >
        <AnimatedCounter value={clamped} format="integer" />
      </span>
    </div>
  );
}

export function CampaignRadarTab({ onAuditCampaignUrl }: CampaignRadarTabProps) {
  const { pushToast } = useToast();
  const [items, setItems] = useState<RadarCampaign[]>([]);
  const [loading, setLoading] = useState(true);
  const [discovering, setDiscovering] = useState(false);
  const [launchingUrl, setLaunchingUrl] = useState<string | null>(null);
  const [heroUrl, setHeroUrl] = useState('');
  const [heroForceRefresh, setHeroForceRefresh] = useState(false);
  const [heroAnalyzing, setHeroAnalyzing] = useState(false);
  const [heroProgress, setHeroProgress] = useState(18);
  const [search, setSearch] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('opportunityScore');
  const [onlyAiAllowed, setOnlyAiAllowed] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function loadRadar() {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getCampaignRadar();
      setItems(res.radarCampaigns || []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load Campaign Radar.'
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadRadar();
  }, []);

  async function handleHeroAnalyze(e: React.FormEvent) {
    e.preventDefault();
    if (!heroUrl.trim() || heroAnalyzing) return;
    setError(null);
    setHeroAnalyzing(true);
    setHeroProgress(22);

    const timer = window.setInterval(() => {
      setHeroProgress((p) => (p < 85 ? p + 12 : p));
    }, 600);

    try {
      const res = await api.analyzeCampaign(heroUrl.trim(), heroForceRefresh);
      setHeroProgress(100);
      if (res?.campaign) {
        pushToast({
          kind: 'success',
          title: 'Campaign Brief Unlocked',
          detail: `${res.campaign.title} loaded into workspace.`,
        });
        setHeroUrl('');
        onAuditCampaignUrl(res.campaign);
      }
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'Failed to analyze campaign URL.';
      setError(msg);
      pushToast({ kind: 'error', title: 'Audit Failed', detail: msg });
    } finally {
      window.clearInterval(timer);
      setHeroAnalyzing(false);
    }
  }

  async function handleDiscoverPublic() {
    setDiscovering(true);
    setError(null);
    try {
      const res = await api.discoverPublicRadar();
      setItems(res.radarCampaigns || []);
      pushToast({
        kind: 'info',
        title: 'Radar Scan Complete',
        detail: `${res.radarCampaigns?.length || 0} campaigns ranked by Opportunity Score.`,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Public radar discovery failed.'
      );
    } finally {
      setDiscovering(false);
    }
  }

  async function handleOpenBrief(camp: RadarCampaign) {
    setLaunchingUrl(camp.url);
    setError(null);
    try {
      const res = await api.analyzeCampaign(camp.url);
      if (res?.campaign) {
        onAuditCampaignUrl(res.campaign);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to open campaign brief.'
      );
    } finally {
      setLaunchingUrl(null);
    }
  }

  const filtered = items
    .filter((item) => {
      if (onlyAiAllowed && item.aiBanned) return false;
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.mandatoryHashtags.some((t) => t.toLowerCase().includes(q))
      );
    })
    .sort((a, b) => {
      if (sortBy === 'viewsToBeatTop5') {
        return a.viewsToBeatTop5 - b.viewsToBeatTop5;
      }
      return b[sortBy] - a[sortBy];
    });

  return (
    <div className="space-y-6">
      {/* Spatial Hero Launchpad: URL Command Center + Interactive 3D Core */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
        <SpatialCard3D
          variant="cyan"
          className="lg:col-span-7 p-6 flex flex-col justify-between gap-5"
        >
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#06B6D4] uppercase tracking-wider">
              <Compass className="w-4 h-4" />
              <span>Campaign Intelligence Launchpad</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-bold text-[#FAFAFA] tracking-tight">
              Unlock Any Content Rewards Brief in Seconds
            </h2>
          </div>

          <form onSubmit={handleHeroAnalyze} className="space-y-3">
            <div className="group relative rounded-xl p-[1px] bg-gradient-to-r from-[#06B6D4]/40 via-white/10 to-[#10B981]/40 focus-within:from-[#06B6D4] focus-within:via-[#22D3EE] focus-within:to-[#10B981] transition-all shadow-[0_0_24px_rgba(6,182,212,0.12)]">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 bg-[#09090B]/95 rounded-[11px] p-1.5">
                <div className="relative flex-1 flex items-center">
                  <Globe className="w-4 h-4 text-[#06B6D4] absolute left-3 pointer-events-none" />
                  <input
                    type="url"
                    required
                    aria-label="Campaign URL Command Input"
                    value={heroUrl}
                    onChange={(e) => setHeroUrl(e.target.value)}
                    placeholder="https://contentrewards.com/c/campaigns/..."
                    className="w-full pl-9 pr-3 py-2.5 bg-transparent text-xs sm:text-sm text-[#FAFAFA] placeholder:text-[#71717A] focus:outline-none"
                  />
                </div>
                <motion.button
                  type="submit"
                  whileHover={{ scale: 1.01 }}
                  whileTap={{ scale: 0.97 }}
                  disabled={heroAnalyzing || !heroUrl.trim()}
                  className="btn-shimmer px-4 py-2.5 rounded-lg bg-gradient-to-r from-[#06B6D4] to-[#22D3EE] disabled:opacity-50 text-[#09090B] font-semibold text-xs sm:text-sm flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                >
                  {heroAnalyzing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                  {heroAnalyzing ? 'Unlocking...' : 'Unlock Brief'}
                </motion.button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              <label className="flex items-center gap-2 text-[#A1A1AA] cursor-pointer">
                <input
                  type="checkbox"
                  checked={heroForceRefresh}
                  onChange={(e) => setHeroForceRefresh(e.target.checked)}
                  className="accent-[#06B6D4]"
                />
                <span>Bypass cache</span>
              </label>

              <button
                type="button"
                onClick={handleDiscoverPublic}
                disabled={discovering}
                className="px-3.5 py-1.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] disabled:opacity-50 border border-white/10 text-xs font-semibold text-[#06B6D4] flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${discovering ? 'animate-spin' : ''}`}
                />
                {discovering ? 'Scanning Content Rewards...' : 'Discover Public Listings'}
              </button>
            </div>
          </form>

          {heroAnalyzing && (
            <RenderPipeline3D
              mode="extract"
              progress={heroProgress}
              stageMessage="Injecting Shared Bot session cookies & extracting Google Doc brief rules..."
              compact
            />
          )}
        </SpatialCard3D>

        {/* Isolated WebGL Container (no backdrop-blur over canvas) */}
        <div className="lg:col-span-5 rounded-2xl bg-[#09090B]/90 border border-white/10 overflow-hidden relative h-[260px] sm:h-[300px] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
          <CreatorCore3D className="w-full h-full" />
          <div className="pointer-events-none absolute top-3 left-3.5 flex items-center gap-2 text-[11px] font-mono-num text-[#A1A1AA]">
            <span className="text-[#06B6D4] font-semibold">{items.length}</span>
            <span>POOLS INDEXED</span>
          </div>
        </div>
      </div>

      {/* Filters & Sorting */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-3.5 h-3.5 text-[#71717A] absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search campaigns, brands, or hashtags..."
            className="w-full pl-9 pr-3 py-2 rounded-xl bg-[#121216]/85 border border-white/10 focus:border-[#06B6D4] focus:outline-none text-xs text-[#FAFAFA]"
          />
        </div>

        <select
          aria-label="Sort radar campaigns"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value as SortKey)}
          className="px-3 py-2 rounded-xl bg-[#121216]/85 border border-white/10 text-xs text-[#FAFAFA]"
        >
          <option value="opportunityScore">Sort: Opportunity Score</option>
          <option value="cpmRate">Sort: Highest CPM</option>
          <option value="viewsToBeatTop5">Sort: Lowest Views to Beat (#5)</option>
          <option value="budgetRemaining">Sort: Budget Remaining</option>
        </select>

        <label className="flex items-center gap-2 px-3 py-2 rounded-xl bg-[#121216]/85 border border-white/10 text-xs text-[#FAFAFA] cursor-pointer">
          <input
            type="checkbox"
            checked={onlyAiAllowed}
            onChange={(e) => setOnlyAiAllowed(e.target.checked)}
            className="accent-[#06B6D4]"
          />
          <span>AI Remix Permitted Only</span>
        </label>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-[#F43F5E]/10 border border-[#F43F5E]/30 text-xs text-[#F43F5E]">
          {error}
        </div>
      )}

      {loading ? (
        <SkeletonCards count={3} />
      ) : filtered.length === 0 ? (
        <div className="p-10 rounded-xl bg-[#121216]/80 border border-white/10 text-center text-xs text-[#71717A]">
          No cached or public campaigns match your current filter.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-4">
          {filtered.map((camp, idx) => {
            const isHighRoi = camp.opportunityScore >= 75;
            const isLowComp =
              camp.viewsToBeatTop5 > 0 && camp.viewsToBeatTop5 <= 250_000;
            const isLowBudget =
              typeof camp.budgetRemainingPercent === 'number' &&
              camp.budgetRemainingPercent < 15;

            return (
              <motion.div
                key={camp.id}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.3,
                  delay: Math.min(idx * 0.04, 0.25),
                }}
              >
                <SpatialCard3D
                  variant={isHighRoi ? 'emerald' : 'default'}
                  className="p-5 h-full flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-sm font-semibold text-[#FAFAFA] leading-snug">
                        {camp.title}
                      </h3>
                      <ScoreRing score={camp.opportunityScore} />
                    </div>

                    {/* Clean Semantic Inline Status Indicators (no pills) */}
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium">
                      {isHighRoi && (
                        <span className="text-[#10B981]">High ROI</span>
                      )}
                      {isLowComp && (
                        <span className="text-[#06B6D4]">
                          {isHighRoi ? '· ' : ''}Low Competition
                        </span>
                      )}
                      {isLowBudget && (
                        <span className="text-[#F43F5E]">
                          {isHighRoi || isLowComp ? '· ' : ''}Budget Low (&lt;15%)
                        </span>
                      )}
                      {camp.aiBanned ? (
                        <span className="text-[#F59E0B]">
                          · Original Footage Only
                        </span>
                      ) : (
                        <span className="text-[#10B981]">
                          · AI Remix Allowed
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-[#A1A1AA] line-clamp-2">
                      {camp.summary}
                    </p>

                    {/* Tabular Metrics Row */}
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/10 text-xs">
                      <div>
                        <div className="text-[11px] text-[#71717A]">CPM Rate</div>
                        <div className="font-mono-num font-semibold text-[#FAFAFA]">
                          ${camp.cpmRate.toFixed(2)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#71717A]">Budget Left</div>
                        <div className="font-mono-num font-semibold text-[#FAFAFA]">
                          ${formatCompact(camp.budgetRemaining)}
                        </div>
                      </div>
                      <div>
                        <div className="text-[11px] text-[#71717A]">Beat #5</div>
                        <div className="font-mono-num font-semibold text-[#06B6D4]">
                          {formatCompact(camp.viewsToBeatTop5)}
                        </div>
                      </div>
                    </div>
                  </div>

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.98 }}
                    disabled={launchingUrl === camp.url}
                    onClick={() => handleOpenBrief(camp)}
                    className="btn-shimmer w-full py-2.5 px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs font-semibold text-[#FAFAFA] flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer"
                  >
                    {launchingUrl === camp.url ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-[#06B6D4] shrink-0" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 text-[#06B6D4] shrink-0" />
                    )}
                    <span>
                      {launchingUrl === camp.url
                        ? 'Loading Brief...'
                        : 'Open Brief & Competitors'}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 shrink-0" />
                  </motion.button>
                </SpatialCard3D>
              </motion.div>
            );
          })}
        </div>
      )}
    </div>
  );
}
