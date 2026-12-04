import React, { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ChevronDown,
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
import { Sidebar, type MainWorkspaceView } from './components/Sidebar';
import { MobileBottomDock, type DockDestination } from './components/MobileBottomDock';
import { HomeOverviewTab } from './components/HomeOverviewTab';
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
import { CampaignRadarTab } from './components/CampaignRadarTab';
import { EarningsTrackerTab } from './components/EarningsTrackerTab';
import { OfflineIndicator } from './components/PWAInstallButton';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ToastProvider } from './components/ui/ToastStack';
import { SpatialCard3D } from './components/ui/SpatialCard3D';

type WorkspaceTab =
  | 'rules'
  | 'videos'
  | 'studio'
  | 'preflight'
  | 'clips'
  | 'activity';

export default function App() {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [booting, setBooting] = useState(true);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [activeCampaignId, setActiveCampaignId] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<MainWorkspaceView>('home');
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('rules');
  const [jobs, setJobs] = useState<RemixJob[]>([]);
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [totalEarnings, setTotalEarnings] = useState<number>(0);

  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('clipfy_sidebar_collapsed') === 'true';
    }
    return false;
  });

  const toggleSidebarCollapse = useCallback(() => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('clipfy_sidebar_collapsed', String(next));
      } catch {
        // Ignore storage error
      }
      return next;
    });
  }, []);

  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [copilotOpen, setCopilotOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1280 : true
  );

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(min-width: 1280px)');
    const handleChange = (e: MediaQueryListEvent) => {
      if (!e.matches) {
        setCopilotOpen(false);
      }
    };
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);
  const [newCampaignOpen, setNewCampaignOpen] = useState(false);
  const [settingsModal, setSettingsModal] = useState<{
    open: boolean;
    focus: 'cookies' | 'general';
  }>({ open: false, focus: 'general' });
  const [adminOpen, setAdminOpen] = useState(false);
  const [remixTarget, setRemixTarget] = useState<CandidateVideo | null>(null);
  const [rerunning, setRerunning] = useState(false);
  const [workspaceError, setWorkspaceError] = useState<string | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);

  const loadWorkspaceData = useCallback(async () => {
    try {
      const [campRes, jobRes, actRes, trackerRes] = await Promise.all([
        api.listCampaigns(),
        api.listRemixJobs(),
        api.listActivities(),
        api.listTrackerClips().catch(() => ({ totalEstimatedEarnings: 0 })),
      ]);
      const nextCampaigns = Array.isArray(campRes?.campaigns)
        ? campRes.campaigns
        : [];
      const nextJobs = Array.isArray(jobRes?.jobs) ? jobRes.jobs : [];
      const nextActivities = Array.isArray(actRes?.activities)
        ? actRes.activities
        : [];
      setTotalEarnings(
        typeof trackerRes?.totalEstimatedEarnings === 'number'
          ? trackerRes.totalEstimatedEarnings
          : 0
      );

      setCampaigns(nextCampaigns);
      setJobs(nextJobs);
      setActivities(nextActivities);
      setActiveCampaignId((prev) => {
        if (prev && nextCampaigns.some((c) => c?.id === prev)) return prev;
        return nextCampaigns[0]?.id || null;
      });
    } catch (err) {
      setWorkspaceError(
        err instanceof Error ? err.message : 'Failed to load workspace.'
      );
    }
  }, []);

  useEffect(() => {
    testFirestoreConnection();
    let cancelled = false;

    const params = new URLSearchParams(window.location.search);
    const autostart = params.get('autostart') === '1';

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser) {
        try {
          const idToken = await fbUser.getIdToken();
          if (!idToken) {
            throw new Error('Google session token could not be refreshed.');
          }
          const exchanged = await api.exchangeFirebaseToken(idToken);
          if (!exchanged?.token || !exchanged?.user?.id) {
            throw new Error('Sign-in failed to return a valid user profile.');
          }
          if (cancelled) return;
          setAuthToken(exchanged.token);
          setUser(exchanged.user);
          setAuthError(null);
          await syncUserProfileToFirestore(exchanged.user);
          if (!cancelled) setBooting(false);
          return;
        } catch (err) {
          if (cancelled) return;
          setAuthToken(null);
          setUser(null);
          await signOutFirebase();
          setAuthError(
            err instanceof Error
              ? err.message
              : 'Unable to restore your Google session. Please sign in again.'
          );
        }
      }

      if (!getAuthToken() && autostart) {
        try {
          const status = await api.bootstrapStatus();
          if (!status?.hasUsers) {
            const demo = await api.demoAdminLogin();
            if (demo?.token && demo?.user?.id && !cancelled) {
              setAuthToken(demo.token);
              setUser(demo.user);
              setAuthError(null);
            }
          }
        } catch {
          // Ignore autostart failure if already claimed
        }
      }
      if (!cancelled) setBooting(false);
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  const userId = user?.id ?? null;

  useEffect(() => {
    if (userId) {
      loadWorkspaceData();
    }
  }, [userId, loadWorkspaceData]);

  // Poll active remix jobs & user credits for automatic refunds/completion
  useEffect(() => {
    if (!userId) return;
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
        if (Array.isArray(jobRes?.jobs)) setJobs(jobRes.jobs);
        if (Array.isArray(actRes?.activities)) setActivities(actRes.activities);
        if (meRes?.user?.id) setUser(meRes.user);
      } catch {
        // Ignore transient poll error
      }
    }, 2000);

    return () => clearInterval(timer);
  }, [userId, jobs]);

  const activeCampaign =
    campaigns.find((c) => c?.id && c.id === activeCampaignId) || null;

  async function handleRerunResearch() {
    if (!activeCampaign?.id) return;
    setWorkspaceError(null);
    setRerunning(true);
    try {
      const res = await api.rerunCampaign(activeCampaign.id);
      if (res?.campaign?.id) {
        setCampaigns((prev) =>
          prev.map((c) => (c.id === res.campaign.id ? res.campaign : c))
        );
      }
      const actRes = await api.listActivities();
      if (Array.isArray(actRes?.activities)) setActivities(actRes.activities);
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
    setAuthError(null);
    setUser(null);
    setCampaigns([]);
    setJobs([]);
    setActivities([]);
    setActiveCampaignId(null);
    setActiveView('workspace');
  }

  function handleDockNavigate(dest: DockDestination) {
    setWorkspaceError(null);
    if (dest === 'home') {
      setActiveView('home');
    } else if (dest === 'radar') {
      setActiveView('radar');
    } else if (dest === 'tracker') {
      setActiveView('tracker');
    } else if (dest === 'workspace') {
      setActiveView('workspace');
    } else if (dest === 'clips') {
      setActiveView('workspace');
      setActiveTab('clips');
    }
  }

  if (booting) {
    return (
      <div className="min-h-screen bg-[#09090B] text-[#FAFAFA] flex items-center justify-center gap-2.5 text-sm relative overflow-hidden">
        <div className="spatial-aurora" aria-hidden="true" />
        <div className="spatial-cyber-grid" aria-hidden="true" />
        <Loader2 className="w-5 h-5 animate-spin text-[#06B6D4] relative z-10" />
        <span className="relative z-10">Loading Clipfy Creator OS...</span>
      </div>
    );
  }

  if (!user?.id) {
    return (
      <ToastProvider>
        <AuthScreen
          initialError={authError}
          onAuthenticated={(u) => {
            if (u?.id) {
              setAuthError(null);
              setUser(u);
            }
          }}
        />
      </ToastProvider>
    );
  }

  const verifiedVideosCount = Array.isArray(activeCampaign?.videos)
    ? activeCampaign.videos.filter((v) => v.verificationTier !== 'rejected')
        .length
    : 0;

  const tabs: { id: WorkspaceTab; label: string; count?: number }[] = [
    { id: 'rules', label: 'Overview & Rules' },
    {
      id: 'videos',
      label: 'Top Videos',
      count: activeCampaign ? verifiedVideosCount : undefined,
    },
    { id: 'studio', label: 'Crayo Studio' },
    { id: 'preflight', label: 'Pre-Flight Check' },
    { id: 'clips', label: 'My Clips', count: jobs.length },
    { id: 'activity', label: 'Activity', count: activities.length },
  ];

  const canOpenConsole = Boolean(user.is_admin || user.isModerator);

  return (
    <ToastProvider>
      <div className="min-h-screen bg-[#09090B] text-[#FAFAFA] flex relative">
        {/* Global Fixed Non-Interactive Spatial Mesh Backdrop */}
        <div className="pointer-events-none spatial-aurora" aria-hidden="true" />
        <div className="pointer-events-none spatial-cyber-grid" aria-hidden="true" />
        <div className="pointer-events-none spatial-noise" aria-hidden="true" />

        <Sidebar
          user={user}
          campaigns={campaigns}
          activeCampaignId={activeCampaignId}
          activeView={activeView}
          mobileOpen={mobileSidebarOpen}
          collapsed={sidebarCollapsed}
          onToggleCollapse={toggleSidebarCollapse}
          onCloseMobile={() => setMobileSidebarOpen(false)}
          onSelectView={(v) => {
            setActiveView(v);
            setWorkspaceError(null);
          }}
          onSelectCampaign={(id) => {
            setActiveCampaignId(id);
            setActiveView('workspace');
            setActiveTab('rules');
            setWorkspaceError(null);
          }}
          onOpenNewCampaign={() => setNewCampaignOpen(true)}
          onOpenConnectCr={() => setSettingsModal({ open: true, focus: 'cookies' })}
          onOpenSettings={() => setSettingsModal({ open: true, focus: 'general' })}
          onOpenAdmin={() => setAdminOpen(true)}
          onSignOut={handleSignOut}
        />

        {/* Main Content Viewport */}
        <main className="flex-1 min-w-0 flex flex-col relative z-10">
          <OfflineIndicator />

          {/* Top Workspace Header */}
          <header className="px-3.5 sm:px-8 py-2.5 sm:py-3.5 border-b border-white/10 bg-[#09090B]/95 backdrop-blur-xl sticky top-0 z-30 flex items-center justify-between gap-2 sm:gap-3">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
              <button
                type="button"
                onClick={() => setMobileSidebarOpen(true)}
                aria-label="Open navigation menu"
                className="lg:hidden p-2 rounded-lg bg-[#121216]/90 border border-white/10 text-[#FAFAFA] cursor-pointer shrink-0"
              >
                <Menu className="w-4 h-4" />
              </button>

              {activeView === 'home' ? (
                <div className="min-w-0">
                  <h1 className="text-sm sm:text-base font-bold text-[#FAFAFA] truncate">
                    Home Command Center
                  </h1>
                </div>
              ) : activeView === 'radar' ? (
                <div className="min-w-0">
                  <h1 className="text-sm sm:text-base font-bold text-[#FAFAFA] truncate">
                    Campaign ROI Radar
                  </h1>
                </div>
              ) : activeView === 'tracker' ? (
                <div className="min-w-0">
                  <h1 className="text-sm sm:text-base font-bold text-[#FAFAFA] truncate">
                    Earnings &amp; Published Clips
                  </h1>
                </div>
              ) : activeCampaign ? (
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="relative flex items-center">
                    <select
                      value={activeCampaign.id}
                      onChange={(e) => {
                        setActiveCampaignId(e.target.value);
                        setActiveTab('rules');
                      }}
                      aria-label="Switch Campaign"
                      className="appearance-none bg-[#121216]/90 hover:bg-[#18181D] border border-white/10 hover:border-[#06B6D4]/40 rounded-lg pl-3 pr-8 py-1.5 text-xs sm:text-sm font-semibold text-[#FAFAFA] truncate max-w-[190px] sm:max-w-xs cursor-pointer focus:outline-none focus:ring-1 focus:ring-[#06B6D4] transition-colors"
                    >
                      {campaigns.map((c) => (
                        <option key={c.id} value={c.id} className="bg-[#121216] text-[#FAFAFA]">
                          {c.title}
                        </option>
                      ))}
                    </select>
                    <ChevronDown className="w-3.5 h-3.5 text-[#A1A1AA] pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2" />
                  </div>

                  <span
                    className={`hidden sm:inline-flex items-center px-2 py-0.5 rounded text-[11px] font-semibold uppercase tracking-wider shrink-0 ${
                      activeCampaign.status === 'done'
                        ? 'bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/30'
                        : activeCampaign.status === 'partial'
                        ? 'bg-[#F59E0B]/15 text-[#F59E0B] border border-[#F59E0B]/30'
                        : 'bg-[#06B6D4]/15 text-[#06B6D4] border border-[#06B6D4]/30'
                    }`}
                  >
                    {activeCampaign.status}
                  </span>

                  {activeCampaign.url && (
                    <a
                      href={activeCampaign.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hidden md:inline-flex items-center gap-1 text-xs text-[#06B6D4] hover:underline truncate max-w-[200px]"
                      title={activeCampaign.url}
                    >
                      <ExternalLink className="w-3 h-3 shrink-0" />
                      <span className="truncate">{activeCampaign.url.replace(/^https?:\/\//, '')}</span>
                    </a>
                  )}
                </div>
              ) : (
                <div className="min-w-0">
                  <h1 className="text-sm sm:text-base font-bold text-[#FAFAFA] truncate">
                    Campaign Workspace
                  </h1>
                </div>
              )}
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
              {activeView === 'workspace' && activeCampaign && (
                <button
                  type="button"
                  onClick={handleRerunResearch}
                  disabled={rerunning}
                  aria-label="Re-run research"
                  className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-[#121216]/90 hover:bg-white/[0.06] disabled:opacity-50 border border-white/10 text-xs font-medium text-[#FAFAFA] flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 text-[#06B6D4] ${
                      rerunning ? 'animate-spin' : ''
                    }`}
                  />
                  <span className="hidden sm:inline">
                    {rerunning ? 'Re-running...' : 'Re-run'}
                  </span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setCopilotOpen((prev) => !prev)}
                className={`px-2.5 sm:px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                  copilotOpen
                    ? 'bg-[#06B6D4]/15 border-[#06B6D4]/40 text-[#06B6D4]'
                    : 'bg-[#121216]/90 border-white/10 text-[#FAFAFA] hover:bg-white/[0.06]'
                }`}
              >
                <Sparkles className="w-3.5 h-3.5 text-[#06B6D4]" />
                <span className="sm:hidden">Copilot</span>
                <span className="hidden sm:inline">AI Copilot</span>
              </button>
            </div>
          </header>

          {/* Main Workspace Body */}
          <div className="flex-1 p-4 sm:p-8 pb-24 md:pb-8 space-y-6 max-w-6xl w-full mx-auto">
            {workspaceError && (
              <div
                role="alert"
                className="p-3.5 rounded-xl bg-[#F43F5E]/10 border border-[#F43F5E]/30 text-xs text-[#F43F5E]"
              >
                {workspaceError}
              </div>
            )}

            {activeView === 'home' ? (
              <HomeOverviewTab
                user={user}
                campaigns={campaigns}
                jobs={jobs}
                totalEarnings={totalEarnings}
                onSelectCampaign={(id) => {
                  setActiveCampaignId(id);
                  setActiveView('workspace');
                  setActiveTab('rules');
                  setWorkspaceError(null);
                }}
                onNavigateView={(v) => {
                  setActiveView(v);
                  setWorkspaceError(null);
                }}
                onOpenNewCampaign={() => setNewCampaignOpen(true)}
                onOpenSettings={(focus) =>
                  setSettingsModal({ open: true, focus: focus || 'general' })
                }
                onCampaignCreated={async (camp) => {
                  if (!camp?.id) return;
                  setCampaigns((prev) => {
                    const exists = prev.some((c) => c.id === camp.id);
                    return exists
                      ? prev.map((c) => (c.id === camp.id ? camp : c))
                      : [camp, ...prev];
                  });
                  setActiveCampaignId(camp.id);
                  setActiveView('workspace');
                  setActiveTab('rules');
                  const actRes = await api.listActivities();
                  if (Array.isArray(actRes?.activities)) setActivities(actRes.activities);
                }}
              />
            ) : activeView === 'radar' ? (
              <CampaignRadarTab
                onAuditCampaignUrl={async (camp) => {
                  if (!camp?.id) return;
                  setCampaigns((prev) => {
                    const exists = prev.some((c) => c.id === camp.id);
                    return exists
                      ? prev.map((c) => (c.id === camp.id ? camp : c))
                      : [camp, ...prev];
                  });
                  setActiveCampaignId(camp.id);
                  setActiveView('workspace');
                  setActiveTab('rules');
                  const actRes = await api.listActivities();
                  if (Array.isArray(actRes?.activities)) {
                    setActivities(actRes.activities);
                  }
                }}
              />
            ) : activeView === 'tracker' ? (
              <EarningsTrackerTab campaigns={campaigns} user={user} />
            ) : !activeCampaign ? (
              <SpatialCard3D variant="cyan" className="p-8 sm:p-10 text-center space-y-4">
                <h2 className="text-lg font-semibold text-[#FAFAFA]">
                  No Active Campaign Selected
                </h2>
                <p className="text-sm text-[#A1A1AA] max-w-md mx-auto">
                  Paste any contentrewards.com campaign URL to automatically unlock reference briefs, audit AI-ban rules, and rank top viral competitor shorts.
                </p>
                <button
                  type="button"
                  onClick={() => setNewCampaignOpen(true)}
                  className="btn-shimmer px-5 py-2.5 rounded-lg bg-[#06B6D4] hover:bg-[#0891B2] text-[#09090B] font-semibold text-sm inline-flex items-center gap-2 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Analyze First Campaign
                </button>
              </SpatialCard3D>
            ) : (
              <>
                {/* Header AI-Ban Guard Ribbon */}
                {activeCampaign.rules.aiBanned && (
                  <div className="px-4 py-3 rounded-xl bg-[#F59E0B]/10 border border-[#F59E0B]/30 backdrop-blur-md flex flex-wrap items-center justify-between gap-3">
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

                {/* 6 Interactive Spatial Tabs with layoutId beam */}
                <div
                  role="tablist"
                  aria-label="Campaign workspace sections"
                  className="flex items-center gap-1.5 overflow-x-auto pb-1 border-b border-white/10"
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
                        className={`relative z-20 px-4 py-2.5 text-xs font-semibold rounded-t-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5 cursor-pointer ${
                          isActive
                            ? 'text-[#FAFAFA]'
                            : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                        }`}
                      >
                        {isActive && (
                          <motion.span
                            layoutId="workspaceTabBeam"
                            transition={{
                              type: 'spring',
                              stiffness: 420,
                              damping: 32,
                            }}
                            className="pointer-events-none absolute inset-0 rounded-t-lg bg-white/[0.06] border-b-2 border-[#06B6D4] shadow-[0_6px_18px_rgba(6,182,212,0.12)]"
                          />
                        )}
                        <span className="relative z-10">{tab.label}</span>
                        {typeof tab.count === 'number' && (
                          <span className="relative z-10 font-mono-num text-[11px] text-[#71717A]">
                            ({tab.count})
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Tab Content wrapped in ErrorBoundary */}
                <ErrorBoundary>
                  <motion.div
                    key={activeTab}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.12 }}
                  >
                    {activeTab === 'rules' && (
                      <RulesAndForecastTab campaign={activeCampaign} user={user} />
                    )}
                    {activeTab === 'videos' && (
                      <TopVideosTab
                        campaign={activeCampaign}
                        user={user}
                        onCampaignUpdated={(updated) => {
                          if (updated?.id) {
                            setCampaigns((prev) =>
                              prev.map((c) => (c.id === updated.id ? updated : c))
                            );
                          }
                        }}
                        onOpenRemixModal={(video) => setRemixTarget(video)}
                      />
                    )}
                    {activeTab === 'studio' && (
                      <CrayoStudioTab
                        campaign={activeCampaign}
                        user={user}
                        onJobStarted={(job, updatedUser) => {
                          if (job?.id) setJobs((prev) => [job, ...prev]);
                          if (updatedUser?.id) setUser(updatedUser);
                        }}
                        onGoToClips={() => setActiveTab('clips')}
                      />
                    )}
                    {activeTab === 'preflight' && (
                      <PreflightCheckTab campaign={activeCampaign} user={user} />
                    )}
                    {activeTab === 'clips' && (
                      <MyClipsTab
                        jobs={jobs}
                        campaigns={campaigns}
                        onGoToTracker={() => setActiveView('tracker')}
                      />
                    )}
                    {activeTab === 'activity' && (
                      <ActivityTab
                        activities={activities}
                        onRefresh={async () => {
                          const res = await api.listActivities();
                          if (Array.isArray(res?.activities)) {
                            setActivities(res.activities);
                          }
                        }}
                      />
                    )}
                  </motion.div>
                </ErrorBoundary>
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

        {/* Mobile Floating Bottom Dock */}
        <MobileBottomDock
          activeView={activeView}
          activeTab={activeTab}
          hasCampaign={Boolean(activeCampaign)}
          topVideosCount={verifiedVideosCount}
          clipsCount={jobs.length}
          onNavigate={handleDockNavigate}
        />

        {/* Modals */}
        <NewCampaignModal
          open={newCampaignOpen}
          onClose={() => setNewCampaignOpen(false)}
          onCreated={async (camp) => {
            if (!camp?.id) return;
            setCampaigns((prev) => {
              const exists = prev.some((c) => c.id === camp.id);
              return exists
                ? prev.map((c) => (c.id === camp.id ? camp : c))
                : [camp, ...prev];
            });
            setActiveCampaignId(camp.id);
            setActiveView('workspace');
            setActiveTab('rules');
            const actRes = await api.listActivities();
            if (Array.isArray(actRes?.activities)) setActivities(actRes.activities);
          }}
        />

        <SettingsModal
          open={settingsModal.open}
          initialFocus={settingsModal.focus}
          user={user}
          onClose={() => setSettingsModal({ open: false, focus: 'general' })}
          onUserUpdated={(u) => {
            if (u?.id) setUser(u);
          }}
        />

        {canOpenConsole && (
          <AdminPanelModal
            open={adminOpen}
            isAdmin={Boolean(user.is_admin)}
            isModerator={Boolean(user.isModerator)}
            onClose={() => setAdminOpen(false)}
            onCurrentUserCreditsChanged={(updated) => {
              if (updated?.id && updated.id === user?.id) setUser(updated);
            }}
            onCampaignOverridden={loadWorkspaceData}
          />
        )}

        {activeCampaign?.id && (
          <RemixModal
            open={Boolean(remixTarget)}
            video={remixTarget}
            campaign={activeCampaign}
            user={user}
            onClose={() => setRemixTarget(null)}
            onJobsStarted={(newJobs, updatedUser) => {
              if (newJobs.length > 0) setJobs((prev) => [...newJobs, ...prev]);
              if (updatedUser?.id) setUser(updatedUser);
            }}
            onGoToClips={() => {
              setActiveView('workspace');
              setActiveTab('clips');
            }}
          />
        )}
      </div>
    </ToastProvider>
  );
}
