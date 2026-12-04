import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  FolderOpen,
  Languages,
  Layers,
  Loader2,
  Sparkles,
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
import {
  cleanPhraseForCaption,
  detectBriefLanguage,
  findRawFootageFolderMaterials,
  selectApplicablePhrases,
} from '../../shared/engine';
import { api } from '../lib/api';
import { RenderPipeline3D } from './ui/RenderPipeline3D';
import { useToast } from './ui/ToastStack';

interface HookDraft {
  tone: 'curiosity' | 'direct_benefit' | 'storytime';
  label: string;
  hookText: string;
  compliantCaption: string;
}

interface RemixModalProps {
  open: boolean;
  video: CandidateVideo | null;
  campaign: Campaign;
  user: PublicUser;
  onClose: () => void;
  onJobsStarted: (jobs: RemixJob[], updatedUser: PublicUser) => void;
  onGoToClips: () => void;
}

export function RemixModal({
  open,
  video,
  campaign,
  user,
  onClose,
  onJobsStarted,
  onGoToClips,
}: RemixModalProps) {
  const { pushToast } = useToast();
  const [resolving, setResolving] = useState(false);
  const [resolvedMp4Url, setResolvedMp4Url] = useState('');
  const [resolvedStep, setResolvedStep] = useState<string | null>(null);
  const [manualReason, setManualReason] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [generatingHooks, setGeneratingHooks] = useState(false);

  const [selectedBlueprintId, setSelectedBlueprintId] = useState('');
  const [aspectRatio, setAspectRatio] = useState<'9:16' | '1:1' | '16:9'>(
    user.remixDefaults?.aspectRatio || '9:16'
  );
  const [captionStyle, setCaptionStyle] = useState<
    'bold_hormozi' | 'clean_minimal' | 'neon_pop'
  >(user.remixDefaults?.captionStyle || 'bold_hormozi');
  const [targetLanguage, setTargetLanguage] = useState(() =>
    detectBriefLanguage(`${campaign.title} ${campaign.summary}`)
  );
  const [customHook, setCustomHook] = useState('');
  const [batchEnabled, setBatchEnabled] = useState(false);
  const [batchHooks, setBatchHooks] = useState<HookDraft[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !video) return;
    setError(null);
    setManualReason(null);
    setResolvedMp4Url('');
    setResolvedStep(null);
    setBatchEnabled(false);
    setBatchHooks([]);
    setSelectedBlueprintId('');
    setTargetLanguage(
      detectBriefLanguage(`${campaign.title} ${campaign.summary}`)
    );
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
  }, [open, video, campaign.title, campaign.summary]);

  const footageFolders = findRawFootageFolderMaterials(campaign.materials);
  const blueprints = user.remixBlueprints || [];
  const aiBlockedForUser = campaign.rules.aiBanned && !user.is_admin;

  function buildCompliantPreview(hookText: string): string {
    const applicable = selectApplicablePhrases(
      campaign.rules.requiredPhrases,
      hookText
    )
      .map((p) => cleanPhraseForCaption(p.text))
      .filter(Boolean)
      .join(' ');
    const tags = campaign.rules.mandatoryHashtags.join(' ');
    return [hookText.trim(), applicable, tags].filter(Boolean).join(' ');
  }

  function handleSelectBlueprint(bpId: string) {
    setSelectedBlueprintId(bpId);
    const bp = blueprints.find((b) => b.id === bpId);
    if (bp) {
      setAspectRatio(bp.aspectRatio);
      setCaptionStyle(bp.captionStyle);
      setTargetLanguage(bp.targetLanguage);
    }
  }

  async function handleLocalizeSingleHook() {
    if (!video) return;
    setGeneratingHooks(true);
    setError(null);
    try {
      const res = await api.generateRemixHooks({
        campaignId: campaign.id,
        sourceVideoUrl: video.videoUrl,
        customHook,
        hookCount: 1,
        targetLanguage,
      });
      if (res.hooks?.[0]?.hookText) {
        setCustomHook(res.hooks[0].hookText);
      }
      if (res.targetLanguage) {
        setTargetLanguage(res.targetLanguage);
      }
      pushToast({
        kind: 'success',
        title: `Hook Localized (${res.targetLanguage || targetLanguage})`,
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Hook localization failed.'
      );
    } finally {
      setGeneratingHooks(false);
    }
  }

  async function handleToggleBatch(checked: boolean) {
    if (!video) return;
    setBatchEnabled(checked);
    if (!checked || batchHooks.length > 0) return;
    setGeneratingHooks(true);
    setError(null);
    try {
      const res = await api.generateRemixHooks({
        campaignId: campaign.id,
        sourceVideoUrl: video.videoUrl,
        customHook,
        hookCount: 3,
        targetLanguage,
      });
      setBatchHooks(res.hooks || []);
      if (res.targetLanguage) {
        setTargetLanguage(res.targetLanguage);
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Failed to generate 3 A/B hook variations.'
      );
    } finally {
      setGeneratingHooks(false);
    }
  }

  async function handleUploadMp4(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const res = await api.uploadMp4(file);
      setResolvedMp4Url(res.mp4Url);
      setManualReason(null);
      pushToast({
        kind: 'success',
        title: 'MP4 Ready',
        detail: `${file.name} uploaded cleanly.`,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
    }
  }

  async function handleSubmitRemix(e: React.FormEvent) {
    e.preventDefault();
    if (!video) return;
    if (!resolvedMp4Url.trim()) {
      setError('Provide a direct .mp4 URL or upload a local .mp4 file.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      if (batchEnabled && batchHooks.length > 0) {
        const res = await api.startBatchRemix({
          campaignId: campaign.id,
          sourceVideoUrl: video.videoUrl,
          directMp4Url: resolvedMp4Url.trim(),
          hooks: batchHooks.map((h) => ({
            hookText: h.hookText,
            tone: h.tone,
          })),
          aspectRatio,
          captionStyle,
          targetLanguage,
        });
        onJobsStarted(res.jobs, res.user);
        pushToast({
          kind: 'success',
          title: `${res.jobs.length}-Clip Batch Queued`,
          detail: 'Rendering in Crayo AI Studio.',
        });
      } else {
        const res = await api.startRemix({
          campaignId: campaign.id,
          sourceVideoUrl: video.videoUrl,
          directMp4Url: resolvedMp4Url.trim(),
          customHook,
          aspectRatio,
          captionStyle,
          targetLanguage,
        });
        onJobsStarted([res.job], res.user);
        pushToast({
          kind: 'success',
          title: 'Remix Submitted to Crayo AI',
          detail: 'Track live 9:16 render progress in My Clips.',
        });
      }
      onClose();
      onGoToClips();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Remix failed.');
    } finally {
      setSubmitting(false);
    }
  }

  const creditCost = batchEnabled ? Math.max(1, batchHooks.length || 3) : 1;

  return (
    <AnimatePresence>
      {open && video && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/75 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-labelledby="remix-modal-title"
        >
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.97 }}
            transition={{ type: 'spring', stiffness: 360, damping: 30 }}
            className="w-full max-w-2xl bg-[#121216]/95 backdrop-blur-2xl border border-white/15 rounded-t-3xl sm:rounded-2xl p-6 space-y-5 max-h-[90vh] overflow-y-auto shadow-[0_24px_64px_rgba(0,0,0,0.75)]"
          >
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2
                  id="remix-modal-title"
                  className="text-lg font-bold text-[#FAFAFA]"
                >
                  Remix in Crayo AI
                </h2>
                <p className="text-xs text-[#A1A1AA]">
                  {video.platform} · {video.authorHandle} ·{' '}
                  {video.views.toLocaleString()} views · Brief Language:{' '}
                  <span className="text-[#06B6D4]">{targetLanguage}</span>
                </p>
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

            {campaign.rules.aiBanned && user.is_admin && (
              <div className="p-3 rounded-lg bg-[#F59E0B]/10 border border-[#F59E0B]/30 text-xs text-[#F59E0B]">
                Admin Override Active: Brief flags Original Footage Required, but Admin remix execution is enabled.
              </div>
            )}

            {aiBlockedForUser && (
              <div className="p-3 rounded-lg bg-[#F43F5E]/10 border border-[#F43F5E]/30 text-xs text-[#F43F5E]">
                Blocked: Campaign requires original creator footage (0 credits spent). Non-admin accounts cannot submit AI remixes.
              </div>
            )}

            {resolving ? (
              <RenderPipeline3D
                mode="remix"
                progress={14}
                jobStatus="resolving_mp4"
                stageMessage="Resolving direct .mp4 via free resolvers, Apify & stream fallback (0 credits charged yet)..."
                compact
              />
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

                <label className="flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg bg-white/[0.05] hover:bg-white/[0.1] border border-dashed border-white/15 text-xs font-medium text-[#FAFAFA] cursor-pointer">
                  {uploading ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[#06B6D4]" />
                  ) : (
                    <Upload className="w-4 h-4 text-[#06B6D4]" />
                  )}
                  <span>
                    {uploading ? 'Uploading...' : 'Upload Local .mp4 File'}
                  </span>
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
                  Direct .mp4 confirmed{resolvedStep ? ` (${resolvedStep})` : ''}:{' '}
                  {resolvedMp4Url}
                </span>
              </div>
            ) : null}

            <form onSubmit={handleSubmitRemix} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="modal-mp4-input"
                  className="block text-xs font-medium text-[#A1A1AA]"
                >
                  Direct .mp4 Stream URL
                </label>
                <input
                  id="modal-mp4-input"
                  type="text"
                  value={resolvedMp4Url}
                  onChange={(e) => setResolvedMp4Url(e.target.value)}
                  placeholder="https://.../video.mp4"
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#09090B]/90 border border-white/10 focus:border-[#06B6D4] focus:outline-none text-sm text-[#FAFAFA]"
                />
              </div>

              {/* Presets: Blueprint + Aspect + Caption + Language */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {blueprints.length > 0 && (
                  <div className="space-y-1">
                    <label
                      htmlFor="modal-blueprint"
                      className="block text-[11px] font-medium text-[#A1A1AA]"
                    >
                      Remix Blueprint
                    </label>
                    <select
                      id="modal-blueprint"
                      value={selectedBlueprintId}
                      onChange={(e) => handleSelectBlueprint(e.target.value)}
                      className="w-full px-2.5 py-2 rounded-lg bg-[#09090B]/90 border border-white/10 text-xs text-[#FAFAFA]"
                    >
                      <option value="">Custom Preset</option>
                      {blueprints.map((bp) => (
                        <option key={bp.id} value={bp.id}>
                          {bp.name}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                <div className="space-y-1">
                  <label
                    htmlFor="modal-aspect"
                    className="block text-[11px] font-medium text-[#A1A1AA]"
                  >
                    Aspect Ratio
                  </label>
                  <select
                    id="modal-aspect"
                    value={aspectRatio}
                    onChange={(e) =>
                      setAspectRatio(e.target.value as '9:16' | '1:1' | '16:9')
                    }
                    className="w-full px-2.5 py-2 rounded-lg bg-[#09090B]/90 border border-white/10 text-xs text-[#FAFAFA]"
                  >
                    <option value="9:16">9:16 Vertical</option>
                    <option value="1:1">1:1 Square</option>
                    <option value="16:9">16:9 Landscape</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="modal-caption-style"
                    className="block text-[11px] font-medium text-[#A1A1AA]"
                  >
                    Caption Style
                  </label>
                  <select
                    id="modal-caption-style"
                    value={captionStyle}
                    onChange={(e) =>
                      setCaptionStyle(
                        e.target.value as
                          | 'bold_hormozi'
                          | 'clean_minimal'
                          | 'neon_pop'
                      )
                    }
                    className="w-full px-2.5 py-2 rounded-lg bg-[#09090B]/90 border border-white/10 text-xs text-[#FAFAFA]"
                  >
                    <option value="bold_hormozi">Bold Hormozi</option>
                    <option value="clean_minimal">Clean Minimal</option>
                    <option value="neon_pop">Neon Pop</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label
                    htmlFor="modal-language"
                    className="block text-[11px] font-medium text-[#A1A1AA]"
                  >
                    Hook Language
                  </label>
                  <select
                    id="modal-language"
                    value={targetLanguage}
                    onChange={(e) => setTargetLanguage(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-lg bg-[#09090B]/90 border border-white/10 text-xs text-[#FAFAFA]"
                  >
                    <option value="English">English</option>
                    <option value="French">French</option>
                    <option value="Spanish">Spanish</option>
                    <option value="German">German</option>
                    <option value="Portuguese">Portuguese</option>
                  </select>
                </div>
              </div>

              {/* Batch 3-Hook A/B Toggle & 1-Click Brief Language Localization */}
              <div className="p-3.5 rounded-xl bg-[#09090B]/90 border border-white/10 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2 text-xs font-medium text-[#FAFAFA] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={batchEnabled}
                      onChange={(e) => handleToggleBatch(e.target.checked)}
                      className="accent-[#06B6D4]"
                    />
                    <Layers className="w-3.5 h-3.5 text-[#06B6D4]" />
                    <span>Generate 3 A/B Hook Variations (Batch Remix)</span>
                  </label>

                  <button
                    type="button"
                    disabled={generatingHooks}
                    onClick={handleLocalizeSingleHook}
                    className="px-2.5 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[11px] font-medium text-[#06B6D4] flex items-center gap-1.5 cursor-pointer"
                  >
                    {generatingHooks ? (
                      <Loader2 className="w-3 h-3 animate-spin" />
                    ) : (
                      <Languages className="w-3 h-3" />
                    )}
                    Localize Hook to Brief Language
                  </button>
                </div>

                {batchEnabled ? (
                  generatingHooks && batchHooks.length === 0 ? (
                    <div className="py-4 flex items-center justify-center gap-2 text-xs text-[#A1A1AA]">
                      <Loader2 className="w-4 h-4 animate-spin text-[#06B6D4]" />
                      Generating 3 localized A/B hooks...
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      {batchHooks.map((h, idx) => (
                        <div
                          key={h.tone}
                          className="p-3 rounded-lg bg-[#121216]/90 border border-white/10 space-y-1.5"
                        >
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="font-semibold text-[#06B6D4] flex items-center gap-1">
                              <Sparkles className="w-3 h-3" />
                              Variation {idx + 1} · {h.label}
                            </span>
                            <span className="text-[#71717A]">{targetLanguage}</span>
                          </div>
                          <input
                            type="text"
                            aria-label={`Variation ${idx + 1} hook`}
                            value={h.hookText}
                            onChange={(e) => {
                              const nextHook = e.target.value;
                              setBatchHooks((prev) =>
                                prev.map((item, i) =>
                                  i === idx
                                    ? {
                                        ...item,
                                        hookText: nextHook,
                                        compliantCaption:
                                          buildCompliantPreview(nextHook),
                                      }
                                    : item
                                )
                              );
                            }}
                            className="w-full px-2.5 py-1.5 rounded-md bg-[#09090B]/90 border border-white/10 text-xs text-[#FAFAFA]"
                          />
                          <p className="text-[11px] text-[#A1A1AA] break-words">
                            Preview: {buildCompliantPreview(h.hookText)}
                          </p>
                        </div>
                      ))}
                    </div>
                  )
                ) : (
                  <div className="space-y-1.5">
                    <label
                      htmlFor="modal-hook-input"
                      className="block text-xs font-medium text-[#A1A1AA]"
                    >
                      Custom Opening Hook (Optional)
                    </label>
                    <input
                      id="modal-hook-input"
                      type="text"
                      value={customHook}
                      onChange={(e) => setCustomHook(e.target.value)}
                      placeholder="Wait for the punchline at 0:18..."
                      className="w-full px-3.5 py-2.5 rounded-lg bg-[#121216]/90 border border-white/10 focus:border-[#06B6D4] focus:outline-none text-sm text-[#FAFAFA]"
                    />
                    {customHook.trim() && (
                      <p className="text-[11px] text-[#71717A] break-words">
                        Compliant Caption Preview:{' '}
                        <span className="text-[#A1A1AA]">
                          {buildCompliantPreview(customHook)}
                        </span>
                      </p>
                    )}
                  </div>
                )}
              </div>

              {submitting && (
                <RenderPipeline3D
                  mode="remix"
                  progress={62}
                  jobStatus="rendering"
                  stageMessage="Ingesting MP4 asset & queueing Crayo 9:16 cloud render..."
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
                  className="px-4 py-2 rounded-lg text-sm text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/5 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    aiBlockedForUser ||
                    resolving ||
                    submitting ||
                    !resolvedMp4Url.trim() ||
                    (batchEnabled && batchHooks.length === 0)
                  }
                  className="btn-shimmer px-5 py-2 rounded-lg bg-[#06B6D4] hover:bg-[#0891B2] disabled:opacity-50 text-[#09090B] font-semibold text-sm flex items-center gap-2 cursor-pointer"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Wand2 className="w-4 h-4" />
                  )}
                  {submitting
                    ? 'Submitting...'
                    : batchEnabled
                    ? `Launch ${batchHooks.length || 3}-Clip Batch Remix (${creditCost} Credits)`
                    : 'Launch Remix (1 Credit)'}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
