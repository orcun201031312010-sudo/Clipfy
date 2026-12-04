import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Activity,
  Bot,
  CheckCircle2,
  Database,
  KeyRound,
  Loader2,
  Minus,
  Pin,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  AdminOverview,
  PublicUser,
  RadarCampaign,
} from '../../shared/types';
import { api } from '../lib/api';
import { AnimatedCounter } from './ui/AnimatedCounter';
import { useToast } from './ui/ToastStack';

type AdminTab = 'users' | 'bots' | 'campaigns' | 'integrations';

interface AdminPanelModalProps {
  open: boolean;
  isAdmin: boolean;
  isModerator: boolean;
  onClose: () => void;
  onCurrentUserCreditsChanged?: (user: PublicUser) => void;
  onCampaignOverridden?: () => void;
}

export function AdminPanelModal({
  open,
  isAdmin,
  isModerator,
  onClose,
  onCurrentUserCreditsChanged,
  onCampaignOverridden,
}: AdminPanelModalProps) {
  const { pushToast } = useToast();
  const [activeTab, setActiveTab] = useState<AdminTab>(
    isAdmin ? 'users' : 'campaigns'
  );
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Tab 1: Users & Credits
  const [userSearch, setUserSearch] = useState('');
  const [customDeltaByUser, setCustomDeltaByUser] = useState<
    Record<string, { delta: string; note: string }>
  >({});

  // Tab 2: Multi-Bot Pool
  const [newBotLabel, setNewBotLabel] = useState('');
  const [newBotCookies, setNewBotCookies] = useState('');
  const [checkingHealth, setCheckingHealth] = useState(false);

  // Tab 3: Campaign Cache & Overrides
  const [selectedCacheId, setSelectedCacheId] = useState<string | null>(null);
  const [overrideNote, setOverrideNote] = useState('');
  const [overrideHashtags, setOverrideHashtags] = useState('');
  const [overrideBudgetStatus, setOverrideBudgetStatus] = useState('');
  const [overrideCpm, setOverrideCpm] = useState('');
  const [overrideBudgetPct, setOverrideBudgetPct] = useState('');
  const [savingOverride, setSavingOverride] = useState(false);

  // Tab 4: Integrations & Cooldown
  const [youtubeApiKey, setYoutubeApiKey] = useState('');
  const [apifyApiToken, setApifyApiToken] = useState('');
  const [geminiApiKey, setGeminiApiKey] = useState('');
  const [apifyMp4ActorId, setApifyMp4ActorId] = useState('');
  const [cooldownSeconds, setCooldownSeconds] = useState(15);

  async function loadOverview() {
    setLoading(true);
    setError(null);
    try {
      const data = await api.adminOverview();
      setOverview(data);
      setCooldownSeconds(data.systemStatus.researchCooldownSeconds ?? 15);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to load admin console.'
      );
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (open) {
      setActiveTab(isAdmin ? 'users' : 'campaigns');
      setFeedback(null);
      setError(null);
      loadOverview();
    }
  }, [open, isAdmin]);

  function selectCampaignForOverride(camp: RadarCampaign) {
    setSelectedCacheId(camp.id);
    setOverrideNote(camp.adminPinnedNote || '');
    setOverrideHashtags(
      (camp.adminOverrideHashtags || camp.mandatoryHashtags || []).join(' ')
    );
    setOverrideBudgetStatus(camp.adminBudgetStatus || '');
    setOverrideCpm(String(camp.cpmRate ?? 1.5));
    setOverrideBudgetPct(String(camp.budgetRemainingPercent ?? 65));
  }

  async function handleCreditAdjust(
    userId: string,
    delta: number,
    note?: string
  ) {
    setFeedback(null);
    setError(null);
    try {
      const res = await api.adminAdjustCredits(userId, delta, note);
      onCurrentUserCreditsChanged?.(res.user);
      await loadOverview();
      const msg = `Adjusted credits by ${delta >= 0 ? `+${delta}` : delta}${
        note ? ` (${note})` : ''
      }.`;
      setFeedback(msg);
      pushToast({ kind: 'success', title: 'Credits Updated', detail: msg });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Credit adjustment failed.';
      setError(msg);
      pushToast({ kind: 'error', title: 'Adjustment Failed', detail: msg });
    }
  }

  async function handleRoleChange(
    u: PublicUser,
    nextRole: 'admin' | 'moderator' | 'creator'
  ) {
    setFeedback(null);
    setError(null);
    try {
      const res = await api.adminUpdateRole(u.id, {
        is_admin: nextRole === 'admin',
        isModerator: nextRole === 'moderator',
      });
      onCurrentUserCreditsChanged?.(res.user);
      await loadOverview();
      const msg = `Updated ${u.name}'s role to ${nextRole}.`;
      setFeedback(msg);
      pushToast({ kind: 'success', title: 'Role Updated', detail: msg });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Role update failed.';
      setError(msg);
      pushToast({ kind: 'error', title: 'Role Update Failed', detail: msg });
    }
  }

  async function handleAddBot(e: React.FormEvent) {
    e.preventDefault();
    if (!newBotCookies.trim()) return;
    setFeedback(null);
    setError(null);
    try {
      const res = await api.adminAddBot(
        newBotLabel.trim() || 'Shared Bot',
        newBotCookies
      );
      setNewBotLabel('');
      setNewBotCookies('');
      await loadOverview();
      const msg = res.message || 'Added Shared Bot to failover pool.';
      setFeedback(msg);
      pushToast({ kind: 'success', title: 'Bot Added', detail: msg });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to add bot.';
      setError(msg);
      pushToast({ kind: 'error', title: 'Bot Add Failed', detail: msg });
    }
  }

  async function handleDeleteBot(id: string) {
    setFeedback(null);
    setError(null);
    try {
      await api.adminDeleteBot(id);
      await loadOverview();
      const msg = 'Removed bot session from failover pool.';
      setFeedback(msg);
      pushToast({ kind: 'info', title: 'Bot Removed', detail: msg });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove bot.');
    }
  }

  async function handleHealthCheckBots() {
    setCheckingHealth(true);
    setFeedback(null);
    setError(null);
    try {
      const res = await api.adminHealthCheckBots();
      await loadOverview();
      const activeCount = res.botPool.filter((b) => b.status === 'active').length;
      const msg = `Verified ${res.checkedCount} bot(s): ${activeCount} active and ready for failover.`;
      setFeedback(msg);
      pushToast({ kind: 'success', title: 'Pool Verified', detail: msg });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Health check failed.');
    } finally {
      setCheckingHealth(false);
    }
  }

  async function handleToggleAutoJoin() {
    if (!overview) return;
    try {
      const res = await api.adminToggleAutoJoin(
        !overview.systemStatus.auto_join_enabled
      );
      setOverview({
        ...overview,
        systemStatus: {
          ...overview.systemStatus,
          auto_join_enabled: res.auto_join_enabled,
        },
      });
      pushToast({
        kind: 'info',
        title: `Auto-Join ${res.auto_join_enabled ? 'Enabled' : 'Paused'}`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Toggle failed.');
    }
  }

  async function handleSaveCampaignOverride(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedCacheId) return;
    setSavingOverride(true);
    setFeedback(null);
    setError(null);
    try {
      await api.adminOverrideCampaign(selectedCacheId, {
        adminPinnedNote: overrideNote,
        adminOverrideHashtags: overrideHashtags,
        adminBudgetStatus: overrideBudgetStatus,
        cpmRate: overrideCpm ? Number(overrideCpm) : undefined,
        budgetRemainingPercent: overrideBudgetPct
          ? Number(overrideBudgetPct)
          : undefined,
      });
      await loadOverview();
      onCampaignOverridden?.();
      const msg = 'Saved campaign override across cached workspace briefs.';
      setFeedback(msg);
      pushToast({ kind: 'success', title: 'Override Published', detail: msg });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Override save failed.');
    } finally {
      setSavingOverride(false);
    }
  }

  async function handleSaveIntegrations(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setError(null);
    try {
      await api.adminSaveIntegrations({
        youtubeApiKey: youtubeApiKey || undefined,
        apifyApiToken: apifyApiToken || undefined,
        geminiApiKey: geminiApiKey || undefined,
        apifyMp4ActorId: apifyMp4ActorId || undefined,
        researchCooldownSeconds: cooldownSeconds,
      });
      setYoutubeApiKey('');
      setApifyApiToken('');
      setGeminiApiKey('');
      setApifyMp4ActorId('');
      await loadOverview();
      const msg = 'Saved encrypted system integrations & cooldown settings.';
      setFeedback(msg);
      pushToast({ kind: 'success', title: 'Integrations Saved', detail: msg });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Failed to save integrations.'
      );
    }
  }

  const tabs: { id: AdminTab; label: string; visible: boolean }[] = [
    { id: 'users', label: 'Users & Credits', visible: isAdmin },
    { id: 'bots', label: 'Multi-Bot Pool', visible: isAdmin },
    {
      id: 'campaigns',
      label: 'Campaign Cache & Rules',
      visible: isAdmin || isModerator,
    },
    { id: 'integrations', label: 'API & Rate Limits', visible: isAdmin },
  ];

  const filteredUsers = (overview?.users || []).filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)
    );
  });

  const activeBotCount = (overview?.botPool || []).filter(
    (b) => b.status === 'active'
  ).length;

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-md overflow-y-auto"
          role="dialog"
          aria-modal="true"
          aria-labelledby="admin-modal-title"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-5xl bg-[#121216]/95 backdrop-blur-2xl border border-white/15 rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 space-y-5 sm:my-8 max-h-[92vh] overflow-y-auto shadow-[0_24px_80px_rgba(0,0,0,0.85)]"
          >
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-[#06B6D4]/15 border border-[#06B6D4]/30 flex items-center justify-center text-[#06B6D4] shrink-0">
                  <Shield className="w-4 h-4" />
                </div>
                <div>
                  <h2
                    id="admin-modal-title"
                    className="text-lg font-bold text-[#FAFAFA]"
                  >
                    Admin Control Console
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Admin Panel"
                className="p-2 rounded-lg text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/10 cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* 4-Tab Navigation */}
            <div
              role="tablist"
              aria-label="Admin Console Sections"
              className="flex items-center gap-1.5 overflow-x-auto border-b border-white/10 pb-1"
            >
              {tabs
                .filter((t) => t.visible)
                .map((t) => {
                  const active = activeTab === t.id;
                  return (
                    <button
                      key={t.id}
                      role="tab"
                      type="button"
                      aria-selected={active}
                      onClick={() => setActiveTab(t.id)}
                      className={`relative px-3.5 py-2 text-xs font-semibold rounded-t-lg transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'text-[#FAFAFA]'
                          : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="admin-tab-beam"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-t-lg bg-white/[0.06] border-b-2 border-[#06B6D4]"
                        />
                      )}
                      <span className="relative z-10">{t.label}</span>
                    </button>
                  );
                })}
            </div>

            {feedback && (
              <div className="p-3 rounded-lg bg-[#10B981]/10 border border-[#10B981]/30 text-xs text-[#10B981]">
                {feedback}
              </div>
            )}
            {error && (
              <div className="p-3 rounded-lg bg-[#F43F5E]/10 border border-[#F43F5E]/30 text-xs text-[#F43F5E]">
                {error}
              </div>
            )}

            {loading && !overview ? (
              <div className="py-12 flex items-center justify-center gap-2 text-xs text-[#A1A1AA]">
                <Loader2 className="w-4 h-4 animate-spin text-[#06B6D4]" />
                Loading admin overview...
              </div>
            ) : overview ? (
              <>
                {/* TAB 1: USERS & CREDITS */}
                {activeTab === 'users' && isAdmin && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="relative flex-1 min-w-[220px]">
                        <Search className="w-3.5 h-3.5 text-[#71717A] absolute left-3 top-2.5" />
                        <input
                          type="text"
                          value={userSearch}
                          onChange={(e) => setUserSearch(e.target.value)}
                          placeholder="Filter creators by name or email..."
                          className="w-full pl-8 pr-3 py-2 rounded-lg bg-[#09090B]/90 border border-white/10 focus:border-[#06B6D4] focus:outline-none text-xs text-[#FAFAFA]"
                        />
                      </div>
                      <div className="text-xs font-mono-num text-[#71717A]">
                        {overview.users.length} users · {overview.totalCampaigns} campaigns ·{' '}
                        {overview.totalRemixJobs} remixes
                      </div>
                    </div>

                    <div className="divide-y divide-white/10 rounded-xl bg-[#09090B]/80 border border-white/10">
                      {filteredUsers.map((u) => {
                        const currentRole = u.is_admin
                          ? 'admin'
                          : u.isModerator
                          ? 'moderator'
                          : 'creator';
                        const customInput = customDeltaByUser[u.id] || {
                          delta: '25',
                          note: '',
                        };

                        return (
                          <div
                            key={u.id}
                            className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="text-sm font-semibold text-[#FAFAFA] flex flex-wrap items-center gap-2">
                                <span>{u.name}</span>
                                <span className="text-xs text-[#71717A] font-normal">
                                  {u.email}
                                </span>
                              </div>
                              <div className="text-[11px] text-[#A1A1AA] font-mono-num">
                                CR: {u.personalCrStatus} · Remixes: {u.remixedCount ?? 0} ·
                                Spent: {u.totalSpentCredits ?? 0} cr
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              <select
                                aria-label={`Role for ${u.name}`}
                                value={currentRole}
                                onChange={(e) =>
                                  handleRoleChange(
                                    u,
                                    e.target.value as 'admin' | 'moderator' | 'creator'
                                  )
                                }
                                className="px-2.5 py-1.5 rounded-lg bg-[#121216] border border-white/10 text-xs text-[#FAFAFA]"
                              >
                                <option value="creator">Creator</option>
                                <option value="moderator">Moderator</option>
                                <option value="admin">Admin</option>
                              </select>

                              <span className="text-xs font-mono-num font-semibold text-[#06B6D4] px-2">
                                {u.credits} cr
                              </span>

                              <button
                                type="button"
                                onClick={() => handleCreditAdjust(u.id, -10)}
                                aria-label={`Remove 10 credits from ${u.name}`}
                                className="px-2 py-1.5 rounded-md bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-xs text-[#FAFAFA] flex items-center gap-1 cursor-pointer"
                              >
                                <Minus className="w-3 h-3" />
                                10
                              </button>
                              <button
                                type="button"
                                onClick={() => handleCreditAdjust(u.id, 10)}
                                aria-label={`Add 10 credits to ${u.name}`}
                                className="px-2 py-1.5 rounded-md bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-xs text-[#10B981] flex items-center gap-1 cursor-pointer"
                              >
                                <Plus className="w-3 h-3" />
                                10
                              </button>

                              <div className="flex items-center gap-1.5">
                                <input
                                  type="number"
                                  aria-label={`Custom credit delta for ${u.name}`}
                                  value={customInput.delta}
                                  onChange={(e) =>
                                    setCustomDeltaByUser((prev) => ({
                                      ...prev,
                                      [u.id]: {
                                        ...customInput,
                                        delta: e.target.value,
                                      },
                                    }))
                                  }
                                  className="w-16 px-2 py-1.5 rounded-md bg-[#121216] border border-white/10 text-xs font-mono-num text-[#FAFAFA]"
                                />
                                <input
                                  type="text"
                                  placeholder="Reason note..."
                                  aria-label={`Adjustment reason for ${u.name}`}
                                  value={customInput.note}
                                  onChange={(e) =>
                                    setCustomDeltaByUser((prev) => ({
                                      ...prev,
                                      [u.id]: {
                                        ...customInput,
                                        note: e.target.value,
                                      },
                                    }))
                                  }
                                  className="w-28 px-2 py-1.5 rounded-md bg-[#121216] border border-white/10 text-xs text-[#FAFAFA]"
                                />
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleCreditAdjust(
                                      u.id,
                                      Number(customInput.delta),
                                      customInput.note
                                    )
                                  }
                                  className="px-2.5 py-1.5 rounded-md bg-[#06B6D4] hover:bg-[#0891B2] text-[#09090B] text-xs font-semibold cursor-pointer"
                                >
                                  Apply
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* TAB 2: MULTI-BOT POOL */}
                {activeTab === 'bots' && isAdmin && (
                  <div className="space-y-5">
                    <div className="p-4 rounded-xl bg-[#09090B]/80 border border-white/10 flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="text-sm font-semibold text-[#FAFAFA] flex items-center gap-2">
                          <Bot className="w-4 h-4 text-[#06B6D4]" />
                          Failover Shared Bot Pool ({activeBotCount}/{overview.botPool.length} active)
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleHealthCheckBots}
                          disabled={checkingHealth || overview.botPool.length === 0}
                          className="px-3 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] disabled:opacity-50 border border-white/10 text-xs font-medium text-[#FAFAFA] flex items-center gap-1.5 cursor-pointer"
                        >
                          <RefreshCw
                            className={`w-3.5 h-3.5 text-[#06B6D4] ${
                              checkingHealth ? 'animate-spin' : ''
                            }`}
                          />
                          Run Health Check
                        </button>

                        <button
                          type="button"
                          onClick={handleToggleAutoJoin}
                          className={`px-3 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                            overview.systemStatus.auto_join_enabled
                              ? 'bg-[#10B981]/15 border-[#10B981]/30 text-[#10B981]'
                              : 'bg-white/[0.04] border-white/10 text-[#A1A1AA]'
                          }`}
                        >
                          Auto-Join: {overview.systemStatus.auto_join_enabled ? 'ON' : 'OFF'}
                        </button>
                      </div>
                    </div>

                    {/* Bot Pool Table */}
                    <div className="rounded-xl bg-[#09090B]/80 border border-white/10 divide-y divide-white/10">
                      {overview.botPool.length === 0 ? (
                        <div className="p-6 text-center text-xs text-[#71717A]">
                          No Shared Bots in pool yet. Add a Content Rewards cookie session below.
                        </div>
                      ) : (
                        overview.botPool.map((bot) => (
                          <div
                            key={bot.id}
                            className="p-4 flex flex-wrap items-center justify-between gap-3"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex items-center gap-2 text-xs font-semibold text-[#FAFAFA]">
                                <span>{bot.label}</span>
                                <span
                                  className={
                                    bot.status === 'active'
                                      ? 'text-[#10B981]'
                                      : bot.status === 'rate_limited'
                                      ? 'text-[#F59E0B]'
                                      : 'text-[#F43F5E]'
                                  }
                                >
                                  · {bot.status}
                                </span>
                              </div>
                              <div className="text-[11px] font-mono-num text-[#71717A] truncate max-w-xl">
                                {bot.cookieSummary} · Joins: {bot.successCount}
                                {bot.lastError ? ` · ${bot.lastError}` : ''}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleDeleteBot(bot.id)}
                              aria-label={`Delete bot ${bot.label}`}
                              className="p-2 rounded-lg text-[#A1A1AA] hover:text-[#F43F5E] hover:bg-white/10 cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        ))
                      )}
                    </div>

                    {/* Add New Bot Form */}
                    <form
                      onSubmit={handleAddBot}
                      className="p-5 rounded-xl bg-[#09090B]/80 border border-white/10 space-y-3"
                    >
                      <div className="text-xs font-semibold text-[#FAFAFA]">
                        Add Bot Session to Pool
                      </div>
                      <input
                        type="text"
                        value={newBotLabel}
                        onChange={(e) => setNewBotLabel(e.target.value)}
                        placeholder="Bot Label (e.g. Failover Bot #2)"
                        className="w-full px-3 py-2 rounded-lg bg-[#121216] border border-white/10 text-xs text-[#FAFAFA]"
                      />
                      <textarea
                        rows={3}
                        value={newBotCookies}
                        onChange={(e) => setNewBotCookies(e.target.value)}
                        placeholder="Paste Cookie-Editor JSON array or raw Cookie header..."
                        className="w-full px-3 py-2 rounded-lg bg-[#121216] border border-white/10 text-xs font-mono-num text-[#FAFAFA]"
                      />
                      <button
                        type="submit"
                        disabled={!newBotCookies.trim()}
                        className="px-4 py-2 rounded-lg bg-[#06B6D4] hover:bg-[#0891B2] disabled:opacity-50 text-[#09090B] text-xs font-semibold cursor-pointer"
                      >
                        Verify &amp; Add Bot to Pool
                      </button>
                    </form>
                  </div>
                )}

                {/* TAB 3: CAMPAIGN CACHE & RULES OVERRIDES */}
                {activeTab === 'campaigns' && (isAdmin || isModerator) && (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                    <div className="rounded-xl bg-[#09090B]/80 border border-white/10 divide-y divide-white/10 max-h-[420px] overflow-y-auto">
                      {overview.cachedCampaigns.map((camp) => {
                        const selected = selectedCacheId === camp.id;
                        return (
                          <button
                            key={camp.id}
                            type="button"
                            onClick={() => selectCampaignForOverride(camp)}
                            className={`w-full text-left p-4 transition-colors cursor-pointer ${
                              selected
                                ? 'bg-[#06B6D4]/10 border-l-2 border-[#06B6D4]'
                                : 'hover:bg-white/[0.04]'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-[#FAFAFA] truncate">
                                {camp.title}
                              </span>
                              <span className="text-xs font-mono-num text-[#06B6D4] shrink-0">
                                Score {camp.opportunityScore}
                              </span>
                            </div>
                            <div className="text-[11px] font-mono-num text-[#71717A] mt-1">
                              CPM ${camp.cpmRate.toFixed(2)} · Budget{' '}
                              {camp.budgetRemainingPercent ?? 65}% ·{' '}
                              {camp.adminPinnedNote ? 'Pinned Note Active' : 'No override'}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <form
                      onSubmit={handleSaveCampaignOverride}
                      className="p-5 rounded-xl bg-[#09090B]/80 border border-white/10 space-y-3"
                    >
                      <div className="flex items-center gap-2 text-sm font-semibold text-[#FAFAFA]">
                        <Pin className="w-4 h-4 text-[#06B6D4]" />
                        <span>Pin Rules &amp; Economics Override</span>
                      </div>

                      {!selectedCacheId ? (
                        <p className="text-xs text-[#71717A] py-8">
                          Select a cached campaign on the left to edit pinned creator notes, override mandatory hashtags, or mark budget status.
                        </p>
                      ) : (
                        <>
                          <div className="space-y-1">
                            <label className="block text-xs text-[#A1A1AA]">
                              Pinned Admin Note (Displayed on Brief Tab)
                            </label>
                            <textarea
                              rows={2}
                              value={overrideNote}
                              onChange={(e) => setOverrideNote(e.target.value)}
                              placeholder="e.g. Verified payout active — avoid mentioning competitor brands"
                              className="w-full px-3 py-2 rounded-lg bg-[#121216] border border-white/10 text-xs text-[#FAFAFA]"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="block text-xs text-[#A1A1AA]">
                              Override Mandatory Hashtags (Space or comma separated)
                            </label>
                            <input
                              type="text"
                              value={overrideHashtags}
                              onChange={(e) => setOverrideHashtags(e.target.value)}
                              placeholder="#BrandTag #CampaignTag"
                              className="w-full px-3 py-2 rounded-lg bg-[#121216] border border-white/10 text-xs text-[#FAFAFA]"
                            />
                          </div>

                          <div className="grid grid-cols-3 gap-2">
                            <div className="space-y-1">
                              <label className="block text-[11px] text-[#A1A1AA]">
                                Budget Flag
                              </label>
                              <input
                                type="text"
                                value={overrideBudgetStatus}
                                onChange={(e) => setOverrideBudgetStatus(e.target.value)}
                                placeholder="Healthy / Low <15%"
                                className="w-full px-2.5 py-1.5 rounded-lg bg-[#121216] border border-white/10 text-xs text-[#FAFAFA]"
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="block text-[11px] text-[#A1A1AA]">
                                CPM ($)
                              </label>
                              <input
                                type="number"
                                step="0.1"
                                value={overrideCpm}
                                onChange={(e) => setOverrideCpm(e.target.value)}
                                className="w-full px-2.5 py-1.5 rounded-lg bg-[#121216] border border-white/10 text-xs font-mono-num text-[#FAFAFA]"
                              />
                            </div>
                            <div className="space-y-1">
                              <label className="block text-[11px] text-[#A1A1AA]">
                                Budget %
                              </label>
                              <input
                                type="number"
                                min={0}
                                max={100}
                                value={overrideBudgetPct}
                                onChange={(e) => setOverrideBudgetPct(e.target.value)}
                                className="w-full px-2.5 py-1.5 rounded-lg bg-[#121216] border border-white/10 text-xs font-mono-num text-[#FAFAFA]"
                              />
                            </div>
                          </div>

                          <button
                            type="submit"
                            disabled={savingOverride}
                            className="px-4 py-2 rounded-lg bg-[#06B6D4] hover:bg-[#0891B2] disabled:opacity-50 text-[#09090B] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            {savingOverride ? 'Saving Override...' : 'Save Global Override'}
                          </button>
                        </>
                      )}
                    </form>
                  </div>
                )}

                {/* TAB 4: API INTEGRATIONS, TELEMETRY & RATE LIMITS */}
                {activeTab === 'integrations' && isAdmin && (
                  <div className="space-y-5">
                    {/* Telemetry Counters */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="p-4 rounded-xl bg-[#09090B]/80 border border-white/10">
                        <div className="text-xs text-[#A1A1AA] flex items-center gap-1.5">
                          <Activity className="w-3.5 h-3.5 text-[#06B6D4]" />
                          Gemini API Calls
                        </div>
                        <div className="text-xl font-bold text-[#FAFAFA] mt-1">
                          <AnimatedCounter
                            value={overview.systemStatus.telemetry.geminiCalls}
                            format="integer"
                          />
                        </div>
                      </div>
                      <div className="p-4 rounded-xl bg-[#09090B]/80 border border-white/10">
                        <div className="text-xs text-[#A1A1AA] flex items-center gap-1.5">
                          <Database className="w-3.5 h-3.5 text-[#10B981]" />
                          Global Cache Hits (&lt;6h)
                        </div>
                        <div className="text-xl font-bold text-[#10B981] mt-1">
                          <AnimatedCounter
                            value={overview.systemStatus.telemetry.cacheHits}
                            format="integer"
                          />
                        </div>
                      </div>
                      <div className="p-4 rounded-xl bg-[#09090B]/80 border border-white/10">
                        <div className="text-xs text-[#A1A1AA] flex items-center gap-1.5">
                          <Users className="w-3.5 h-3.5 text-[#F59E0B]" />
                          Crayo Jobs Queued
                        </div>
                        <div className="text-xl font-bold text-[#FAFAFA] mt-1">
                          <AnimatedCounter
                            value={overview.systemStatus.telemetry.crayoJobs}
                            format="integer"
                          />
                        </div>
                      </div>
                    </div>

                    <form
                      onSubmit={handleSaveIntegrations}
                      className="p-5 rounded-xl bg-[#09090B]/80 border border-white/10 space-y-4"
                    >
                      <div className="flex items-center gap-2">
                        <KeyRound className="w-4 h-4 text-[#06B6D4]" />
                        <h3 className="text-sm font-semibold text-[#FAFAFA]">
                          System Discovery Keys &amp; Cooldown Controls
                        </h3>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div className="space-y-1">
                          <label className="text-xs text-[#A1A1AA] flex justify-between">
                            <span>YouTube Data API v3 Key</span>
                            <span className="font-mono-num text-[#71717A]">
                              {overview.systemStatus.youtubeKeyMasked || 'Not set'}
                            </span>
                          </label>
                          <input
                            type="password"
                            value={youtubeApiKey}
                            onChange={(e) => setYoutubeApiKey(e.target.value)}
                            placeholder="AIza..."
                            className="w-full px-3 py-2 rounded-lg bg-[#121216] border border-white/10 text-xs text-[#FAFAFA]"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-xs text-[#A1A1AA] flex justify-between">
                            <span>Apify API Token</span>
                            <span className="font-mono-num text-[#71717A]">
                              {overview.systemStatus.apifyTokenMasked || 'Not set'}
                            </span>
                          </label>
                          <input
                            type="password"
                            value={apifyApiToken}
                            onChange={(e) => setApifyApiToken(e.target.value)}
                            placeholder="apify_api_..."
                            className="w-full px-3 py-2 rounded-lg bg-[#121216] border border-white/10 text-xs text-[#FAFAFA]"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-xs text-[#A1A1AA] flex justify-between">
                            <span>Gemini API Key Override</span>
                            <span className="font-mono-num text-[#71717A]">
                              {overview.systemStatus.geminiKeyMasked || 'Using Secrets'}
                            </span>
                          </label>
                          <input
                            type="password"
                            value={geminiApiKey}
                            onChange={(e) => setGeminiApiKey(e.target.value)}
                            placeholder="Optional override..."
                            className="w-full px-3 py-2 rounded-lg bg-[#121216] border border-white/10 text-xs text-[#FAFAFA]"
                          />
                        </div>

                        <div className="space-y-1">
                          <label className="text-xs text-[#A1A1AA] flex justify-between">
                            <span>Apify MP4 Extractor Actor ID</span>
                            <span className="font-mono-num text-[#71717A] truncate max-w-[160px]">
                              {overview.systemStatus.apifyMp4ActorId}
                            </span>
                          </label>
                          <input
                            type="text"
                            value={apifyMp4ActorId}
                            onChange={(e) => setApifyMp4ActorId(e.target.value)}
                            placeholder="apify~social-media-video-downloader"
                            className="w-full px-3 py-2 rounded-lg bg-[#121216] border border-white/10 text-xs text-[#FAFAFA]"
                          />
                        </div>

                        <div className="space-y-1 sm:col-span-2">
                          <label
                            htmlFor="admin-cooldown-sec"
                            className="text-xs text-[#A1A1AA] flex justify-between"
                          >
                            <span>Per-User Live Research Cooldown (Seconds)</span>
                            <span className="font-mono-num text-[#06B6D4]">
                              {cooldownSeconds}s
                            </span>
                          </label>
                          <input
                            id="admin-cooldown-sec"
                            type="number"
                            min={0}
                            max={300}
                            value={cooldownSeconds}
                            onChange={(e) =>
                              setCooldownSeconds(Math.max(0, Number(e.target.value) || 0))
                            }
                            className="w-full px-3 py-2 rounded-lg bg-[#121216] border border-white/10 text-xs font-mono-num text-[#FAFAFA]"
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        className="px-4 py-2 rounded-lg bg-[#06B6D4] hover:bg-[#0891B2] text-[#09090B] text-xs font-semibold cursor-pointer"
                      >
                        Save Encrypted Integrations &amp; Cooldown
                      </button>
                    </form>
                  </div>
                )}
              </>
            ) : null}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
