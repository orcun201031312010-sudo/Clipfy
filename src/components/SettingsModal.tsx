import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CheckCircle2,
  Cookie,
  KeyRound,
  Layers,
  Loader2,
  Plus,
  ReceiptText,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ChannelKit,
  CreditLedgerEntry,
  PublicUser,
  RemixBlueprint,
  RemixDefaults,
} from '../../shared/types';
import { DEFAULT_CRAYO_BASE_URL } from '../../shared/engine';
import { api } from '../lib/api';
import { AnimatedCounter } from './ui/AnimatedCounter';
import { useToast } from './ui/ToastStack';

type SettingsTab = 'integrations' | 'channels' | 'blueprints' | 'ledger';

interface SettingsModalProps {
  open: boolean;
  initialFocus?: 'cookies' | 'general';
  user: PublicUser;
  onClose: () => void;
  onUserUpdated: (user: PublicUser) => void;
}

export function SettingsModal({
  open,
  initialFocus = 'general',
  user,
  onClose,
  onUserUpdated,
}: SettingsModalProps) {
  const { pushToast } = useToast();
  const [activeTab, setActiveTab] = useState<SettingsTab>('integrations');
  const safeRemixDefaults: RemixDefaults = user?.remixDefaults || {
    aspectRatio: '9:16',
    captionStyle: 'bold_hormozi',
    autoIncludeMandatoryHashtags: true,
    autoIncludeRequiredCaption: true,
  };

  // Tab 1: Integrations & Defaults
  const [rawCookies, setRawCookies] = useState('');
  const [crayoKey, setCrayoKey] = useState('');
  const [crayoBaseUrl, setCrayoBaseUrl] = useState(
    user?.crayoBaseUrl || DEFAULT_CRAYO_BASE_URL
  );
  const [defaults, setDefaults] = useState<RemixDefaults>(safeRemixDefaults);
  const [savingCookies, setSavingCookies] = useState(false);
  const [savingCrayo, setSavingCrayo] = useState(false);
  const [testingCrayo, setTestingCrayo] = useState(false);
  const [savingDefaults, setSavingDefaults] = useState(false);

  // Tab 2: Channel Kits
  const [kitName, setKitName] = useState('');
  const [kitPlatform, setKitPlatform] = useState<ChannelKit['platform']>('tiktok');
  const [kitHandle, setKitHandle] = useState('');
  const [kitNiche, setKitNiche] = useState('');
  const [kitBioUrl, setKitBioUrl] = useState('');
  const [savingKit, setSavingKit] = useState(false);

  // Tab 3: Remix Blueprints
  const [bpName, setBpName] = useState('');
  const [bpAspect, setBpAspect] = useState<RemixBlueprint['aspectRatio']>('9:16');
  const [bpCaption, setBpCaption] =
    useState<RemixBlueprint['captionStyle']>('bold_hormozi');
  const [bpTone, setBpTone] =
    useState<RemixBlueprint['hookTone']>('curiosity');
  const [bpLanguage, setBpLanguage] = useState('English');
  const [savingBp, setSavingBp] = useState(false);

  // Tab 4: Credit Ledger
  const [ledger, setLedger] = useState<CreditLedgerEntry[]>([]);
  const [totalSpent, setTotalSpent] = useState(0);
  const [loadingLedger, setLoadingLedger] = useState(false);

  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'err';
    text: string;
  } | null>(null);

  useEffect(() => {
    if (open) {
      setActiveTab('integrations');
      setFeedback(null);
    }
    setCrayoBaseUrl(user?.crayoBaseUrl || DEFAULT_CRAYO_BASE_URL);
    setDefaults(
      user?.remixDefaults || {
        aspectRatio: '9:16',
        captionStyle: 'bold_hormozi',
        autoIncludeMandatoryHashtags: true,
        autoIncludeRequiredCaption: true,
      }
    );
  }, [user?.crayoBaseUrl, user?.remixDefaults, open]);

  useEffect(() => {
    if (open && activeTab === 'ledger') {
      setLoadingLedger(true);
      api
        .getUserLedger()
        .then((res) => {
          setLedger(res.ledger || []);
          setTotalSpent(res.totalSpentCredits || 0);
        })
        .catch(() => {})
        .finally(() => setLoadingLedger(false));
    }
  }, [open, activeTab]);

  async function handleSaveCookies(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setSavingCookies(true);
    try {
      const res = await api.saveCrCookies(rawCookies);
      onUserUpdated(res.user);
      setRawCookies('');
      const ok = res.verificationStatus === 'active';
      setFeedback({ type: ok ? 'ok' : 'err', text: res.message });
      pushToast({
        kind: ok ? 'success' : 'error',
        title: ok ? 'Cookies Verified' : 'Cookie Verification Failed',
        detail: res.message,
      });
    } catch (err) {
      const text = err instanceof Error ? err.message : 'Failed to verify cookies.';
      setFeedback({ type: 'err', text });
      pushToast({ kind: 'error', title: 'Verification Error', detail: text });
    } finally {
      setSavingCookies(false);
    }
  }

  async function handleDisconnectCookies() {
    setFeedback(null);
    const res = await api.clearCrCookies();
    onUserUpdated(res.user);
    const text = 'Disconnected personal Content Rewards cookies.';
    setFeedback({ type: 'ok', text });
    pushToast({ kind: 'info', title: 'Session Cleared', detail: text });
  }

  async function handleSaveCrayo(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setSavingCrayo(true);
    try {
      const res = await api.saveCrayoKey({
        apiKey: crayoKey.trim() || undefined,
        baseUrl: crayoBaseUrl.trim() || DEFAULT_CRAYO_BASE_URL,
      });
      onUserUpdated(res.user);
      setCrayoKey('');
      setCrayoBaseUrl(res.user.crayoBaseUrl || DEFAULT_CRAYO_BASE_URL);
      const text = crayoKey.trim()
        ? `Encrypted Crayo API key and saved endpoint (${
            res.user.crayoBaseUrl || DEFAULT_CRAYO_BASE_URL
          }).`
        : `Saved Crayo API Base URL (${
            res.user.crayoBaseUrl || DEFAULT_CRAYO_BASE_URL
          }).`;
      setFeedback({ type: 'ok', text });
      pushToast({ kind: 'success', title: 'Crayo Settings Saved', detail: text });
    } catch (err) {
      const text = err instanceof Error ? err.message : 'Failed to save Crayo settings.';
      setFeedback({ type: 'err', text });
      pushToast({ kind: 'error', title: 'Save Failed', detail: text });
    } finally {
      setSavingCrayo(false);
    }
  }

  async function handleTestCrayo() {
    setFeedback(null);
    setTestingCrayo(true);
    try {
      const res = await api.testCrayoKey({
        apiKey: crayoKey.trim() || undefined,
        baseUrl: crayoBaseUrl.trim() || DEFAULT_CRAYO_BASE_URL,
      });
      setFeedback({ type: res.ok ? 'ok' : 'err', text: res.message });
      pushToast({
        kind: res.ok ? 'success' : 'error',
        title: res.ok ? 'Crayo Connected' : 'Crayo Test Failed',
        detail: res.message,
      });
    } catch (err) {
      const text = err instanceof Error ? err.message : 'Test failed.';
      setFeedback({ type: 'err', text });
      pushToast({ kind: 'error', title: 'Connection Failed', detail: text });
    } finally {
      setTestingCrayo(false);
    }
  }

  async function handleSaveDefaults(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setSavingDefaults(true);
    try {
      const res = await api.saveRemixDefaults(defaults);
      onUserUpdated(res.user);
      const text = 'Updated default remix preferences.';
      setFeedback({ type: 'ok', text });
      pushToast({ kind: 'success', title: 'Defaults Updated', detail: text });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Save failed.',
      });
    } finally {
      setSavingDefaults(false);
    }
  }

  async function handleAddChannelKit(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setSavingKit(true);
    try {
      const res = await api.saveChannelKit({
        name: kitName,
        platform: kitPlatform,
        handle: kitHandle,
        niche: kitNiche,
        bioUrl: kitBioUrl,
      });
      onUserUpdated(res.user);
      setKitName('');
      setKitHandle('');
      setKitNiche('');
      setKitBioUrl('');
      const text = 'Saved new Channel Kit preset.';
      setFeedback({ type: 'ok', text });
      pushToast({ kind: 'success', title: 'Channel Kit Saved', detail: text });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save channel kit.',
      });
    } finally {
      setSavingKit(false);
    }
  }

  async function handleDeleteKit(id: string) {
    const res = await api.deleteChannelKit(id);
    onUserUpdated(res.user);
    setFeedback({ type: 'ok', text: 'Removed Channel Kit.' });
    pushToast({ kind: 'info', title: 'Channel Kit Removed' });
  }

  async function handleAddBlueprint(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setSavingBp(true);
    try {
      const res = await api.saveBlueprint({
        name: bpName,
        aspectRatio: bpAspect,
        captionStyle: bpCaption,
        hookTone: bpTone,
        targetLanguage: bpLanguage,
      });
      onUserUpdated(res.user);
      setBpName('');
      const text = 'Saved Remix Blueprint preset.';
      setFeedback({ type: 'ok', text });
      pushToast({ kind: 'success', title: 'Blueprint Saved', detail: text });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save blueprint.',
      });
    } finally {
      setSavingBp(false);
    }
  }

  async function handleDeleteBlueprint(id: string) {
    const res = await api.deleteBlueprint(id);
    onUserUpdated(res.user);
    setFeedback({ type: 'ok', text: 'Removed Remix Blueprint.' });
    pushToast({ kind: 'info', title: 'Blueprint Removed' });
  }

  const tabs: { id: SettingsTab; label: string }[] = [
    { id: 'integrations', label: 'Integrations' },
    { id: 'channels', label: `Channel Kits (${(user.channelKits || []).length})` },
    {
      id: 'blueprints',
      label: `Remix Blueprints (${(user.remixBlueprints || []).length})`,
    },
    { id: 'ledger', label: 'Credit Ledger' },
  ];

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
          aria-labelledby="settings-modal-title"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.98 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-3xl bg-[#121216]/95 backdrop-blur-2xl border border-white/15 rounded-t-2xl sm:rounded-2xl p-5 sm:p-6 space-y-5 sm:my-8 max-h-[92vh] overflow-y-auto shadow-[0_24px_80px_rgba(0,0,0,0.85)]"
          >
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2
                  id="settings-modal-title"
                  className="text-lg font-bold text-[#FAFAFA]"
                >
                  Creator Settings &amp; Workspace Presets
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close Settings"
                className="p-2 rounded-lg text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/10 cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* 4-Tab Bar */}
            <div
              role="tablist"
              aria-label="Settings Sections"
              className="flex items-center gap-1.5 overflow-x-auto border-b border-white/10 pb-1"
            >
              {tabs.map((t) => {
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
                        layoutId="settings-tab-beam"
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
              <div
                role="status"
                className={`p-3 rounded-lg text-xs border ${
                  feedback.type === 'ok'
                    ? 'bg-[#10B981]/10 border-[#10B981]/30 text-[#10B981]'
                    : 'bg-[#F43F5E]/10 border-[#F43F5E]/30 text-[#F43F5E]'
                }`}
              >
                {feedback.text}
              </div>
            )}

            {/* TAB 1: INTEGRATIONS & DEFAULTS */}
            {activeTab === 'integrations' && (
              <div className="space-y-5">
                <form
                  onSubmit={handleSaveCookies}
                  className={`p-5 rounded-xl bg-[#09090B]/80 border space-y-3 ${
                    initialFocus === 'cookies' ? 'border-[#06B6D4]/60' : 'border-white/10'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Cookie className="w-4 h-4 text-[#06B6D4]" />
                      <h3 className="text-sm font-semibold text-[#FAFAFA]">
                        Personal Content Rewards Session (Read-Only)
                      </h3>
                    </div>
                    <span
                      className={`text-xs font-medium ${
                        user.personalCrStatus === 'connected'
                          ? 'text-[#10B981]'
                          : user.personalCrStatus === 'expired'
                          ? 'text-[#F59E0B]'
                          : 'text-[#71717A]'
                      }`}
                    >
                      {user.personalCrStatus === 'connected'
                        ? 'Connected'
                        : user.personalCrStatus === 'expired'
                        ? 'Expired'
                        : 'Not Connected'}
                    </span>
                  </div>

                  {user.personalCrCookieSummary && (
                    <div className="flex items-center justify-between gap-2 text-xs text-[#A1A1AA] bg-[#121216] px-3 py-2 rounded-lg border border-white/10">
                      <span className="truncate font-mono-num">
                        Stored: {user.personalCrCookieSummary}
                      </span>
                      <button
                        type="button"
                        onClick={handleDisconnectCookies}
                        className="text-[#F43F5E] hover:underline flex items-center gap-1 shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        Clear
                      </button>
                    </div>
                  )}

                  <textarea
                    id="personal-cr-cookies"
                    rows={3}
                    value={rawCookies}
                    onChange={(e) => setRawCookies(e.target.value)}
                    placeholder='[{"name":"__Host-cr-access-token","value":"..."}] or cr_aid=...; __Host-cr-access-token=...'
                    className="w-full px-3 py-2 rounded-lg bg-[#121216] border border-white/10 focus:border-[#06B6D4] focus:outline-none text-xs font-mono-num text-[#FAFAFA]"
                  />
                  <button
                    type="submit"
                    disabled={savingCookies || !rawCookies.trim()}
                    className="px-4 py-2 rounded-lg bg-[#06B6D4] hover:bg-[#0891B2] disabled:opacity-50 text-[#09090B] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                  >
                    {savingCookies && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    Verify &amp; Save Personal Cookies
                  </button>
                </form>

                <form
                  onSubmit={handleSaveCrayo}
                  className="p-5 rounded-xl bg-[#09090B]/80 border border-white/10 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <KeyRound className="w-4 h-4 text-[#06B6D4]" />
                      <h3 className="text-sm font-semibold text-[#FAFAFA]">
                        Crayo AI Integration
                      </h3>
                    </div>
                    {user.crayoKeyMasked && (
                      <span className="text-xs font-mono-num text-[#10B981]">
                        Saved: {user.crayoKeyMasked}
                      </span>
                    )}
                  </div>

                  <input
                    id="crayo-base-url"
                    type="url"
                    value={crayoBaseUrl}
                    onChange={(e) => setCrayoBaseUrl(e.target.value)}
                    placeholder={DEFAULT_CRAYO_BASE_URL}
                    className="w-full px-3.5 py-2 rounded-lg bg-[#121216] border border-white/10 focus:border-[#06B6D4] focus:outline-none text-xs font-mono-num text-[#FAFAFA]"
                  />

                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      id="crayo-api-key"
                      type="password"
                      value={crayoKey}
                      onChange={(e) => setCrayoKey(e.target.value)}
                      placeholder={
                        user.crayoKeyMasked
                          ? 'Enter a new Crayo API key to rotate...'
                          : 'Paste your crayo_sk_... API key'
                      }
                      className="flex-1 px-3.5 py-2 rounded-lg bg-[#121216] border border-white/10 focus:border-[#06B6D4] focus:outline-none text-xs text-[#FAFAFA]"
                    />
                    <button
                      type="submit"
                      disabled={
                        savingCrayo ||
                        (!crayoKey.trim() &&
                          (crayoBaseUrl.trim() || DEFAULT_CRAYO_BASE_URL) ===
                            (user.crayoBaseUrl || DEFAULT_CRAYO_BASE_URL))
                      }
                      className="px-4 py-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] disabled:opacity-50 border border-white/10 text-xs font-semibold text-[#FAFAFA] cursor-pointer"
                    >
                      {savingCrayo ? 'Saving...' : 'Save'}
                    </button>
                    <button
                      type="button"
                      onClick={handleTestCrayo}
                      disabled={testingCrayo || (!crayoKey.trim() && !user.crayoKeyMasked)}
                      className="px-4 py-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] disabled:opacity-50 border border-white/10 text-xs font-medium text-[#06B6D4] cursor-pointer"
                    >
                      {testingCrayo ? 'Testing...' : 'Test Connection'}
                    </button>
                  </div>
                </form>

                <form
                  onSubmit={handleSaveDefaults}
                  className="p-5 rounded-xl bg-[#09090B]/80 border border-white/10 space-y-4"
                >
                  <h3 className="text-sm font-semibold text-[#FAFAFA]">
                    Default Crayo Remix Settings
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1">
                      <label htmlFor="def-aspect" className="block text-xs text-[#A1A1AA]">
                        Default Aspect Ratio
                      </label>
                      <select
                        id="def-aspect"
                        value={defaults.aspectRatio}
                        onChange={(e) =>
                          setDefaults({
                            ...defaults,
                            aspectRatio: e.target.value as RemixDefaults['aspectRatio'],
                          })
                        }
                        className="w-full px-3 py-2 rounded-lg bg-[#121216] border border-white/10 text-xs text-[#FAFAFA]"
                      >
                        <option value="9:16">9:16 Vertical</option>
                        <option value="1:1">1:1 Square</option>
                        <option value="16:9">16:9 Landscape</option>
                      </select>
                    </div>

                    <div className="space-y-1">
                      <label htmlFor="def-caption" className="block text-xs text-[#A1A1AA]">
                        Default Caption Style
                      </label>
                      <select
                        id="def-caption"
                        value={defaults.captionStyle}
                        onChange={(e) =>
                          setDefaults({
                            ...defaults,
                            captionStyle: e.target.value as RemixDefaults['captionStyle'],
                          })
                        }
                        className="w-full px-3 py-2 rounded-lg bg-[#121216] border border-white/10 text-xs text-[#FAFAFA]"
                      >
                        <option value="bold_hormozi">Bold Hormozi</option>
                        <option value="clean_minimal">Clean Minimal</option>
                        <option value="neon_pop">Neon Pop</option>
                      </select>
                    </div>
                  </div>

                  <button
                    type="submit"
                    disabled={savingDefaults}
                    className="px-4 py-2 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 text-xs font-semibold text-[#FAFAFA] flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981]" />
                    {savingDefaults ? 'Saving...' : 'Save Remix Defaults'}
                  </button>
                </form>
              </div>
            )}

            {/* TAB 2: CHANNEL KITS */}
            {activeTab === 'channels' && (
              <div className="space-y-5">
                <form
                  onSubmit={handleAddChannelKit}
                  className="p-5 rounded-xl bg-[#09090B]/80 border border-white/10 space-y-3"
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#FAFAFA]">
                    <Layers className="w-4 h-4 text-[#06B6D4]" />
                    <span>Add Social Channel Kit</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      value={kitName}
                      onChange={(e) => setKitName(e.target.value)}
                      placeholder="Account Label (e.g. Comedy Shorts Main)"
                      className="px-3 py-2 rounded-lg bg-[#121216] border border-white/10 text-xs text-[#FAFAFA]"
                    />
                    <select
                      value={kitPlatform}
                      onChange={(e) =>
                        setKitPlatform(e.target.value as ChannelKit['platform'])
                      }
                      className="px-3 py-2 rounded-lg bg-[#121216] border border-white/10 text-xs text-[#FAFAFA]"
                    >
                      <option value="tiktok">TikTok</option>
                      <option value="youtube">YouTube Shorts</option>
                      <option value="instagram">Instagram Reels</option>
                    </select>
                    <input
                      type="text"
                      required
                      value={kitHandle}
                      onChange={(e) => setKitHandle(e.target.value)}
                      placeholder="@handle"
                      className="px-3 py-2 rounded-lg bg-[#121216] border border-white/10 text-xs text-[#FAFAFA]"
                    />
                    <input
                      type="text"
                      value={kitNiche}
                      onChange={(e) => setKitNiche(e.target.value)}
                      placeholder="Niche (e.g. Standup, Gaming, Tech)"
                      className="px-3 py-2 rounded-lg bg-[#121216] border border-white/10 text-xs text-[#FAFAFA]"
                    />
                  </div>
                  <input
                    type="url"
                    required
                    value={kitBioUrl}
                    onChange={(e) => setKitBioUrl(e.target.value)}
                    placeholder="Account Bio Link URL (e.g. https://tomsegura.com/special)"
                    className="w-full px-3 py-2 rounded-lg bg-[#121216] border border-white/10 text-xs text-[#FAFAFA]"
                  />
                  <button
                    type="submit"
                    disabled={savingKit}
                    className="px-4 py-2 rounded-lg bg-[#06B6D4] hover:bg-[#0891B2] disabled:opacity-50 text-[#09090B] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Save Channel Kit
                  </button>
                </form>

                <div className="rounded-xl bg-[#09090B]/80 border border-white/10 divide-y divide-white/10">
                  {(user.channelKits || []).length === 0 ? (
                    <div className="p-6 text-center text-xs text-[#71717A]">
                      No Channel Kits saved yet. Add your TikTok, Shorts, or Reels account bio links for 1-click Pre-Flight checks.
                    </div>
                  ) : (
                    (user.channelKits || []).map((kit) => (
                      <div
                        key={kit.id}
                        className="p-4 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-xs font-semibold text-[#FAFAFA]">
                            {kit.name} ·{' '}
                            <span className="text-[#06B6D4]">{kit.handle}</span>
                          </div>
                          <div className="text-[11px] text-[#71717A] truncate">
                            {kit.platform === 'tiktok'
                              ? 'TikTok'
                              : kit.platform === 'youtube'
                              ? 'YouTube Shorts'
                              : 'Instagram Reels'}{' '}
                            · {kit.niche || 'General'} · Bio: {kit.bioUrl}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteKit(kit.id)}
                          aria-label={`Delete channel kit ${kit.name}`}
                          className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-[#F43F5E] hover:bg-white/10 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: REMIX BLUEPRINTS */}
            {activeTab === 'blueprints' && (
              <div className="space-y-5">
                <form
                  onSubmit={handleAddBlueprint}
                  className="p-5 rounded-xl bg-[#09090B]/80 border border-white/10 space-y-3"
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#FAFAFA]">
                    <Sparkles className="w-4 h-4 text-[#06B6D4]" />
                    <span>Create Reusable Remix Blueprint</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required
                      value={bpName}
                      onChange={(e) => setBpName(e.target.value)}
                      placeholder="Preset Name (e.g. French TikTok Hormozi)"
                      className="px-3 py-2 rounded-lg bg-[#121216] border border-white/10 text-xs text-[#FAFAFA] sm:col-span-2"
                    />
                    <select
                      value={bpAspect}
                      onChange={(e) =>
                        setBpAspect(e.target.value as RemixBlueprint['aspectRatio'])
                      }
                      className="px-3 py-2 rounded-lg bg-[#121216] border border-white/10 text-xs text-[#FAFAFA]"
                    >
                      <option value="9:16">9:16 Vertical</option>
                      <option value="1:1">1:1 Square</option>
                      <option value="16:9">16:9 Landscape</option>
                    </select>
                    <select
                      value={bpCaption}
                      onChange={(e) =>
                        setBpCaption(
                          e.target.value as RemixBlueprint['captionStyle']
                        )
                      }
                      className="px-3 py-2 rounded-lg bg-[#121216] border border-white/10 text-xs text-[#FAFAFA]"
                    >
                      <option value="bold_hormozi">Bold Hormozi</option>
                      <option value="clean_minimal">Clean Minimal</option>
                      <option value="neon_pop">Neon Pop</option>
                    </select>
                    <select
                      value={bpTone}
                      onChange={(e) =>
                        setBpTone(e.target.value as RemixBlueprint['hookTone'])
                      }
                      className="px-3 py-2 rounded-lg bg-[#121216] border border-white/10 text-xs text-[#FAFAFA]"
                    >
                      <option value="curiosity">Curiosity Hook</option>
                      <option value="direct_benefit">Direct Benefit Hook</option>
                      <option value="storytime">Storytime Hook</option>
                      <option value="controversial">Controversial Hook</option>
                    </select>
                    <select
                      value={bpLanguage}
                      onChange={(e) => setBpLanguage(e.target.value)}
                      className="px-3 py-2 rounded-lg bg-[#121216] border border-white/10 text-xs text-[#FAFAFA]"
                    >
                      <option value="English">English</option>
                      <option value="French">French</option>
                      <option value="Spanish">Spanish</option>
                      <option value="German">German</option>
                      <option value="Portuguese">Portuguese</option>
                    </select>
                  </div>
                  <button
                    type="submit"
                    disabled={savingBp}
                    className="px-4 py-2 rounded-lg bg-[#06B6D4] hover:bg-[#0891B2] disabled:opacity-50 text-[#09090B] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Save Blueprint
                  </button>
                </form>

                <div className="rounded-xl bg-[#09090B]/80 border border-white/10 divide-y divide-white/10">
                  {(user.remixBlueprints || []).length === 0 ? (
                    <div className="p-6 text-center text-xs text-[#71717A]">
                      No Remix Blueprints saved yet. Save presets for 1-click setup inside the Remix modal.
                    </div>
                  ) : (
                    (user.remixBlueprints || []).map((bp) => (
                      <div
                        key={bp.id}
                        className="p-4 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-xs font-semibold text-[#FAFAFA]">
                            {bp.name}
                          </div>
                          <div className="text-[11px] text-[#71717A]">
                            {bp.aspectRatio} · {bp.captionStyle} · {bp.hookTone} ·{' '}
                            {bp.targetLanguage}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleDeleteBlueprint(bp.id)}
                          aria-label={`Delete blueprint ${bp.name}`}
                          className="p-1.5 rounded-lg text-[#A1A1AA] hover:text-[#F43F5E] hover:bg-white/10 cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* TAB 4: CREDIT LEDGER */}
            {activeTab === 'ledger' && (
              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <div className="p-4 rounded-xl bg-[#09090B]/80 border border-[#06B6D4]/25">
                    <div className="text-xs text-[#A1A1AA]">Available Balance</div>
                    <div className="text-xl font-bold text-[#06B6D4] mt-1">
                      <AnimatedCounter
                        value={user.credits}
                        format="integer"
                        suffix=" credits"
                      />
                    </div>
                  </div>
                  <div className="p-4 rounded-xl bg-[#09090B]/80 border border-white/10">
                    <div className="text-xs text-[#A1A1AA]">Lifetime Spent</div>
                    <div className="text-xl font-bold text-[#FAFAFA] mt-1">
                      <AnimatedCounter
                        value={totalSpent}
                        format="integer"
                        suffix=" credits"
                      />
                    </div>
                  </div>
                </div>

                <div className="rounded-xl bg-[#09090B]/80 border border-white/10 divide-y divide-white/10 max-h-[340px] overflow-y-auto">
                  {loadingLedger ? (
                    <div className="p-6 flex items-center justify-center gap-2 text-xs text-[#A1A1AA]">
                      <Loader2 className="w-4 h-4 animate-spin text-[#06B6D4]" />
                      Loading credit ledger...
                    </div>
                  ) : ledger.length === 0 ? (
                    <div className="p-6 text-center text-xs text-[#71717A]">
                      No credit transactions recorded yet.
                    </div>
                  ) : (
                    ledger.map((entry) => (
                      <div
                        key={entry.id}
                        className="p-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <div className="text-xs font-medium text-[#FAFAFA] flex items-center gap-2">
                            <ReceiptText className="w-3.5 h-3.5 text-[#71717A] shrink-0" />
                            <span className="truncate">{entry.reason}</span>
                          </div>
                          <div className="text-[11px] font-mono-num text-[#71717A]">
                            {new Date(entry.createdAt).toLocaleString()}
                          </div>
                        </div>
                        <span
                          className={`text-xs font-mono-num font-semibold shrink-0 ${
                            entry.delta >= 0 ? 'text-[#10B981]' : 'text-[#F43F5E]'
                          }`}
                        >
                          {entry.delta >= 0 ? `+${entry.delta}` : entry.delta} cr
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
