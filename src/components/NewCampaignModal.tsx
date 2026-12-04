import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Globe, Loader2, X } from 'lucide-react';
import type { Campaign } from '../../shared/types';
import { api } from '../lib/api';
import { RenderPipeline3D } from './ui/RenderPipeline3D';
import { useToast } from './ui/ToastStack';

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
  const { pushToast } = useToast();
  const [url, setUrl] = useState('');
  const [forceRefresh, setForceRefresh] = useState(false);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(18);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading) {
      setProgress(18);
      return;
    }
    const timer = window.setInterval(() => {
      setProgress((p) => (p < 88 ? p + 14 : p));
    }, 650);
    return () => window.clearInterval(timer);
  }, [loading]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await api.analyzeCampaign(url, forceRefresh);
      setProgress(100);
      onCreated(res.campaign);
      pushToast({
        kind: 'success',
        title: 'Campaign Audit Complete',
        detail: res.campaign.title,
      });
      setUrl('');
      setForceRefresh(false);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Campaign analysis failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="new-campaign-title"
        >
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
            className="w-full max-w-lg bg-[#121216]/95 backdrop-blur-2xl border border-white/15 rounded-t-3xl sm:rounded-2xl p-6 space-y-5 shadow-[0_24px_64px_rgba(0,0,0,0.75)]"
          >
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2
                  id="new-campaign-title"
                  className="text-lg font-bold text-[#FAFAFA]"
                >
                  Analyze Content Rewards Campaign
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="p-2 rounded-lg text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/5 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="cr-campaign-url"
                  className="block text-xs font-medium text-[#A1A1AA]"
                >
                  Content Rewards Campaign URL
                </label>
                <div className="relative">
                  <Globe className="w-4 h-4 text-[#06B6D4] absolute left-3.5 top-3" />
                  <input
                    id="cr-campaign-url"
                    type="url"
                    required
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://contentrewards.com/c/campaigns/..."
                    className="w-full pl-10 pr-4 py-2.5 rounded-lg bg-[#09090B]/90 border border-white/10 focus:border-[#06B6D4] focus:outline-none text-sm text-[#FAFAFA]"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-[#A1A1AA] cursor-pointer">
                <input
                  type="checkbox"
                  checked={forceRefresh}
                  onChange={(e) => setForceRefresh(e.target.checked)}
                  className="accent-[#06B6D4]"
                />
                <span>Force fresh live crawl (bypass &lt;6h global cache)</span>
              </label>

              {loading && (
                <RenderPipeline3D
                  mode="extract"
                  progress={progress}
                  stageMessage="Injecting Shared Bot session & unlocking campaign brief rules..."
                  compact
                />
              )}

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
                  className="px-4 py-2 rounded-lg text-sm font-medium text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/5 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="btn-shimmer px-5 py-2 rounded-lg bg-[#06B6D4] hover:bg-[#0891B2] disabled:opacity-50 text-[#09090B] font-semibold text-sm transition-colors flex items-center gap-2 cursor-pointer"
                >
                  {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                  {loading ? 'Unlocking & Auditing...' : 'Run Intelligence Audit'}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
