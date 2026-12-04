import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  ExternalLink,
  Loader2,
  XCircle,
} from 'lucide-react';
import type { Campaign, PreflightResult, PublicUser } from '../../shared/types';
import { api } from '../lib/api';
import { PhoneMockup3D } from './3d/PhoneMockup3D';
import { SpatialCard3D } from './ui/SpatialCard3D';
import { useToast } from './ui/ToastStack';

interface PreflightCheckTabProps {
  campaign: Campaign;
  user: PublicUser;
}

export function PreflightCheckTab({ campaign, user }: PreflightCheckTabProps) {
  const { pushToast } = useToast();
  const channelKits = Array.isArray(user?.channelKits) ? user.channelKits : [];
  const defaultKit = channelKits.find((k) => k.isDefault) || channelKits[0];
  const [selectedKitId, setSelectedKitId] = useState(defaultKit?.id || '');
  const [draftCaption, setDraftCaption] = useState('');
  const [bioUrl, setBioUrl] = useState(defaultKit?.bioUrl || '');
  const [clipDurationSeconds, setClipDurationSeconds] = useState(28);
  const [usesOriginalFootageOnly, setUsesOriginalFootageOnly] = useState(
    Boolean(campaign?.rules?.aiBanned)
  );
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PreflightResult | null>(null);
  const [copied, setCopied] = useState(false);

  const selectedKit = channelKits.find((k) => k.id === selectedKitId);

  function handleSelectKit(kitId: string) {
    setSelectedKitId(kitId);
    const kit = channelKits.find((k) => k.id === kitId);
    if (kit) {
      setBioUrl(kit.bioUrl);
      pushToast({ kind: 'info', title: `Loaded Channel Kit: ${kit.name}` });
    }
  }

  const requiredUrls = campaign?.rules?.requiredBioUrls || [];
  const bioMatchesRequired =
    requiredUrls.length > 0 &&
    bioUrl.trim().length > 0 &&
    requiredUrls.some((r) =>
      bioUrl.toLowerCase().includes(r.url.toLowerCase().replace(/^https?:\/\//, ''))
    );

  async function handleRunAudit(e: React.FormEvent) {
    e.preventDefault();
    if (!campaign?.id) return;
    setLoading(true);
    try {
      const res = await api.preflightCheck(campaign.id, {
        draftCaption,
        bioUrl,
        clipDurationSeconds,
        usesOriginalFootageOnly,
      });
      setResult(res.result);
      pushToast({
        kind: res.result.overallPassed ? 'success' : 'info',
        title: res.result.overallPassed
          ? 'Pre-Flight Passed'
          : 'Pre-Flight Review Ready',
        detail: res.result.scoreLabel,
      });
    } finally {
      setLoading(false);
    }
  }

  function copyFixedCaption() {
    if (!result?.suggestedCompliantCaption) return;
    navigator.clipboard.writeText(result.suggestedCompliantCaption).catch(() => {});
    setCopied(true);
    pushToast({ kind: 'success', title: 'Compliant Caption Copied' });
    setTimeout(() => setCopied(false), 1600);
  }

  const defaultBioPlaceholder = requiredUrls[0]?.url || 'https://linktr.ee/yourhandle';

  return (
    <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      <div className="xl:col-span-7 space-y-6">
        <SpatialCard3D className="p-6">
          <form onSubmit={handleRunAudit} className="space-y-4">
            <div className="space-y-1">
              <h3 className="text-base font-semibold text-[#FAFAFA]">
                Pre-Flight Submission Compliance Check
              </h3>
            </div>

            {/* Load Saved Channel Kit Quick-Fill */}
            <div className="p-3.5 rounded-xl bg-[#09090B]/90 border border-white/10 space-y-2">
              <div className="flex items-center justify-between">
                <label
                  htmlFor="pf-channel-kit"
                  className="text-xs font-semibold text-[#06B6D4]"
                >
                  Load Saved Channel Kit
                </label>
                {requiredUrls.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setBioUrl(requiredUrls[0].url);
                      pushToast({ kind: 'success', title: 'Applied Required Campaign Bio URL' });
                    }}
                    className="text-[11px] text-[#10B981] hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <ExternalLink className="w-3 h-3" />
                    Use Required Bio URL ({requiredUrls[0].url})
                  </button>
                )}
              </div>
              <select
                id="pf-channel-kit"
                value={selectedKitId}
                onChange={(e) => handleSelectKit(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#121216] border border-white/10 focus:border-[#06B6D4] focus:outline-none text-xs text-[#FAFAFA]"
              >
                <option value="">Choose channel kit to auto-fill bio URL...</option>
                {channelKits.map((kit) => (
                  <option key={kit.id} value={kit.id}>
                    {kit.name} ({kit.platform} · {kit.handle} · {kit.bioUrl})
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="pf-caption"
                className="block text-xs font-medium text-[#A1A1AA]"
              >
                Draft Video Caption &amp; Hashtags
              </label>
              <textarea
                id="pf-caption"
                rows={4}
                value={draftCaption}
                onChange={(e) => setDraftCaption(e.target.value)}
                placeholder="Paste your draft TikTok / Reels / Shorts caption..."
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#09090B]/90 border border-white/10 focus:border-[#06B6D4] focus:outline-none text-sm text-[#FAFAFA]"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5 sm:col-span-2">
                <label
                  htmlFor="pf-bio"
                  className="block text-xs font-medium text-[#A1A1AA]"
                >
                  Account Bio URL (Full Width)
                </label>
                <input
                  id="pf-bio"
                  type="text"
                  value={bioUrl}
                  onChange={(e) => setBioUrl(e.target.value)}
                  placeholder={defaultBioPlaceholder}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#09090B]/90 border border-white/10 focus:border-[#06B6D4] focus:outline-none text-sm text-[#FAFAFA]"
                />
                {bioMatchesRequired && (
                  <p className="text-[11px] text-[#10B981]">
                    Matches required campaign bio URL rule.
                  </p>
                )}
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <label
                  htmlFor="pf-duration"
                  className="block text-xs font-medium text-[#A1A1AA]"
                >
                  Clip Length (Seconds)
                </label>
                <input
                  id="pf-duration"
                  type="number"
                  min={1}
                  max={600}
                  value={clipDurationSeconds}
                  onChange={(e) =>
                    setClipDurationSeconds(Number(e.target.value))
                  }
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[#09090B]/90 border border-white/10 focus:border-[#06B6D4] focus:outline-none text-sm font-mono-num text-[#FAFAFA]"
                />
              </div>
            </div>

            <label className="flex items-center gap-2.5 text-xs text-[#FAFAFA] cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={usesOriginalFootageOnly}
                onChange={(e) =>
                  setUsesOriginalFootageOnly(e.target.checked)
                }
                className="rounded border-white/20 bg-[#09090B] accent-[#06B6D4]"
              />
              <span>
                Clip uses 100% original creator footage (no generative AI video)
              </span>
            </label>

            <button
              type="submit"
              disabled={loading}
              className="btn-shimmer w-full py-2.5 px-4 rounded-lg bg-[#06B6D4] hover:bg-[#0891B2] disabled:opacity-50 text-[#09090B] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              {loading ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ClipboardCheck className="w-4 h-4" />
              )}
              Run Pre-Flight Check
            </button>
          </form>
        </SpatialCard3D>

        <SpatialCard3D className="p-6 space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-[#FAFAFA]">
              Audit Results
            </h3>
            {result && (
              <span
                className={`text-xs font-semibold ${
                  result.overallPassed ? 'text-[#10B981]' : 'text-[#F43F5E]'
                }`}
              >
                {result.overallPassed ? 'PASS' : 'NEEDS FIXES'} ·{' '}
                {result.scoreLabel}
              </span>
            )}
          </div>

          {!result ? (
            <div className="py-8 text-center text-xs text-[#71717A]">
              No audit results yet
            </div>
          ) : (
            <>
              <div className="space-y-2.5">
                {(result.items || []).map((item) => (
                  <div
                    key={item.id}
                    className="p-3.5 rounded-lg bg-[#09090B]/90 border border-white/10 flex items-start gap-3"
                  >
                    {item.passed ? (
                      <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0 mt-0.5" />
                    ) : (
                      <XCircle className="w-4 h-4 text-[#F43F5E] shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-0.5 min-w-0">
                      <div className="text-xs font-semibold text-[#FAFAFA]">
                        {item.label}
                      </div>
                      <div className="text-xs text-[#A1A1AA] break-words">
                        {item.detail}
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {result.suggestedCompliantCaption && (
                <div className="p-4 rounded-xl bg-[#09090B]/90 border border-white/10 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#06B6D4]">
                      Auto-Compliant Caption Suggestion
                    </span>
                    <button
                      type="button"
                      onClick={copyFixedCaption}
                      className="px-2.5 py-1 rounded-md bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-xs text-[#FAFAFA] flex items-center gap-1 cursor-pointer"
                    >
                      {copied ? (
                        <Check className="w-3 h-3 text-[#10B981]" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                      {copied ? 'Copied' : 'Copy Caption'}
                    </button>
                  </div>
                  <p className="text-xs text-[#FAFAFA] break-words">
                    {result.suggestedCompliantCaption}
                  </p>
                </div>
              )}
            </>
          )}
        </SpatialCard3D>
      </div>

      {/* Live 3D Mobile Feed Simulator */}
      <SpatialCard3D variant="cyan" className="xl:col-span-5 p-6">
        <PhoneMockup3D
          campaign={campaign}
          caption={draftCaption}
          authorHandle={selectedKit?.handle || '@yourhandle'}
          idPrefix="preflight-phone"
        />
      </SpatialCard3D>
    </div>
  );
}
