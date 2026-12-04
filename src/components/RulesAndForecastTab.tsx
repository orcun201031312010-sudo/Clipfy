import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  FileText,
  FolderOpen,
  Link2,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Video,
} from 'lucide-react';
import type { Campaign, PublicUser } from '../../shared/types';
import { AnimatedCounter } from './ui/AnimatedCounter';
import { FullBleedSparkline } from './ui/FullBleedSparkline';
import { SpatialCard3D } from './ui/SpatialCard3D';
import { useToast } from './ui/ToastStack';

interface RulesAndForecastTabProps {
  campaign: Campaign;
  user: PublicUser;
}

export function RulesAndForecastTab({
  campaign,
  user,
}: RulesAndForecastTabProps) {
  const { pushToast } = useToast();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [rightBentoTab, setRightBentoTab] = useState<'rules' | 'materials'>('rules');

  function handleCopy(text: string, id: string, label = 'Copied to clipboard') {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedId(id);
    pushToast({ kind: 'success', title: label, detail: text.slice(0, 80) });
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1600);
  }

  const allHashtags = campaign.rules.mandatoryHashtags.join(' ');
  const docs = campaign.materials.filter((m) => m.type === 'Doc');

  // Compute sparkline sample values from videos
  const viewSamples = (campaign?.videos || [])
    .slice(0, 8)
    .map((v) => v.views)
    .reverse();
  const engagementSamples = (campaign?.videos || [])
    .slice(0, 8)
    .map((v) => v.engagementRate)
    .reverse();

  return (
    <div className="space-y-5">
      {/* Optional Moderator Note */}
      {campaign.adminPinnedNote && (
        <div className="p-3.5 rounded-xl bg-[#06B6D4]/10 border border-[#06B6D4]/30 text-xs text-[#FAFAFA] flex flex-wrap items-center justify-between gap-2 backdrop-blur-md">
          <span>
            <strong className="text-[#06B6D4]">Moderator Note:</strong>{' '}
            {campaign.adminPinnedNote}
          </span>
          {campaign.adminBudgetStatus && (
            <span className="font-mono-num text-[#F59E0B] font-semibold">
              Pool Status: {campaign.adminBudgetStatus}
            </span>
          )}
        </div>
      )}

      {/* ROW 1: 4 Animated Wave KPI Cards + Compact 1-Line Economics Strip */}
      <div className="space-y-3">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          {/* Card 1: Views to Beat (#5) */}
          <SpatialCard3D variant="cyan" className="p-3.5 sm:p-5 relative overflow-hidden">
            <div className="relative z-10">
              <div className="text-[11px] sm:text-xs font-medium text-[#A1A1AA] leading-snug">
                Views to Beat (#5)
              </div>
              <div className="mt-2 text-lg sm:text-2xl font-bold text-[#06B6D4] leading-none whitespace-nowrap">
                <AnimatedCounter
                  value={campaign.kpis.viewsToBeat5th}
                  format="compact"
                />
              </div>
            </div>
            <FullBleedSparkline
              id="kpi-5th"
              values={viewSamples}
              color="#06B6D4"
            />
          </SpatialCard3D>

          {/* Card 2: Median of Top Videos */}
          <SpatialCard3D className="p-3.5 sm:p-5 relative overflow-hidden">
            <div className="relative z-10">
              <div className="text-[11px] sm:text-xs font-medium text-[#A1A1AA] leading-snug">
                Median of Top Videos
              </div>
              <div className="mt-2 text-lg sm:text-2xl font-bold text-[#FAFAFA] leading-none whitespace-nowrap">
                <AnimatedCounter
                  value={campaign.kpis.medianViews}
                  format="compact"
                />
              </div>
            </div>
            <FullBleedSparkline
              id="kpi-median"
              values={viewSamples.map((v) => Math.round(v * 0.78))}
              color="#60A5FA"
            />
          </SpatialCard3D>

          {/* Card 3: Best Video */}
          <SpatialCard3D variant="emerald" className="p-3.5 sm:p-5 relative overflow-hidden">
            <div className="relative z-10">
              <div className="text-[11px] sm:text-xs font-medium text-[#A1A1AA] leading-snug">
                Best Video
              </div>
              <div className="mt-2 text-lg sm:text-2xl font-bold text-[#10B981] leading-none whitespace-nowrap">
                <AnimatedCounter
                  value={campaign.kpis.bestVideoViews}
                  format="compact"
                />
              </div>
            </div>
            <FullBleedSparkline
              id="kpi-best"
              values={viewSamples}
              color="#10B981"
            />
          </SpatialCard3D>

          {/* Card 4: Avg. Engagement */}
          <SpatialCard3D className="p-3.5 sm:p-5 relative overflow-hidden">
            <div className="relative z-10">
              <div className="text-[11px] sm:text-xs font-medium text-[#A1A1AA] leading-snug">
                Avg. Engagement
              </div>
              <div className="mt-2 text-lg sm:text-2xl font-bold text-[#FAFAFA] leading-none whitespace-nowrap">
                <AnimatedCounter
                  value={campaign.kpis.avgEngagement}
                  format="percent"
                />
              </div>
            </div>
            <FullBleedSparkline
              id="kpi-eng"
              values={engagementSamples}
              color="#38BDF8"
            />
          </SpatialCard3D>
        </div>

        {/* Compact 1-Line Economics Strip */}
        <div className="px-4 py-3 rounded-xl bg-[#121216]/80 border border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-[#71717A]">Opportunity Score:</span>
            <span className="font-mono-num font-bold text-[#06B6D4]">
              {campaign.opportunityScore ?? 70}/100
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[#71717A]">CPM:</span>
            <span className="font-mono-num font-semibold text-[#FAFAFA]">
              ${campaign.cpmRate?.toFixed(2) ?? '1.50'}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[#71717A]">Max Payout:</span>
            <span className="font-mono-num font-semibold text-[#FAFAFA]">
              ${campaign.maxPayoutPerClip ?? 500}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[#71717A]">Budget Left:</span>
            <span className="font-mono-num font-semibold text-[#10B981]">
              ${(campaign.budgetRemaining ?? 0).toLocaleString()}
              {typeof campaign.budgetRemainingPercent === 'number'
                ? ` (${campaign.budgetRemainingPercent}%)`
                : ''}
            </span>
          </div>
          {!campaign.rules.aiBanned ? (
            <span className="text-[#10B981] font-semibold flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5" />
              AI Remix Permitted
            </span>
          ) : (
            <span className="text-[#F59E0B] font-medium flex items-center gap-1">
              <AlertTriangle className="w-3.5 h-3.5" />
              Original Footage Only
            </span>
          )}
        </div>
      </div>

      {/* ROW 2: 2-Column Bento Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        {/* Left Bento Card: Brief, Hashtags & Required Copy */}
        <SpatialCard3D className="p-5 flex flex-col justify-between gap-4">
          <div className="space-y-4">
            {/* Header + Brief Summary */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold text-[#FAFAFA]">
                  Brief &amp; Mandatory Copy
                </h3>
                {campaign.servedFromCache && (
                  <span className="text-[10px] text-[#06B6D4] font-medium">
                    &lt;6h cache
                  </span>
                )}
              </div>
              <p className="text-xs text-[#A1A1AA] leading-relaxed">
                {campaign.summary}
              </p>
            </div>

            {/* Mandatory Hashtags */}
            <div className="space-y-2 pt-2 border-t border-white/10">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-[#A1A1AA]">
                  Mandatory Hashtags
                </span>
                {campaign.rules.mandatoryHashtags.length > 0 && (
                  <button
                    type="button"
                    onClick={() =>
                      handleCopy(allHashtags, 'all_tags', 'All hashtags copied')
                    }
                    className="text-[11px] text-[#06B6D4] hover:underline flex items-center gap-1 cursor-pointer"
                  >
                    {copiedId === 'all_tags' ? (
                      <Check className="w-3 h-3 text-[#10B981]" />
                    ) : (
                      <Copy className="w-3 h-3" />
                    )}
                    <span>{copiedId === 'all_tags' ? 'Copied' : 'Copy All'}</span>
                  </button>
                )}
              </div>

              {campaign.rules.mandatoryHashtags.length === 0 ? (
                <p className="text-xs text-[#71717A]">
                  No mandatory hashtags declared.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {campaign.rules.mandatoryHashtags.map((tag) => (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => handleCopy(tag, `tag_${tag}`, 'Hashtag copied')}
                      className="px-2.5 py-1 rounded-lg bg-[#06B6D4]/10 hover:bg-[#06B6D4]/20 border border-[#06B6D4]/30 text-xs font-medium text-[#06B6D4] flex items-center gap-1.5 transition-colors cursor-pointer"
                    >
                      <span>{tag}</span>
                      {copiedId === `tag_${tag}` ? (
                        <Check className="w-3 h-3" />
                      ) : (
                        <Copy className="w-3 h-3 opacity-60" />
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Required Phrases & Bio URLs */}
            <div className="space-y-2 pt-2 border-t border-white/10">
              <span className="text-xs font-semibold text-[#A1A1AA]">
                Required Captions &amp; Bio Links
              </span>

              {campaign.rules.requiredPhrases.length === 0 &&
              campaign.rules.requiredBioUrls.length === 0 ? (
                <p className="text-xs text-[#71717A]">
                  No mandatory caption phrases or bio URLs specified.
                </p>
              ) : (
                <div className="space-y-2">
                  {campaign.rules.requiredPhrases.map((phrase, idx) => (
                    <div
                      key={`${phrase.text}_${idx}`}
                      className="flex items-start justify-between gap-3 p-2.5 rounded-lg bg-[#09090B]/90 border border-white/10"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="text-xs font-medium text-[#FAFAFA] break-words">
                          &ldquo;{phrase.text}&rdquo;
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-1.5 py-0.5 rounded bg-white/[0.06] text-[10px] text-[#A1A1AA]">
                            {phrase.source.includes('Doc') ? 'Doc' : 'Page'}
                          </span>
                          {phrase.appliesWhenKeywords &&
                          phrase.appliesWhenKeywords.length > 0 ? (
                            <span className="px-1.5 py-0.5 rounded bg-[#F59E0B]/15 border border-[#F59E0B]/30 text-[10px] text-[#F59E0B] font-medium">
                              {phrase.appliesWhenKeywords.join(', ')}
                            </span>
                          ) : (
                            <span className="px-1.5 py-0.5 rounded bg-white/[0.04] text-[10px] text-[#71717A]">
                              All Videos
                            </span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(phrase.text, `phr_${idx}`, 'Phrase copied')
                        }
                        className="p-1 rounded-md text-[#A1A1AA] hover:text-[#06B6D4] hover:bg-white/5 shrink-0 cursor-pointer"
                      >
                        {copiedId === `phr_${idx}` ? (
                          <Check className="w-3.5 h-3.5 text-[#10B981]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  ))}

                  {campaign.rules.requiredBioUrls.map((bio, idx) => (
                    <div
                      key={`${bio.url}_${idx}`}
                      className="flex items-center justify-between gap-3 p-2.5 rounded-lg bg-[#09090B]/90 border border-white/10"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-[#06B6D4] truncate">
                          {bio.url}
                        </div>
                        <div className="flex items-center gap-1.5 pt-0.5">
                          <span className="px-1.5 py-0.5 rounded bg-white/[0.06] text-[10px] text-[#A1A1AA]">
                            {bio.source.includes('Doc') ? 'Doc' : 'Page'}
                          </span>
                          <span className="text-[10px] text-[#71717A]">Bio Link</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          handleCopy(bio.url, `bio_${idx}`, 'Bio URL copied')
                        }
                        className="p-1 rounded-md text-[#A1A1AA] hover:text-[#06B6D4] hover:bg-white/5 shrink-0 cursor-pointer"
                      >
                        {copiedId === `bio_${idx}` ? (
                          <Check className="w-3.5 h-3.5 text-[#10B981]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </SpatialCard3D>

        {/* Right Bento Card: Rules & Source Materials (With Internal Sub-Tabs) */}
        <SpatialCard3D className="p-5 flex flex-col justify-between gap-4">
          <div className="space-y-3.5">
            {/* Sub-Tab Header Switcher */}
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <div className="flex items-center gap-1 p-0.5 rounded-lg bg-[#09090B]/80 border border-white/10">
                <button
                  type="button"
                  onClick={() => setRightBentoTab('rules')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    rightBentoTab === 'rules'
                      ? 'bg-white/10 text-[#FAFAFA]'
                      : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                  }`}
                >
                  Editing &amp; Prohibited Rules
                </button>
                <button
                  type="button"
                  onClick={() => setRightBentoTab('materials')}
                  className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                    rightBentoTab === 'materials'
                      ? 'bg-white/10 text-[#FAFAFA]'
                      : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
                  }`}
                >
                  Materials &amp; Docs ({campaign.materials.length})
                </button>
              </div>
            </div>

            {/* Sub-Tab 1: Content Rules & Prohibitions */}
            {rightBentoTab === 'rules' && (
              <div className="space-y-4">
                {/* Editing Rules */}
                <div className="space-y-2">
                  <span className="text-xs font-semibold text-[#FAFAFA]">
                    Content Formatting Rules
                  </span>
                  {campaign.rules.contentRules.length === 0 ? (
                    <p className="text-xs text-[#71717A]">
                      No explicit formatting rules extracted.
                    </p>
                  ) : (
                    <ul className="space-y-1.5">
                      {campaign.rules.contentRules.map((rule, idx) => (
                        <li
                          key={`${rule.text}_${idx}`}
                          className="text-xs text-[#FAFAFA] flex items-start gap-2"
                        >
                          <span className="text-[#06B6D4] font-semibold mt-0.5">•</span>
                          <div>
                            <span>{rule.text}</span>
                            <span className="text-[#71717A] ml-1.5 text-[11px]">
                              ({rule.source.includes('Doc') ? 'Doc' : 'Page'})
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}

                  {(campaign.rules.minClipSeconds ||
                    campaign.rules.maxClipSeconds ||
                    campaign.rules.audienceGeoRequirement) && (
                    <div className="flex flex-wrap gap-2.5 pt-1 text-xs text-[#A1A1AA]">
                      {campaign.rules.minClipSeconds && (
                        <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10">
                          Min: {campaign.rules.minClipSeconds}s
                        </span>
                      )}
                      {campaign.rules.maxClipSeconds && (
                        <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10">
                          Max: {campaign.rules.maxClipSeconds}s
                        </span>
                      )}
                      {campaign.rules.audienceGeoRequirement && (
                        <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10">
                          Geo: {campaign.rules.audienceGeoRequirement}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                {/* Prohibited Content */}
                <div className="space-y-2 pt-3 border-t border-white/10">
                  <span className="text-xs font-semibold text-[#F43F5E]">
                    Prohibited Content
                  </span>
                  {campaign.rules.prohibitedContent.length === 0 ? (
                    <p className="text-xs text-[#71717A]">
                      No specific prohibited terms declared.
                    </p>
                  ) : (
                    <ul className="space-y-1.5">
                      {campaign.rules.prohibitedContent.map((rule, idx) => (
                        <li
                          key={`${rule.text}_${idx}`}
                          className="text-xs text-[#FAFAFA] flex items-start gap-2"
                        >
                          <span className="text-[#F43F5E] font-semibold mt-0.5">×</span>
                          <div>
                            <span>{rule.text}</span>
                            <span className="text-[#71717A] ml-1.5 text-[11px]">
                              ({rule.source.includes('Doc') ? 'Doc' : 'Page'})
                            </span>
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            )}

            {/* Sub-Tab 2: Materials & External Docs */}
            {rightBentoTab === 'materials' && (
              <div className="space-y-3">
                {campaign.materials.length === 0 ? (
                  <p className="text-xs text-[#71717A] py-6 text-center">
                    No external material folders or accounts detected.
                  </p>
                ) : (
                  <div className="divide-y divide-white/10 max-h-[300px] overflow-y-auto">
                    {campaign.materials.map((mat, idx) => {
                      const Icon =
                        mat.type === 'Doc'
                          ? FileText
                          : mat.type === 'Video'
                          ? Video
                          : mat.type === 'Example Account'
                          ? UserCheck
                          : FolderOpen;

                      return (
                        <div
                          key={`${mat.id}_${idx}`}
                          className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-7 h-7 rounded-lg bg-white/[0.05] border border-white/10 flex items-center justify-center text-[#06B6D4] shrink-0">
                              <Icon className="w-3.5 h-3.5" />
                            </div>
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[#FAFAFA] truncate">
                                {mat.label}
                              </div>
                              <div className="flex items-center gap-1.5 pt-0.5">
                                <span className="px-1.5 py-0.2 rounded bg-white/[0.06] text-[10px] text-[#06B6D4]">
                                  {mat.type === 'Example Account'
                                    ? 'Account'
                                    : mat.type === 'Example Channel'
                                    ? 'Channel'
                                    : mat.type}
                                </span>
                                <span className="text-[10px] text-[#71717A]">
                                  {mat.source.includes('Doc') ? 'Doc' : 'Page'}
                                </span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() =>
                                handleCopy(mat.url, mat.id, 'Material link copied')
                              }
                              className="p-1 rounded-md text-[#A1A1AA] hover:text-[#06B6D4] hover:bg-white/5 cursor-pointer"
                            >
                              {copiedId === mat.id ? (
                                <Check className="w-3.5 h-3.5 text-[#10B981]" />
                              ) : (
                                <Copy className="w-3.5 h-3.5" />
                              )}
                            </button>
                            <a
                              href={mat.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-1 rounded-md text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-white/5"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Linked Docs Status */}
                {docs.length > 0 && (
                  <div className="pt-2 border-t border-white/10 space-y-1.5">
                    {docs.map((doc, idx) => (
                      <div
                        key={`${doc.id}_${idx}`}
                        className="p-2 rounded-lg bg-[#09090B]/90 border border-white/10 flex items-center justify-between text-xs"
                      >
                        <div className="flex items-center gap-1.5 truncate">
                          <Link2 className="w-3.5 h-3.5 text-[#06B6D4] shrink-0" />
                          <span className="text-[#FAFAFA] truncate">{doc.label}</span>
                        </div>
                        <span
                          className={`text-[11px] font-medium shrink-0 ${
                            doc.docReadStatus === 'read'
                              ? 'text-[#10B981]'
                              : 'text-[#F59E0B]'
                          }`}
                        >
                          {doc.docReadStatus === 'read'
                            ? `Read (${doc.docCharCount?.toLocaleString() || 0} chars)`
                            : 'Pending'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </SpatialCard3D>
      </div>
    </div>
  );
}
