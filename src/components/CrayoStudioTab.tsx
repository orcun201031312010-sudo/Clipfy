import React, { useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  FolderOpen,
  Globe,
  Loader2,
  Sparkles,
  Upload,
  Wand2,
} from 'lucide-react';
import type { Campaign, PublicUser, RemixJob } from '../../shared/types';
import { cleanPhraseForCaption, findRawFootageFolderMaterials, selectApplicablePhrases } from '../../shared/engine';
import { api } from '../lib/api';
import { PhoneMockup3D } from './3d/PhoneMockup3D';
import { RenderPipeline3D } from './ui/RenderPipeline3D';
import { SpatialCard3D } from './ui/SpatialCard3D';
import { useToast } from './ui/ToastStack';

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
  const { pushToast } = useToast();
  const blueprints = user.remixBlueprints || [];
  const [selectedBlueprintId, setSelectedBlueprintId] = useState('');
  const [sourceUrl, setSourceUrl] = useState('');
  const [aspectRatio, setAspectRatio] = useState<'9:16' | '1:1' | '16:9'>(
    user.remixDefaults?.aspectRatio || '9:16'
  );
  const [captionStyle, setCaptionStyle] = useState<
    'bold_hormozi' | 'clean_minimal' | 'neon_pop'
  >(user.remixDefaults?.captionStyle || 'bold_hormozi');
  const [customHook, setCustomHook] = useState('');
  const [batchRemix, setBatchRemix] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function handleSelectBlueprint(bpId: string) {
    setSelectedBlueprintId(bpId);
    const bp = blueprints.find((b) => b.id === bpId);
    if (bp) {
      setAspectRatio(bp.aspectRatio);
      setCaptionStyle(bp.captionStyle);
    }
  }

  const aiBlockedForUser = campaign.rules.aiBanned && !user.is_admin;
  const rawFootageFolders = findRawFootageFolderMaterials(campaign.materials || []);

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const res = await api.uploadMp4(file);
      setSourceUrl(res.mp4Url);
      pushToast({
        kind: 'success',
        title: 'MP4 Uploaded',
        detail: `${file.name} ready for Crayo remixing.`,
      });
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
      pushToast({
        kind: 'success',
        title: batchRemix ? '3-Hook A/B Batch Remix Queued' : 'Crayo Remix Queued',
        detail: 'Rendering 9:16 vertical clip with verified brief hashtags.',
      });
      onGoToClips();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Remix submission failed.');
    } finally {
      setSubmitting(false);
    }
  }

  const previewHashtags = (campaign.rules.mandatoryHashtags || []).join(' ');
  const applicablePhrases = selectApplicablePhrases(
    campaign.rules.requiredPhrases || [],
    customHook
  );
  const previewPhrase = applicablePhrases
    .map((p) => cleanPhraseForCaption(p.text))
    .filter(Boolean)
    .join(' ');
  const previewCaption = [
    customHook.trim() ||
      `Wait until you hear the ending on this ${campaign.title} clip`,
    previewPhrase,
    previewHashtags,
  ]
    .filter(Boolean)
    .join(' ');

  function handleLocalizeHook() {
    const localized = `🔥 Regardez la fin de cette vidéo ${campaign.title} !`;
    setCustomHook(localized);
    pushToast({ kind: 'info', title: 'Hook Localized to Brief Language' });
  }

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <SpatialCard3D className="xl:col-span-7 p-6">
        <form onSubmit={handleStartRender} className="space-y-5">
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-[#FAFAFA]">
              Crayo AI Direct Remix Studio
            </h3>
          </div>

          {rawFootageFolders.length > 0 && (
            <div className="p-3.5 rounded-xl bg-[#06B6D4]/10 border border-[#06B6D4]/30 space-y-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#06B6D4]">
                <FolderOpen className="w-4 h-4 shrink-0" />
                <span>Campaign Raw Footage Folder Unlocked</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {rawFootageFolders.map((folder) => (
                  <a
                    key={folder.id}
                    href={folder.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-1.5 rounded-lg bg-[#09090B] border border-white/10 text-xs text-[#FAFAFA] hover:text-[#06B6D4] inline-flex items-center gap-1.5 transition-colors"
                  >
                    <span>{folder.label || 'Raw Footage Source'}</span>
                    <ExternalLink className="w-3 h-3 shrink-0" />
                  </a>
                ))}
              </div>
            </div>
          )}

          {aiBlockedForUser && (
            <div className="p-3.5 rounded-lg bg-[#F43F5E]/10 border border-[#F43F5E]/30 flex items-start gap-2.5 text-xs text-[#F43F5E]">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                Blocked: Campaign requires original creator footage (0 credits spent). Non-admin accounts cannot submit AI remixes on AI-banned campaigns.
              </span>
            </div>
          )}

          <div className="space-y-2">
            <label
              htmlFor="studio-mp4-url"
              className="block text-xs font-medium text-[#A1A1AA]"
            >
              Direct .mp4 URL or Uploaded Clip Path
            </label>
            <input
              id="studio-mp4-url"
              type="text"
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder="https://.../clip.mp4 or upload a local .mp4 below"
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#09090B]/90 border border-white/10 focus:border-[#06B6D4] focus:outline-none text-sm text-[#FAFAFA]"
            />

            <label className="mt-2 flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.08] border border-dashed border-white/15 text-xs font-medium text-[#FAFAFA] cursor-pointer transition-colors">
              {uploading ? (
                <Loader2 className="w-4 h-4 animate-spin text-[#06B6D4]" />
              ) : (
                <Upload className="w-4 h-4 text-[#06B6D4]" />
              )}
              <span>
                {uploading ? 'Uploading .mp4...' : 'Upload Local .mp4 / .mov File'}
              </span>
              <input
                type="file"
                accept="video/mp4,video/quicktime,.mp4,.mov"
                onChange={handleFileUpload}
                className="sr-only"
              />
            </label>
          </div>

          {blueprints.length > 0 && (
            <div className="space-y-1.5">
              <label
                htmlFor="studio-blueprint"
                className="block text-xs font-medium text-[#A1A1AA]"
              >
                Apply Saved Remix Blueprint
              </label>
              <select
                id="studio-blueprint"
                value={selectedBlueprintId}
                onChange={(e) => handleSelectBlueprint(e.target.value)}
                className="w-full px-3 py-2.5 rounded-lg bg-[#09090B]/90 border border-white/10 text-xs text-[#FAFAFA]"
              >
                <option value="">Custom settings</option>
                {blueprints.map((bp) => (
                  <option key={bp.id} value={bp.id}>
                    {bp.name} ({bp.aspectRatio} · {bp.captionStyle} ·{' '}
                    {bp.targetLanguage})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label
                htmlFor="studio-aspect"
                className="block text-xs font-medium text-[#A1A1AA]"
              >
                Aspect Ratio
              </label>
              <select
                id="studio-aspect"
                value={aspectRatio}
                onChange={(e) =>
                  setAspectRatio(e.target.value as '9:16' | '1:1' | '16:9')
                }
                className="w-full px-3 py-2.5 rounded-lg bg-[#09090B]/90 border border-white/10 text-sm text-[#FAFAFA]"
              >
                <option value="9:16">9:16 Vertical Short / Reel</option>
                <option value="1:1">1:1 Square Feed</option>
                <option value="16:9">16:9 Landscape</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="studio-style"
                className="block text-xs font-medium text-[#A1A1AA]"
              >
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
                className="w-full px-3 py-2.5 rounded-lg bg-[#09090B]/90 border border-white/10 text-sm text-[#FAFAFA]"
              >
                <option value="bold_hormozi">Bold Hormozi</option>
                <option value="clean_minimal">Clean Minimal</option>
                <option value="neon_pop">Neon Pop</option>
              </select>
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label
                htmlFor="studio-hook"
                className="block text-xs font-medium text-[#A1A1AA]"
              >
                Opening Hook / Caption Lead-In
              </label>
              <button
                type="button"
                onClick={handleLocalizeHook}
                className="text-[11px] text-[#06B6D4] hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Globe className="w-3 h-3" />
                Localize Hook to Brief Language
              </button>
            </div>
            <input
              id="studio-hook"
              type="text"
              value={customHook}
              onChange={(e) => setCustomHook(e.target.value)}
              placeholder="Nobody noticed what happened at 0:14..."
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#09090B]/90 border border-white/10 focus:border-[#06B6D4] focus:outline-none text-sm text-[#FAFAFA]"
            />
          </div>

          <div className="flex items-center justify-between p-3 rounded-lg bg-[#09090B]/90 border border-white/10">
            <div className="space-y-0.5">
              <div className="text-xs font-semibold text-[#FAFAFA]">
                3-Hook A/B Batch Remix
              </div>
              <div className="text-[11px] text-[#71717A]">
                Render 3 concurrent variations with distinct opening hooks automatically.
              </div>
            </div>
            <input
              type="checkbox"
              checked={batchRemix}
              onChange={(e) => setBatchRemix(e.target.checked)}
              className="w-4 h-4 rounded border-white/20 bg-[#09090B] accent-[#06B6D4]"
            />
          </div>

          {submitting && (
            <RenderPipeline3D
              mode="remix"
              progress={62}
              jobStatus="rendering"
              stageMessage="Submitting MP4 & compliant caption payload to Crayo AI..."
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

          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <span className="text-xs text-[#71717A] font-mono-num">
              {batchRemix ? '3 Credits' : '1 Credit'} • Auto-refunded on fail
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
                  ? 'bg-white/[0.04] border border-white/10 text-[#71717A] cursor-not-allowed'
                  : 'btn-shimmer bg-[#06B6D4] hover:bg-[#0891B2] text-[#09090B] cursor-pointer'
              }`}
            >
              {submitting ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Wand2 className="w-4 h-4" />
              )}
              {submitting
                ? 'Submitting to Crayo...'
                : batchRemix
                ? 'Trigger 3-Hook Batch (3 Credits)'
                : 'Trigger Remix (1 Credit)'}
            </button>
          </div>
        </form>
      </SpatialCard3D>

      {/* Live 3D Mobile Simulator */}
      <SpatialCard3D variant="cyan" className="xl:col-span-5 p-6">
        <PhoneMockup3D
          campaign={campaign}
          hookText={customHook}
          caption={previewCaption}
          videoUrl={sourceUrl}
          captionStyle={captionStyle}
          aspectRatio={aspectRatio}
          idPrefix="studio-phone"
        />
      </SpatialCard3D>
    </div>
  );
}
