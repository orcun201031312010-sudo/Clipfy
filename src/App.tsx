import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  AlertTriangle,
  ExternalLink,
  Loader2,
  Menu,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import type {
  ActivityItem,
  Campaign,
  CandidateVideo,
  PublicUser,
  RemixJob,
} from '../shared/types';
import { api, getAuthToken, setAuthToken } from './lib/api';
import {
  auth,
  signOutFirebase,
  syncUserProfileToFirestore,
  testFirestoreConnection,
} from './lib/firebase';
import { AuthScreen } from './components/AuthScreen';
import { Sidebar } from './components/Sidebar';
import { NewCampaignModal } from './components/NewCampaignModal';
import { RulesAndForecastTab } from './components/RulesAndForecastTab';
import { TopVideosTab } from './components/TopVideosTab';
import { CrayoStudioTab } from './components/CrayoStudioTab';
import { PreflightCheckTab } from './components/PreflightCheckTab';
import { MyClipsTab } from './components/MyClipsTab';
import { ActivityTab } from './components/ActivityTab';
import { CopilotDrawer } from './components/CopilotDrawer';
import { SettingsModal } from './components/SettingsModal';
import { AdminPanelModal } from './components/AdminPanelModal';
import { RemixModal } from './components/RemixModal';

type WorkspaceTab =
  | 'rules'
  | 'videos'
  | 'studio'
  | 'preflight'
  | 'clips'
  | 'activity';

function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString();
}

