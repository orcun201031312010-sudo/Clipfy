import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FolderOpen,
  Loader2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import type {
  Campaign,
  CandidateVideo,
  PublicUser,
  RemixJob,
} from '../../shared/types';
import { findRawFootageFolderMaterials } from '../../shared/engine';
import { api } from '../lib/api';

interface RemixModalProps {
  open: boolean;
  video: CandidateVideo | null;
  campaign: Campaign;
  user: PublicUser;
  onClose: () => void;
  onJobStarted: (job: RemixJob, updatedUser: PublicUser) => void;
  onGoToClips: () => void;
}

export function RemixModal({
  open,
  video,
  campaign,
  user,
  onClose,
  onJobStarted,
  onGoToClips,
}: RemixModalProps) {
  const [resolving, setResolving] = useState(false);
  const [resolvedMp4Url, setResolvedMp4Url] = useState('');
  const [resolvedStep, setResolvedStep] = useState<string | null>(null);
  const [manualReason, setManualReason] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [customHook, setCustomHook] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !video) return;
    setError(null);
    setManualReason(null);
    setResolvedMp4Url('');
    setResolvedStep(null);
    setResolving(true);

    api
      .resolveMp4(video.videoUrl, video.directMp4Url)
      .then((res) => {
        if (res.resolved && res.mp4Url) {
          setResolvedMp4Url(res.mp4Url);
          setResolvedStep(res.stepUsed);
        } else {
          setManualReason(
            res.reason ||
              'Automated .mp4 extraction unavailable (0 credits spent). Upload a local .mp4 file or paste a direct .mp4 URL below.'
          );
        }
      })
      .catch((err) => {
        setManualReason(
          err instanceof Error
            ? err.message
            : 'Automated extraction unavailable (0 credits spent).'
        );
      })
      .finally(() => setResolving(false));
  }, [open, video]);

  if (!open || !video) return null;

  // Unlocked Google Drive / Dropbox raw-footage links from the campaign's Provided Materials
  const footageFolders = findRawFootageFolderMaterials(campaign.materials);

  async function handleUploadMp4(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const res = await api.uploadMp4(file);
      setResolvedMp4Url(res.mp4Url);
      setManualReason(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmitRemix(e: React.FormEvent) {
    e.preventDefault();
    if (!resolvedMp4Url.trim()) {
      setError('Provide a direct .mp4 URL or upload a local .mp4 file.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await api.startRemix({
        campaignId: campaign.id,
        sourceVideoUrl: video!.videoUrl,
        directMp4Url: resolvedMp4Url.trim(),
        customHook,
      });
      onJobStarted(res.job, res.user);
      onClose();
      onGoToClips();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Remix failed.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="remix-modal-title"
    >
      <div className="w-full max-w-lg bg-[#121216] border border-[#27272A] rounded-2xl p-6 space-y-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 id="remix-modal-title" className="text-lg font-bold text-[#FAFAFA]">
              Remix in Crayo AI
            </h2>
            <p className="text-xs text-[#A1A1AA]">
              {video.platform} · {video.authorHandle} · {video.views.toLocaleString()} views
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

        {campaign.rules.aiBanned && user.is_admin && (
          <div className="p-3 rounded-lg bg-[#F59E0B]/10 border border-[#F59E0B]/30 text-xs text-[#F59E0B]">
            Admin Override Active: Brief flags Original Footage Required, but Admin remix execution is enabled.
          </div>
        )}

        {resolving ? (
          <div className="p-5 rounded-xl bg-[#09090B] border border-[#27272A] flex items-center gap-3 text-xs text-[#A1A1AA]">
            <Loader2 className="w-4 h-4 animate-spin text-[#06B6D4]" />
            Resolving direct .mp4 via free resolvers, Apify &amp; stream fallback (0 credits charged yet)...
          </div>
        ) : manualReason && !resolvedMp4Url ? (
          <div className="p-4 rounded-xl bg-[#F59E0B]/10 border border-[#F59E0B]/30 space-y-3">
            <div className="flex items-start gap-2.5 text-xs text-[#FAFAFA]">
              <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0 mt-0.5" />
              <span>{manualReason}</span>
            </div>

            {footageFolders.map((folder, idx) => (
              <a
                key={`${folder.id}_${idx}`}
                href={folder.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-[#06B6D4]/10 hover:bg-[#06B6D4]/20 border border-[#06B6D4]/30 text-xs font-semibold text-[#06B6D4] transition-colors"
              >
                <FolderOpen className="w-4 h-4 shrink-0" />
                <span className="truncate">
                  {footageFolders.length === 1
                    ? 'Open Campaign Raw Footage Folder'
                    : `Open Campaign Raw Footage Folder (${folder.label})`}
                </span>
                <ExternalLink className="w-3.5 h-3.5 shrink-0" />
              </a>
            ))}

            <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-[#18181B] hover:bg-[#27272A] border border-dashed border-[#27272A] text-xs font-medium text-[#FAFAFA] cursor-pointer">
              {uploading ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#06B6D4]" />
              ) : (
                <Upload className="w-4 h-4 text-[#06B6D4]" />
              )}
              <span>{uploading ? 'Uploading...' : 'Upload Local .mp4 File'}</span>
              <input
                type="file"
                accept="video/mp4,video/quicktime,.mp4,.mov"
                onChange={handleUploadMp4}
                className="sr-only"
              />
            </label>
          </div>
        ) : resolvedMp4Url ? (
          <div className="p-3.5 rounded-xl bg-[#10B981]/10 border border-[#10B981]/30 flex items-center gap-2.5 text-xs text-[#10B981]">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span className="truncate">
              Direct .mp4 confirmed{resolvedStep ? ` (${resolvedStep})` : ''}: {resolvedMp4Url}
            </span>
          </div>
        ) : null}

        <form onSubmit={handleSubmitRemix} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="modal-mp4-input" className="block text-xs font-medium text-[#A1A1AA]">
              Direct .mp4 Stream URL
            </label>
            <input
              id="modal-mp4-input"
              type="text"
              value={resolvedMp4Url}
              onChange={(e) => setResolvedMp4Url(e.target.value)}
              placeholder="https://.../video.mp4"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#09090B] border border-[#27272A] focus:border-[#06B6D4] focus:outline-none text-sm text-[#FAFAFA]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="modal-hook-input" className="block text-xs font-medium text-[#A1A1AA]">
              Custom Opening Hook (Optional)
            </label>
            <input
              id="modal-hook-input"
              type="text"
              value={customHook}
              onChange={(e) => setCustomHook(e.target.value)}
              placeholder="Wait for the punchline at 0:18..."
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#09090B] border border-[#27272A] focus:border-[#06B6D4] focus:outline-none text-sm text-[#FAFAFA]"
            />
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
              className="px-4 py-2 rounded-lg text-sm text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-[#18181B] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={resolving || submitting || !resolvedMp4Url.trim()}
              className="px-5 py-2 rounded-lg bg-[#06B6D4] hover:bg-[#0891B2] disabled:opacity-50 text-[#09090B] font-semibold text-sm flex items-center gap-2 cursor-pointer"
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Wand2 className="w-4 h-4" />
              )}
              {submitting ? 'Starting Remix...' : 'Launch Remix (1 Credit)'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
