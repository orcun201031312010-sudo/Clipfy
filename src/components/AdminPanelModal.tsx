import React, { useEffect, useState } from 'react';
import {
  Bot,
  KeyRound,
  Loader2,
  Minus,
  Plus,
  Shield,
  Users,
  X,
} from 'lucide-react';
import type { AdminOverview, PublicUser } from '../../shared/types';
import { api } from '../lib/api';

interface AdminPanelModalProps {
  open: boolean;
  onClose: () => void;
  onCurrentUserCreditsChanged?: (user: PublicUser) => void;
}

export function AdminPanelModal({
  open,
  onClose,
  onCurrentUserCreditsChanged,
}: AdminPanelModalProps) {
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [youtubeApiKey, setYoutubeApiKey] = useState('');
  const [apifyApiToken, setApifyApiToken] = useState('');
  const [geminiApiKey, setGeminiApiKey] = useState('');
  const [apifyMp4ActorId, setApifyMp4ActorId] = useState('');
  const [botCookies, setBotCookies] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function loadOverview() {
    setLoading(true);
    setError(null);
    try {
      const data = await api.adminOverview();
      setOverview(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load admin panel.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (open) {
      loadOverview();
    }
  }, [open]);

  if (!open) return null;

  async function handleCreditAdjust(userId: string, delta: number) {
    setFeedback(null);
    try {
      const res = await api.adminAdjustCredits(userId, delta);
      onCurrentUserCreditsChanged?.(res.user);
      await loadOverview();
      setFeedback(`Adjusted credits by ${delta > 0 ? `+${delta}` : delta}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Adjustment failed.');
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
      });
      setYoutubeApiKey('');
      setApifyApiToken('');
      setGeminiApiKey('');
      setApifyMp4ActorId('');
      await loadOverview();
      setFeedback('Saved encrypted system integration keys.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save integrations.');
    }
  }

  async function handleSaveBotSession(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setError(null);
    try {
      const res = await api.adminSaveBotSession(botCookies);
      setBotCookies('');
      await loadOverview();
      setFeedback(`Shared Bot Session ${res.botStatus}: ${res.botStatusMessage}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bot verification failed.');
    }
  }

  async function handleToggleAutoJoin() {
    if (!overview) return;
    const res = await api.adminToggleAutoJoin(!overview.systemStatus.auto_join_enabled);
    setOverview({
      ...overview,
      systemStatus: {
        ...overview.systemStatus,
        auto_join_enabled: res.auto_join_enabled,
      },
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="admin-modal-title"
    >
      <div className="w-full max-w-4xl bg-[#121216] border border-[#27272A] rounded-2xl p-6 space-y-6 my-8">
        <div className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Shield className="w-5 h-5 text-[#06B6D4]" />
            <div>
              <h2 id="admin-modal-title" className="text-lg font-bold text-[#FAFAFA]">
                Admin Control Console
              </h2>
              <p className="text-xs text-[#A1A1AA]">
                Manage creator credits, platform discovery APIs, and Shared Bot auto-join session.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Admin Panel"
            className="p-2 rounded-lg text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-[#18181B] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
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
          <div className="space-y-6">
            {/* Shared Bot Auto-Join Session */}
            <form
              onSubmit={handleSaveBotSession}
              className="p-5 rounded-xl bg-[#09090B] border border-[#27272A] space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <Bot className="w-4 h-4 text-[#06B6D4]" />
                  <h3 className="text-sm font-semibold text-[#FAFAFA]">
                    Shared Bot Content Rewards Auto-Join
                  </h3>
                </div>
                <div className="flex items-center gap-3">
                  <span
                    className={`text-xs font-medium ${
                      overview.systemStatus.botStatus === 'active'
                        ? 'text-[#10B981]'
                        : overview.systemStatus.botStatus === 'expired'
                        ? 'text-[#F59E0B]'
                        : 'text-[#71717A]'
                    }`}
                  >
                    Status: {overview.systemStatus.botStatus}
                  </span>
                  <button
                    type="button"
                    onClick={handleToggleAutoJoin}
                    className={`px-3 py-1 rounded-md text-xs font-medium border cursor-pointer ${
                      overview.systemStatus.auto_join_enabled
                        ? 'bg-[#10B981]/15 border-[#10B981]/30 text-[#10B981]'
                        : 'bg-[#18181B] border-[#27272A] text-[#A1A1AA]'
                    }`}
                  >
                    Auto-Join: {overview.systemStatus.auto_join_enabled ? 'ON' : 'OFF'}
                  </button>
                </div>
              </div>

              {overview.systemStatus.botCookieSummary && (
                <div className="text-xs font-mono-num text-[#A1A1AA]">
                  Bot Cookies: {overview.systemStatus.botCookieSummary}
                  {overview.systemStatus.botStatusMessage
                    ? ` · ${overview.systemStatus.botStatusMessage}`
                    : ''}
                </div>
              )}

              <textarea
                rows={2}
                value={botCookies}
                onChange={(e) => setBotCookies(e.target.value)}
                placeholder="Paste Shared Bot Cookie-Editor JSON array or raw Cookie header..."
                className="w-full px-3 py-2 rounded-lg bg-[#121216] border border-[#27272A] focus:border-[#06B6D4] focus:outline-none text-xs font-mono-num text-[#FAFAFA]"
              />
              <button
                type="submit"
                disabled={!botCookies.trim()}
                className="px-4 py-2 rounded-lg bg-[#06B6D4] hover:bg-[#0891B2] disabled:opacity-50 text-[#09090B] text-xs font-semibold cursor-pointer"
              >
                Verify & Activate Shared Bot
              </button>
            </form>

            {/* System API Integrations */}
            <form
              onSubmit={handleSaveIntegrations}
              className="p-5 rounded-xl bg-[#09090B] border border-[#27272A] space-y-4"
            >
              <div className="flex items-center gap-2">
                <KeyRound className="w-4 h-4 text-[#06B6D4]" />
                <h3 className="text-sm font-semibold text-[#FAFAFA]">
                  System Discovery & Extractor Keys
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
                    className="w-full px-3 py-2 rounded-lg bg-[#121216] border border-[#27272A] text-xs text-[#FAFAFA]"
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
                    className="w-full px-3 py-2 rounded-lg bg-[#121216] border border-[#27272A] text-xs text-[#FAFAFA]"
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
                    className="w-full px-3 py-2 rounded-lg bg-[#121216] border border-[#27272A] text-xs text-[#FAFAFA]"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-xs text-[#A1A1AA] flex justify-between">
                    <span>Apify MP4 Extractor Actor ID</span>
                    <span className="font-mono-num text-[#71717A] truncate max-w-[180px]">
                      {overview.systemStatus.apifyMp4ActorId || 'apify~social-media-video-downloader'}
                    </span>
                  </label>
                  <input
                    type="text"
                    value={apifyMp4ActorId}
                    onChange={(e) => setApifyMp4ActorId(e.target.value)}
                    placeholder="apify~social-media-video-downloader"
                    className="w-full px-3 py-2 rounded-lg bg-[#121216] border border-[#27272A] text-xs text-[#FAFAFA]"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#18181B] hover:bg-[#27272A] border border-[#27272A] text-xs font-semibold text-[#FAFAFA] cursor-pointer"
              >
                Save Encrypted Integrations
              </button>
            </form>

            {/* User Credit Management */}
            <div className="p-5 rounded-xl bg-[#09090B] border border-[#27272A] space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Users className="w-4 h-4 text-[#06B6D4]" />
                  <h3 className="text-sm font-semibold text-[#FAFAFA]">
                    Creator Accounts ({overview.users.length})
                  </h3>
                </div>
                <span className="text-xs text-[#71717A] font-mono-num">
                  {overview.totalCampaigns} campaigns · {overview.totalRemixJobs} jobs
                </span>
              </div>

              <div className="divide-y divide-[#27272A]">
                {overview.users.map((u) => (
                  <div
                    key={u.id}
                    className="py-3 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-[#FAFAFA]">
                        {u.name}{' '}
                        <span className="text-[#71717A] font-normal">
                          ({u.email})
                        </span>
                      </div>
                      <div className="text-[11px] text-[#71717A]">
                        {u.is_admin ? 'Admin' : 'Creator'} · CR: {u.personalCrStatus}
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono-num font-semibold text-[#06B6D4] mr-2">
                        {u.credits} cr
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCreditAdjust(u.id, -10)}
                        aria-label={`Remove 10 credits from ${u.name}`}
                        className="px-2.5 py-1 rounded-md bg-[#18181B] hover:bg-[#27272A] border border-[#27272A] text-xs text-[#FAFAFA] flex items-center gap-1 cursor-pointer"
                      >
                        <Minus className="w-3 h-3" />
                        10
                      </button>
                      <button
                        type="button"
                        onClick={() => handleCreditAdjust(u.id, 10)}
                        aria-label={`Add 10 credits to ${u.name}`}
                        className="px-2.5 py-1 rounded-md bg-[#18181B] hover:bg-[#27272A] border border-[#27272A] text-xs text-[#10B981] flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        10
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
