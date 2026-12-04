import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Loader2,
  XCircle,
} from 'lucide-react';
import type { Campaign, PreflightResult } from '../../shared/types';
import { api } from '../lib/api';

interface PreflightCheckTabProps {
  campaign: Campaign;
}

export function PreflightCheckTab({ campaign }: PreflightCheckTabProps) {
  const [draftCaption, setDraftCaption] = useState('');
  const [bioUrl, setBioUrl] = useState('');
  const [clipDurationSeconds, setClipDurationSeconds] = useState(28);
  const [usesOriginalFootageOnly, setUsesOriginalFootageOnly] = useState(
    campaign.rules.aiBanned
  );
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<PreflightResult | null>(null);
  const [copied, setCopied] = useState(false);

  async function handleRunAudit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await api.preflightCheck(campaign.id, {
        draftCaption,
        bioUrl,
        clipDurationSeconds,
        usesOriginalFootageOnly,
      });
      setResult(res.result);
    } finally {
      setLoading(false);
    }
  }

  function copyFixedCaption() {
    if (!result?.suggestedCompliantCaption) return;
    navigator.clipboard.writeText(result.suggestedCompliantCaption).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <form
        onSubmit={handleRunAudit}
        className="bg-[#121216] border border-[#27272A] rounded-xl p-6 space-y-4"
      >
        <div className="space-y-1">
          <h3 className="text-base font-semibold text-[#FAFAFA]">
            Pre-Flight Submission Compliance Check
          </h3>
          <p className="text-xs text-[#A1A1AA]">
            Audit your caption, bio link, and clip runtime against every extracted brief rule before uploading to contentrewards.com.
          </p>
        </div>

        <div className="space-y-1.5">
          <label htmlFor="pf-caption" className="block text-xs font-medium text-[#A1A1AA]">
            Draft Video Caption & Hashtags
          </label>
          <textarea
            id="pf-caption"
            rows={4}
            value={draftCaption}
            onChange={(e) => setDraftCaption(e.target.value)}
            placeholder="Paste your draft TikTok / Reels / Shorts caption..."
            className="w-full px-3.5 py-2.5 rounded-lg bg-[#09090B] border border-[#27272A] focus:border-[#06B6D4] focus:outline-none text-sm text-[#FAFAFA]"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label htmlFor="pf-bio" className="block text-xs font-medium text-[#A1A1AA]">
              Account Bio URL
            </label>
            <input
              id="pf-bio"
              type="text"
              value={bioUrl}
              onChange={(e) => setBioUrl(e.target.value)}
              placeholder={
                campaign.rules.requiredBioUrls[0]?.url || 'https://linktr.ee/yourhandle'
              }
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#09090B] border border-[#27272A] focus:border-[#06B6D4] focus:outline-none text-sm text-[#FAFAFA]"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="pf-duration" className="block text-xs font-medium text-[#A1A1AA]">
              Clip Length (Seconds)
            </label>
            <input
              id="pf-duration"
              type="number"
              min={1}
              max={600}
              value={clipDurationSeconds}
              onChange={(e) => setClipDurationSeconds(Number(e.target.value))}
              className="w-full px-3.5 py-2.5 rounded-lg bg-[#09090B] border border-[#27272A] focus:border-[#06B6D4] focus:outline-none text-sm font-mono-num text-[#FAFAFA]"
            />
          </div>
        </div>

        <label className="flex items-center gap-2.5 text-xs text-[#FAFAFA] cursor-pointer pt-1">
          <input
            type="checkbox"
            checked={usesOriginalFootageOnly}
            onChange={(e) => setUsesOriginalFootageOnly(e.target.checked)}
            className="rounded border-[#27272A] bg-[#09090B] accent-[#06B6D4]"
          />
          <span>Clip uses 100% original creator footage (no generative AI video)</span>
        </label>

        <button
          type="submit"
          disabled={loading}
          className="w-full py-2.5 px-4 rounded-lg bg-[#06B6D4] hover:bg-[#0891B2] disabled:opacity-50 text-[#09090B] font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
        >
          {loading ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <ClipboardCheck className="w-4 h-4" />
          )}
          Run Pre-Flight Check
        </button>
      </form>

      <div className="bg-[#121216] border border-[#27272A] rounded-xl p-6 space-y-5">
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
              {result.overallPassed ? 'PASS' : 'NEEDS FIXES'} · {result.scoreLabel}
            </span>
          )}
        </div>

        {!result ? (
          <div className="py-12 text-center text-xs text-[#71717A]">
            Fill out your draft details and click Run Pre-Flight Check to validate against campaign brief constraints.
          </div>
        ) : (
          <>
            <div className="space-y-2.5">
              {result.items.map((item) => (
                <div
                  key={item.id}
                  className="p-3.5 rounded-lg bg-[#09090B] border border-[#27272A] flex items-start gap-3"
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
              <div className="p-4 rounded-xl bg-[#09090B] border border-[#27272A] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#06B6D4]">
                    Auto-Compliant Caption Suggestion
                  </span>
                  <button
                    type="button"
                    onClick={copyFixedCaption}
                    className="px-2.5 py-1 rounded-md bg-[#18181B] hover:bg-[#27272A] border border-[#27272A] text-xs text-[#FAFAFA] flex items-center gap-1 cursor-pointer"
                  >
                    {copied ? <Check className="w-3 h-3 text-[#10B981]" /> : <Copy className="w-3 h-3" />}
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
      </div>
    </div>
  );
}
