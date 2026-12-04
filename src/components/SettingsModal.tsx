import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cookie,
  KeyRound,
  Loader2,
  Trash2,
  X,
} from 'lucide-react';
import type { PublicUser, RemixDefaults } from '../../shared/types';
import { DEFAULT_CRAYO_BASE_URL } from '../../shared/engine';
import { api } from '../lib/api';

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
  const [rawCookies, setRawCookies] = useState('');
  const [crayoKey, setCrayoKey] = useState('');
  const [crayoBaseUrl, setCrayoBaseUrl] = useState(
    user.crayoBaseUrl || DEFAULT_CRAYO_BASE_URL
  );
  const [defaults, setDefaults] = useState<RemixDefaults>(user.remixDefaults);
  const [savingCookies, setSavingCookies] = useState(false);
  const [savingCrayo, setSavingCrayo] = useState(false);
  const [testingCrayo, setTestingCrayo] = useState(false);
  const [savingDefaults, setSavingDefaults] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  useEffect(() => {
    setCrayoBaseUrl(user.crayoBaseUrl || DEFAULT_CRAYO_BASE_URL);
    setDefaults(user.remixDefaults);
  }, [user.crayoBaseUrl, user.remixDefaults, open]);

  if (!open) return null;

  async function handleSaveCookies(e: React.FormEvent) {
    e.preventDefault();
    setFeedback(null);
    setSavingCookies(true);
    try {
      const res = await api.saveCrCookies(rawCookies);
      onUserUpdated(res.user);
      setRawCookies('');
      setFeedback({
        type: res.verificationStatus === 'active' ? 'ok' : 'err',
        text: res.message,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to verify cookies.',
      });
    } finally {
      setSavingCookies(false);
    }
  }

  async function handleDisconnectCookies() {
    setFeedback(null);
    const res = await api.clearCrCookies();
    onUserUpdated(res.user);
    setFeedback({ type: 'ok', text: 'Disconnected personal Content Rewards cookies.' });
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
      setFeedback({
        type: 'ok',
        text: crayoKey.trim()
          ? `Encrypted Crayo API key and saved endpoint (${res.user.crayoBaseUrl || DEFAULT_CRAYO_BASE_URL}).`
          : `Saved Crayo API Base URL (${res.user.crayoBaseUrl || DEFAULT_CRAYO_BASE_URL}).`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to save Crayo settings.',
      });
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
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Test failed.',
      });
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
      setFeedback({ type: 'ok', text: 'Updated default remix preferences.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Save failed.',
      });
    } finally {
      setSavingDefaults(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-modal-title"
    >
      <div className="w-full max-w-2xl bg-[#121216] border border-[#27272A] rounded-2xl p-6 space-y-6 my-8">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 id="settings-modal-title" className="text-lg font-bold text-[#FAFAFA]">
              Creator Settings & Encrypted Vault
            </h2>
            <p className="text-xs text-[#A1A1AA]">
              AES-256-GCM encrypted at rest. Raw cookies and keys never return to the browser.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Settings"
            className="p-2 rounded-lg text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-[#18181B] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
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

        {/* Section 1: Connect Content Rewards */}
        <form
          onSubmit={handleSaveCookies}
          className={`p-5 rounded-xl bg-[#09090B] border space-y-3 ${
            initialFocus === 'cookies' ? 'border-[#06B6D4]' : 'border-[#27272A]'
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
              {user.personalCrStatus}
            </span>
          </div>

          {user.personalCrCookieSummary && (
            <div className="flex items-center justify-between gap-2 text-xs text-[#A1A1AA] bg-[#121216] px-3 py-2 rounded-lg border border-[#27272A]">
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

          <label htmlFor="personal-cr-cookies" className="block text-xs text-[#A1A1AA]">
            Paste Cookie-Editor JSON array or raw Cookie header (never sends auto-join POSTs)
          </label>
          <textarea
            id="personal-cr-cookies"
            rows={3}
            value={rawCookies}
            onChange={(e) => setRawCookies(e.target.value)}
            placeholder='[{"name":"__Host-cr-access-token","value":"..."}] or cr_aid=...; __Host-cr-access-token=...'
            className="w-full px-3 py-2 rounded-lg bg-[#121216] border border-[#27272A] focus:border-[#06B6D4] focus:outline-none text-xs font-mono-num text-[#FAFAFA]"
          />
          <button
            type="submit"
            disabled={savingCookies || !rawCookies.trim()}
            className="px-4 py-2 rounded-lg bg-[#06B6D4] hover:bg-[#0891B2] disabled:opacity-50 text-[#09090B] text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
          >
            {savingCookies && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Verify & Save Personal Cookies
          </button>
        </form>

        {/* Section 2: Crayo AI Integration */}
        <form
          onSubmit={handleSaveCrayo}
          className="p-5 rounded-xl bg-[#09090B] border border-[#27272A] space-y-3"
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

          <div className="space-y-1">
            <label htmlFor="crayo-base-url" className="block text-xs text-[#A1A1AA]">
              Crayo API Base URL
            </label>
            <input
              id="crayo-base-url"
              type="url"
              value={crayoBaseUrl}
              onChange={(e) => setCrayoBaseUrl(e.target.value)}
              placeholder={DEFAULT_CRAYO_BASE_URL}
              className="w-full px-3.5 py-2 rounded-lg bg-[#121216] border border-[#27272A] focus:border-[#06B6D4] focus:outline-none text-xs font-mono-num text-[#FAFAFA]"
            />
          </div>

          <div className="space-y-1">
            <label htmlFor="crayo-api-key" className="block text-xs text-[#A1A1AA]">
              Personal Crayo API Key (crayo_sk_...)
            </label>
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
                className="flex-1 px-3.5 py-2 rounded-lg bg-[#121216] border border-[#27272A] focus:border-[#06B6D4] focus:outline-none text-xs text-[#FAFAFA]"
              />
              <button
                type="submit"
                disabled={
                  savingCrayo ||
                  (!crayoKey.trim() &&
                    (crayoBaseUrl.trim() || DEFAULT_CRAYO_BASE_URL) ===
                      (user.crayoBaseUrl || DEFAULT_CRAYO_BASE_URL))
                }
                className="px-4 py-2 rounded-lg bg-[#18181B] hover:bg-[#27272A] disabled:opacity-50 border border-[#27272A] text-xs font-semibold text-[#FAFAFA] cursor-pointer"
              >
                {savingCrayo ? 'Saving...' : 'Save'}
              </button>
              <button
                type="button"
                onClick={handleTestCrayo}
                disabled={testingCrayo || (!crayoKey.trim() && !user.crayoKeyMasked)}
                className="px-4 py-2 rounded-lg bg-[#18181B] hover:bg-[#27272A] disabled:opacity-50 border border-[#27272A] text-xs font-medium text-[#06B6D4] cursor-pointer"
              >
                {testingCrayo ? 'Testing...' : 'Test Connection'}
              </button>
            </div>
          </div>
        </form>

        {/* Section 3: Remix Defaults */}
        <form
          onSubmit={handleSaveDefaults}
          className="p-5 rounded-xl bg-[#09090B] border border-[#27272A] space-y-4"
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
                className="w-full px-3 py-2 rounded-lg bg-[#121216] border border-[#27272A] text-xs text-[#FAFAFA]"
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
                className="w-full px-3 py-2 rounded-lg bg-[#121216] border border-[#27272A] text-xs text-[#FAFAFA]"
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
            className="px-4 py-2 rounded-lg bg-[#18181B] hover:bg-[#27272A] border border-[#27272A] text-xs font-semibold text-[#FAFAFA] flex items-center gap-1.5 cursor-pointer"
          >
            <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981]" />
            {savingDefaults ? 'Saving...' : 'Save Remix Defaults'}
          </button>
        </form>
      </div>
    </div>
  );
}
