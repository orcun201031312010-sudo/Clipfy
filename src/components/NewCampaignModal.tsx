import React, { useState } from 'react';
import { Globe, Loader2, X } from 'lucide-react';
import type { Campaign } from '../../shared/types';
import { api } from '../lib/api';

interface NewCampaignModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (campaign: Campaign) => void;
}

export function NewCampaignModal({
  open,
  onClose,
  onCreated,
}: NewCampaignModalProps) {
  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await api.analyzeCampaign(url);
      onCreated(res.campaign);
      setUrl('');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Campaign analysis failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="new-campaign-title"
    >
      <div className="w-full max-w-lg bg-[#121216] border border-[#27272A] rounded-2xl p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 id="new-campaign-title" className="text-lg font-bold text-[#FAFAFA]">
              Analyze Content Rewards Campaign
            </h2>
            <p className="text-xs text-[#A1A1AA]">
              Unlocks materials via personal session or Shared Bot, parses Google Docs briefs, and scans top viral clips.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-2 rounded-lg text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-[#18181B] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="cr-campaign-url" className="block text-xs font-medium text-[#A1A1AA]">
              Content Rewards Campaign URL
            </label>
            <div className="relative">
              <Globe className="w-4 h-4 text-[#71717A] absolute left-3.5 top-3" />
              <input
                id="cr-campaign-url"
                type="url"
                required
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://contentrewards.com/c/campaigns/..."
                className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-[#09090B] border border-[#27272A] focus:border-[#06B6D4] focus:outline-none text-sm text-[#FAFAFA]"
              />
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-[#F43F5E]/10 border border-[#F43F5E]/30 text-xs text-[#F43F5E]"
            >
              {error}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="px-4 py-2 rounded-lg text-sm font-medium text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-[#18181B] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="px-5 py-2 rounded-lg bg-[#06B6D4] hover:bg-[#0891B2] disabled:opacity-50 text-[#09090B] font-semibold text-sm transition-colors flex items-center gap-2 cursor-pointer"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {loading ? 'Unlocking & Auditing...' : 'Run Intelligence Audit'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