export default function App() {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [booting, setBooting] = useState(true);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [activeCampaignId, setActiveCampaignId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('rules');
  const [jobs, setJobs] = useState<RemixJob[]>([]);
  const [activities, setActivities] = useState<ActivityItem[]>([]);

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1280 : true
  );
  const [newCampaignOpen, setNewCampaignOpen] = useState(false);
  const [settingsModal, setSettingsModal] = useState<{
    open: boolean;
    focus: 'cookies' | 'general';
  }>({ open: false, focus: 'general' });
  const [adminOpen, setAdminOpen] = useState(false);
  const [remixTarget, setRemixTarget] = useState<CandidateVideo | null>(null);
  const [rerunning, setRerunning] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);

  const loadWorkspaceData = useCallback(async () => {
    try {
      const [campRes, jobRes, actRes] = await Promise.all([
        api.listCampaigns(),
        api.listRemixJobs(),
        api.listActivities(),
      ]);
      setCampaigns(campRes.campaigns);
      setJobs(jobRes.jobs);
      setActivities(actRes.activities);
      setActiveCampaignId((prev) => {
        if (prev && campRes.campaigns.some((c) => c.id === prev)) return prev;
        return campRes.campaigns[0]?.id || null;
      });
    } catch (err) {
      setWorkspaceError(
        err instanceof Error ? err.message : 'Failed to load workspace.'
      );
    }
  }, []);

  useEffect(() => {
    testFirestoreConnection();

    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        try {
          const idToken = await fbUser.getIdToken();
          const exchanged = await api.exchangeFirebaseToken(idToken);
          setAuthToken(exchanged.token);
          setUser(exchanged.user);
          await syncUserProfileToFirestore(exchanged.user);
          setBooting(false);
          return;
        } catch {
          // Fall through to normal auth state
        }
      }

      if (!getAuthToken() && autostart) {
        try {
          const status = await api.bootstrapStatus();
          if (!status.hasUsers) {
            const demo = await api.demoAdminLogin();
            setAuthToken(demo.token);
            setUser(demo.user);
          }
        } catch {
          // Ignore autostart failure if already claimed
        }
      }
      setBooting(false);
    });

    return () => unsubscribe();
  }, []);

  useEffect(() => {
    if (user) {
      loadWorkspaceData();
    }
  }, [user, loadWorkspaceData]);

  // Poll active remix jobs & user credits for automatic refunds/completion
  useEffect(() => {
    if (!user) return;
    const hasRunning = jobs.some(
      (j) =>
        j.status === 'resolving_mp4' ||
        j.status === 'queued' ||
        j.status === 'rendering'
    );
    if (!hasRunning) return;

    const timer = setInterval(async () => {
      try {
        const [jobRes, actRes, meRes] = await Promise.all([
          api.listRemixJobs(),
          api.listActivities(),
          api.me(),
        ]);
        setJobs(jobRes.jobs);
        setActivities(actRes.activities);
        setUser(meRes.user);
      } catch {
        // Ignore transient poll error
      }
    }, 2000);

    return () => clearInterval(timer);
  }, [user, jobs]);

  const activeCampaign =
    campaigns.find((c) => c.id === activeCampaignId) || null;

  async function handleRerunResearch() {
    if (!activeCampaign) return;
    setWorkspaceError(null);
    setRerunning(true);
    try {
      const res = await api.rerunCampaign(activeCampaign.id);
      setCampaigns((prev) =>
        prev.map((c) => (c.id === res.campaign.id ? res.campaign : c))
      );
      const actRes = await api.listActivities();
      setActivities(actRes.activities);
    } catch (err) {
      setWorkspaceError(
        err instanceof Error ? err.message : 'Failed to re-run campaign.'
      );
    } finally {
      setRerunning(false);
    }
  }

  async function handleSignOut() {
    await signOutFirebase();
    setAuthToken(null);
    setUser(null);
    setCampaigns([]);
    setJobs([]);
    setActivities([]);
    setActiveCampaignId(null);
  }

  if (booting) {
    return (
      <div className="min-h-screen bg-[#09090B] text-[#FAFAFA] flex items-center justify-center gap-2.5 text-sm">
        <Loader2 className="w-5 h-5 animate-spin text-[#06B6D4]" />
        <span>Loading Clipfy Creator OS...</span>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuthenticated={(u) => setUser(u)} />;
  }

  const tabs: { id: WorkspaceTab; label: string; count?: number }[] = [
    { id: 'rules', label: 'Rules & Forecast' },
    {
      id: 'videos',
      label: 'Top Videos',
      count: activeCampaign?.videos.filter((v) => v.verificationTier !== 'rejected').length,
    },
    { id: 'studio', label: 'Crayo AI Studio' },
    { id: 'preflight', label: 'Pre-Flight Check' },
    { id: 'clips', label: 'My Clips', count: jobs.length },
    { id: 'activity', label: 'Activity', count: activities.length },
  ];

  return (
    <div className="min-h-screen bg-[#09090B] text-[#FAFAFA] flex">
      <Sidebar
        user={user}
        campaigns={campaigns}
        activeCampaignId={activeCampaignId}
        mobileOpen={mobileSidebarOpen}
        onCloseMobile={() => setMobileSidebarOpen(false)}
        onSelectCampaign={(id) => {
          setActiveCampaignId(id);
          setWorkspaceError(null);
        }}
        onOpenNewCampaign={() => setNewCampaignOpen(true)}
        onOpenConnectCr={() => setSettingsModal({ open: true, focus: 'cookies' })}
        onOpenSettings={() => setSettingsModal({ open: true, focus: 'general' })}
        onOpenAdmin={() => setAdminOpen(true)}
        onSignOut={handleSignOut}
      />

      {/* Main Content Viewport */}
      <main className="flex-1 min-w-0 flex flex-col">
        {/* Top Workspace Header */}
        <header className="px-5 sm:px-8 py-4 border-b border-[#27272A] bg-[#09090B] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileSidebarOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-lg bg-[#121216] border border-[#27272A] text-[#FAFAFA]"
            >
              <Menu className="w-4 h-4" />
            </button>

            {activeCampaign ? (
              <div className="min-w-0 space-y-0.5">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h1 className="text-lg sm:text-xl font-bold text-[#FAFAFA] tracking-tight truncate max-w-xl">
                    {activeCampaign.title}
                  </h1>
                  <span
                    className={`text-xs font-semibold capitalize ${
                      activeCampaign.status === 'done'
                        ? 'text-[#10B981]'
                        : activeCampaign.status === 'partial'
                        ? 'text-[#F59E0B]'
                        : 'text-[#06B6D4]'
                    }`}
                  >
                    · {activeCampaign.status}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs text-[#A1A1AA]">
                  <a
                    href={activeCampaign.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[#06B6D4] hover:underline inline-flex items-center gap-1 truncate max-w-sm"
                  >
                    {activeCampaign.url}
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                  {activeCampaign.startDate && (
                    <span className="font-mono-num text-[#71717A]">
                      Start: {activeCampaign.startDate}
                      {activeCampaign.startDateIsApprox ? ' (approx)' : ''}
                    </span>
                  )}
                </div>
              </div>
            ) : (
              <div>
                <h1 className="text-lg font-bold text-[#FAFAFA]">
                  Clipfy Workspace
                </h1>
                <p className="text-xs text-[#A1A1AA]">
                  Analyze a contentrewards.com campaign to begin
                </p>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {activeCampaign && (
              <button
                type="button"
                onClick={handleRerunResearch}
                disabled={rerunning}
                className="px-3.5 py-2 rounded-lg bg-[#121216] hover:bg-[#18181B] disabled:opacity-50 border border-[#27272A] text-xs font-medium text-[#FAFAFA] flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-[#06B6D4] ${rerunning ? 'animate-spin' : ''}`} />
                {rerunning ? 'Re-running...' : 'Re-run research'}
              </button>
            )}

            <button
              type="button"
              onClick={() => setCopilotOpen((prev) => !prev)}
              className={`px-3.5 py-2 rounded-lg border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                copilotOpen
                  ? 'bg-[#06B6D4]/15 border-[#06B6D4]/40 text-[#06B6D4]'
                  : 'bg-[#121216] border-[#27272A] text-[#FAFAFA] hover:bg-[#18181B]'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              AI Copilot
            </button>
          </div>
        </header>

        {/* Main Workspace Body */}
        <div className="flex-1 p-5 sm:p-8 space-y-6 max-w-6xl w-full mx-auto">
          {workspaceError && (
            <div
              role="alert"
              className="p-3.5 rounded-xl bg-[#F43F5E]/10 border border-[#F43F5E]/30 text-xs text-[#F43F5E]"
            >
              {workspaceError}
            </div>
          )}

          {!activeCampaign ? (
            <div className="bg-[#121216] border border-[#27272A] rounded-2xl p-10 text-center space-y-4">
              <h2 className="text-lg font-semibold text-[#FAFAFA]">
                No Active Campaign Selected
              </h2>
              <p className="text-sm text-[#A1A1AA] max-w-md mx-auto">
                Paste any contentrewards.com campaign URL to automatically unlock reference briefs, audit AI-ban rules, and rank top viral competitor shorts.
              </p>
              <button
                type="button"
                onClick={() => setNewCampaignOpen(true)}
                className="px-5 py-2.5 rounded-lg bg-[#06B6D4] hover:bg-[#0891B2] text-[#09090B] font-semibold text-sm inline-flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Analyze First Campaign
              </button>
            </div>
          ) : (
            <>
              {/* Header AI-Ban Guard Ribbon */}
              {activeCampaign.rules.aiBanned && (
                <div className="px-4 py-3 rounded-xl bg-[#F59E0B]/10 border border-[#F59E0B]/30 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 text-xs text-[#FAFAFA]">
                    <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0" />
                    <span className="font-medium">
                      Original Creator Footage Required (No AI Video)
                    </span>
                  </div>
                  {user.is_admin ? (
                    <span className="text-xs font-semibold text-[#10B981] flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5" />
                      Admin Override Active: Remix Enabled
                    </span>
                  ) : (
                    <span className="text-xs font-medium text-[#F43F5E]">
                      Crayo Remix Disabled for Standard Creators
                    </span>
                  )}
                </div>
              )}

              {/* 4-Card KPI Strip */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-[#121216] border border-[#27272A] rounded-xl p-5 space-y-1">
                  <div className="text-xs text-[#A1A1AA]">Views to Beat (#5)</div>
                  <div className="text-2xl font-mono-num font-bold text-[#06B6D4]">
                    {formatCompact(activeCampaign.kpis.viewsToBeat5th)}
                  </div>
                </div>
                <div className="bg-[#121216] border border-[#27272A] rounded-xl p-5 space-y-1">
                  <div className="text-xs text-[#A1A1AA]">Median of Top Videos</div>
                  <div className="text-2xl font-mono-num font-bold text-[#FAFAFA]">
                    {formatCompact(activeCampaign.kpis.medianViews)}
                  </div>
                </div>
                <div className="bg-[#121216] border border-[#27272A] rounded-xl p-5 space-y-1">
                  <div className="text-xs text-[#A1A1AA]">Best Video</div>
                  <div className="text-2xl font-mono-num font-bold text-[#10B981]">
                    {formatCompact(activeCampaign.kpis.bestVideoViews)}
                  </div>
                </div>
                <div className="bg-[#121216] border border-[#27272A] rounded-xl p-5 space-y-1">
                  <div className="text-xs text-[#A1A1AA]">Avg. Engagement</div>
                  <div className="text-2xl font-mono-num font-bold text-[#FAFAFA]">
                    {activeCampaign.kpis.avgEngagement}%
                  </div>
                </div>
              </div>

              {/* 6 Interactive Tabs */}
              <div
                role="tablist"
                aria-label="Campaign workspace sections"
                className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-[#27272A]"
              >
                {tabs.map((tab) => {
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      role="tab"
                      type="button"
                      aria-selected={isActive}
                      onClick={() => setActiveTab(tab.id)}
                      className={`px-4 py-2.5 text-xs font-semibold rounded-t-lg border-b-2 transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer ${
                        isActive
                          ? 'border-[#06B6D4] text-[#FAFAFA] bg-[#121216]'
                          : 'border-transparent text-[#A1A1AA] hover:text-[#FAFAFA]'
                      }`}
                    >
                      <span>{tab.label}</span>
                      {typeof tab.count === 'number' && (
                        <span className="font-mono-num text-[11px] text-[#71717A]">
                          ({tab.count})
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Tab Content */}
              <div>
                {activeTab === 'rules' && (
                  <RulesAndForecastTab campaign={activeCampaign} user={user} />
                )}
                {activeTab === 'videos' && (
                  <TopVideosTab
                    campaign={activeCampaign}
                    user={user}
                    onCampaignUpdated={(updated) =>
                      setCampaigns((prev) =>
                        prev.map((c) => (c.id === updated.id ? updated : c))
                      )
                    }
                    onOpenRemixModal={(video) => setRemixTarget(video)}
                  />
                )}
                {activeTab === 'studio' && (
                  <CrayoStudioTab
                    campaign={activeCampaign}
                    user={user}
                    onJobStarted={(job, updatedUser) => {
                      setJobs((prev) => [job, ...prev]);
                      setUser(updatedUser);
                    }}
                    onGoToClips={() => setActiveTab('clips')}
                  />
                )}
                {activeTab === 'preflight' && (
                  <PreflightCheckTab campaign={activeCampaign} />
                )}
                {activeTab === 'clips' && <MyClipsTab jobs={jobs} />}
                {activeTab === 'activity' && (
                  <ActivityTab
                    activities={activities}
                    onRefresh={async () => {
                      const res = await api.listActivities();
                      setActivities(res.activities);
                    }}
                  />
                )}
              </div>
            </>
          )}
        </div>
      </main>

      {/* Right Collapsible AI Copilot Drawer */}
      <CopilotDrawer
        open={copilotOpen}
        campaign={activeCampaign}
        onClose={() => setCopilotOpen(false)}
      />

      {/* Modals */}
      <NewCampaignModal
        open={newCampaignOpen}
        onClose={() => setNewCampaignOpen(false)}
        onCreated={async (camp) => {
          setCampaigns((prev) => [camp, ...prev]);
          setActiveCampaignId(camp.id);
          setActiveTab('rules');
          const actRes = await api.listActivities();
          setActivities(actRes.activities);
        }}
      />

      <SettingsModal
        open={settingsModal.open}
        initialFocus={settingsModal.focus}
        user={user}
        onClose={() => setSettingsModal({ open: false, focus: 'general' })}
        onUserUpdated={(u) => setUser(u)}
      />

      {user.is_admin && (
        <AdminPanelModal
          open={adminOpen}
          onClose={() => setAdminOpen(false)}
          onCurrentUserCreditsChanged={(updated) => {
            if (updated.id === user.id) setUser(updated);
          }}
        />
      )}

      {activeCampaign && (
        <RemixModal
          open={Boolean(remixTarget)}
          video={remixTarget}
          campaign={activeCampaign}
          user={user}
          onClose={() => setRemixTarget(null)}
          onJobStarted={(job, updatedUser) => {
            setJobs((prev) => [job, ...prev]);
            setUser(updatedUser);
          }}
          onGoToClips={() => setActiveTab('clips')}
        />
      )}
    </div>
  );
}
