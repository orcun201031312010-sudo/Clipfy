import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Upload,
  Wand2,
} from 'lucide-react';
import type { Campaign, PublicUser, RemixJob } from '../../shared/types';
import { cleanPhraseForCaption, selectApplicablePhrases } from '../../shared/engine';
import { api } from '../lib/api';

interface CrayoStudioTabProps {
  campaign: Campaign;
  user: PublicUser;
  onJobStarted: (job: RemixJob, updatedUser: PublicUser) => void;
  onGoToClips: () => void;
}

export function CrayoStudioTab({
  campaign,
  user,
  onJobStarted,
  onGoToClips,
}: CrayoStudioTabProps) {
  const [sourceUrl, setSourceUrl] = useState('');
  const [aspectRatio, setAspectRatio] = useState<'9:16' | '1:1' | '16:9'>(
    user.remixDefaults.aspectRatio
  );
  const [captionStyle, setCaptionStyle] = useState<
    'bold_hormozi' | 'clean_minimal' | 'neon_pop'
  >(user.remixDefaults.captionStyle);
  const [customHook, setCustomHook] = useState('');
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const aiBlockedForUser = campaign.rules.aiBanned && !user.is_admin;

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const res = await api.uploadMp4(file);
      setSourceUrl(res.mp4Url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'MP4 upload failed.');
    } finally {
      setUploading(false);
    }
  }

  async function handleStartRender(e: React.FormEvent) {
    e.preventDefault();
    if (!sourceUrl.trim()) {
      setError('Upload a local .mp4 file or enter a direct .mp4 stream URL.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const trimmed = sourceUrl.trim();
      const looksDirect =
        trimmed.startsWith('/api/uploads/') || /\.mp4(\?|$)/i.test(trimmed);
      const res = await api.startRemix({
        campaignId: campaign.id,
        sourceVideoUrl: trimmed,
        directMp4Url: looksDirect ? trimmed : undefined,
        customHook,
        aspectRatio,
        captionStyle,
      });
      onJobStarted(res.job, res.user);
      onGoToClips();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Remix submission failed.');
    } finally {
      setSubmitting(false);
    }
  }

  const previewHashtags = campaign.rules.mandatoryHashtags.join(' ');
  // Product-scoped phrases only appear when the opening hook mentions that product
  const applicablePhrases = selectApplicablePhrases(
    campaign.rules.requiredPhrases,
    customHook
  );
  const skippedPhraseCount =
    campaign.rules.requiredPhrases.length - applicablePhrases.length;
  const previewPhrase = applicablePhrases
    .map((p) => cleanPhraseForCaption(p.text))
    .filter(Boolean)
    .join(' ');

  return (
    <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
      <form
        onSubmit={handleStartRender}
        className="lg:col-span-3 bg-[#121216] border border-[#27272A] rounded-xl p-6 space-y-5"
      >
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-[#FAFAFA]">
            Crayo AI Direct Remix Studio
          </h3>
          <p className="text-xs text-[#A1A1AA]">
            Upload local raw footage (.mp4) or paste a direct stream URL to render a brief-compliant short.
          </p>
        </div>

        {aiBlockedForUser && (
          <div className="p-3.5 rounded-lg bg-[#F43F5E]/10 border border-[#F43F5E]/30 flex items-start gap-2.5 text-xs text-[#F43F5E]">
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>
              Blocked: Campaign requires original creator footage (0 credits spent). Non-admin accounts cannot submit AI remixes on AI-banned campaigns.
            </span>
          </div>
        )}

        <div className="space-y-2">
          <label htmlFor="studio-mp4-url" className="block text-xs font-medium text-[#A1A1AA]">
            Direct .mp4 URL or Uploaded Clip Path
          </label>
          <input
            id="studio-mp4-url"
            type="text"
            value={sourceUrl}
            onChange={(e) => setSourceUrl(e.target.value)}
            placeholder="https://.../clip.mp4 or upload a local .mp4 below"
            className="w-full px-3.5 py-2.5 rounded-lg bg-[#09090B] border border-[#27272A] focus:border-[#06B6D4] focus:outline-none text-sm text-[#FAFAFA]"
          />

          <label className="mt-2 flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-[#18181B] hover:bg-[#27272A] border border-dashed border-[#27272A] text-xs font-medium text-[#FAFAFA] cursor-pointer transition-colors">
            {uploading ? (
              <Loader2 className="w-4 h-4 animate-spin text-[#06B6D4]" />
            ) : (
              <Upload className="w-4 h-4 text-[#06B6D4]" />
            )}
            <span>{uploading ? 'Uploading .mp4...' : 'Upload Local .mp4 / .mov File'}</span>
            <input
              type="file"
              accept="video/mp4,video/quicktime,.mp4,.mov"
              onChange={handleFileUpload}
              className="sr-only"
            />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="studio-aspect" className="block text-xs font-medium text-[#A1A1AA]">
              Aspect Ratio
            </label>
            <select
              id="studio-aspect"
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value as '9:16' | '1:1' | '16:9')}
              className="w-full px-3 py-2.5 rounded-lg bg-[#09090B] border border-[#27272A] text-sm text-[#FAFAFA]"
            >
              <option value="9:16">9:16 Vertical Shorts / Reels</option>
              <option value="1:1">1:1 Square Feed</option>
              <option value="16:9">16:9 Landscape</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="studio-style" className="block text-xs font-medium text-[#A1A1AA]">
              Caption Style Preset
            </label>
            <select
              id="studio-style"
              value={captionStyle}
              onChange={(e) =>
                setCaptionStyle(
                  e.target.value as 'bold_hormozi' | 'clean_minimal' | 'neon_pop'
                )
              }
              className="w-full px-3 py-2.5 rounded-lg bg-[#09090B] border border-[#27272A] text-sm text-[#FAFAFA]"
            >
              <option value="bold_hormozi">Bold Hormozi</option>
              <option value="clean_minimal">Clean Minimal</option>
              <option value="neon_pop">Neon Pop</option>
            </select>
          </div>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="studio-hook" className="block text-xs font-medium text-[#A1A1AA]">
            Opening Hook / Caption Lead-In
          </label>
          <input
            id="studio-hook"
            type="text"
            value={customHook}
            onChange={(e) => setCustomHook(e.target.value)}
            placeholder="Nobody noticed what happened at 0:14..."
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

        <div className="flex items-center justify-between pt-2">
          <span className="text-xs text-[#71717A] font-mono-num">
            Cost: 1 credit (escrowed only after .mp4 verified)
          </span>
          <button
            type="submit"
            disabled={aiBlockedForUser || submitting}
            title={
              aiBlockedForUser
                ? 'Blocked: Campaign requires original creator footage (0 credits spent)'
                : 'Start Crayo Remix'
            }
            className={`px-5 py-2.5 rounded-lg text-sm font-semibold flex items-center gap-2 transition-colors ${
              aiBlockedForUser
                ? 'bg-[#18181B] border border-[#27272A] text-[#71717A] cursor-not-allowed'
                : 'bg-[#06B6D4] hover:bg-[#0891B2] text-[#09090B] cursor-pointer'
            }`}
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Wand2 className="w-4 h-4" />
            )}
            {submitting ? 'Submitting to Crayo...' : 'Trigger Remix (1 Credit)'}
          </button>
        </div>
      </form>

      {/* Brief Compliance Preview */}
      <div className="lg:col-span-2 bg-[#121216] border border-[#27272A] rounded-xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <h4 className="text-sm font-semibold text-[#FAFAFA]">
            Live Brief-Rule Compliance
          </h4>
          <span className="text-xs font-medium text-[#10B981] flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            Auto-Injected
          </span>
        </div>

        <div className="p-4 rounded-lg bg-[#09090B] border border-[#27272A] space-y-2">
          <div className="text-[11px] text-[#71717A]">
            Generated Output Caption Preview
          </div>
          <p className="text-xs text-[#FAFAFA] break-words">
            {[
              customHook.trim() ||
                `Wait until you hear the ending on this ${campaign.title} clip`,
              previewPhrase,
              previewHashtags,
            ]
              .filter(Boolean)
              .join(' ')}
          </p>
        </div>

        <div className="space-y-2 text-xs text-[#A1A1AA]">
          <div className="flex items-center justify-between">
            <span>Mandatory Hashtags</span>
            <span className="font-mono-num text-[#06B6D4]">
              {campaign.rules.mandatoryHashtags.length} included
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>Required Phrases</span>
            <span className="font-mono-num text-[#FAFAFA]">
              {applicablePhrases.length} included
              {skippedPhraseCount > 0 ? ` · ${skippedPhraseCount} product-scoped skipped` : ''}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span>Crayo API Key</span>
            <span className="font-mono-num text-[#FAFAFA]">
              {user.crayoKeyMasked || 'Not set (Settings)'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
