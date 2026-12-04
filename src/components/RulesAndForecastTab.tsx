import React, { useState } from 'react';
import {
  Check,
  Copy,
  ExternalLink,
  FileText,
  FolderOpen,
  Link2,
  ShieldCheck,
  UserCheck,
  Video,
} from 'lucide-react';
import type { Campaign, PublicUser } from '../../shared/types';

interface RulesAndForecastTabProps {
  campaign: Campaign;
  user: PublicUser;
}

export function RulesAndForecastTab({
  campaign,
  user,
}: RulesAndForecastTabProps) {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  function handleCopy(text: string, id: string) {
    navigator.clipboard.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1600);
  }

  const allHashtags = campaign.rules.mandatoryHashtags.join(' ');
  const docs = campaign.materials.filter((m) => m.type === 'Doc');

  return (
    <div className="space-y-6">
      {/* Campaign Brief Summary */}
      <div className="p-5 rounded-xl bg-[#121216] border border-[#27272A] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-sm font-semibold text-[#FAFAFA]">
            Campaign Brief Summary
          </div>
          <p className="text-xs text-[#A1A1AA]">
            {campaign.summary}
          </p>
          {campaign.rules.aiBanned && campaign.rules.aiBanReasons.length > 0 && (
            <p className="text-xs text-[#F59E0B] pt-1">
              AI Policy: {campaign.rules.aiBanReasons.join(' · ')}
            </p>
          )}
        </div>
        {!campaign.rules.aiBanned && (
          <div className="px-3 py-1.5 rounded-lg bg-[#10B981]/15 border border-[#10B981]/30 text-xs font-semibold text-[#10B981] whitespace-nowrap shrink-0 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5" />
            AI Remix Permitted
          </div>
        )}
      </div>

      {campaign.materialsLocked && (
        <div className="p-4 rounded-xl bg-[#F59E0B]/10 border border-[#F59E0B]/30 text-xs text-[#F59E0B]">
          Campaign materials are currently gated behind Content Rewards Join wall. Connect Content Rewards cookies or enable the Admin Shared Bot auto-join and click Re-run research.
        </div>
      )}

      {/* Mandatory Hashtags & Required Phrases */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-[#121216] border border-[#27272A] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold text-[#FAFAFA]">
              Mandatory Hashtags
            </h3>
            {campaign.rules.mandatoryHashtags.length > 0 && (
              <button
                type="button"
                onClick={() => handleCopy(allHashtags, 'all_tags')}
                className="px-2.5 py-1 rounded-md bg-[#18181B] hover:bg-[#27272A] border border-[#27272A] text-xs text-[#06B6D4] flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                {copiedId === 'all_tags' ? (
                  <Check className="w-3 h-3" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                {copiedId === 'all_tags' ? 'Copied' : 'Copy All'}
              </button>
            )}
          </div>

          {campaign.rules.mandatoryHashtags.length === 0 ? (
            <p className="text-xs text-[#71717A]">
              No mandatory hashtags declared. Discovery automatically runs keyword queries from title and brief.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {campaign.rules.mandatoryHashtags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => handleCopy(tag, `tag_${tag}`)}
                  className="px-3 py-1.5 rounded-lg bg-[#06B6D4]/10 hover:bg-[#06B6D4]/20 border border-[#06B6D4]/30 text-xs font-medium text-[#06B6D4] flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <span>{tag}</span>
                  {copiedId === `tag_${tag}` ? (
                    <Check className="w-3 h-3" />
                  ) : (
                    <Copy className="w-3 h-3 opacity-70" />
                  )}
                </button>
              ))}
            </div>
          )}

          {/* Required Phrases & Bio URLs */}
          <div className="pt-4 border-t border-[#27272A] space-y-3">
            <h4 className="text-xs font-semibold text-[#A1A1AA]">
              Required Phrases & Bio URLs
            </h4>
            {campaign.rules.requiredPhrases.length === 0 &&
            campaign.rules.requiredBioUrls.length === 0 ? (
              <p className="text-xs text-[#71717A]">
                No mandatory caption phrases or bio links specified.
              </p>
            ) : (
              <div className="space-y-2.5">
                {campaign.rules.requiredPhrases.map((phrase, idx) => (
                  <div
                    key={`${phrase.text}_${idx}`}
                    className="flex items-start justify-between gap-3 p-3 rounded-lg bg-[#09090B] border border-[#27272A]"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="text-xs font-medium text-[#FAFAFA] break-words">
                        &ldquo;{phrase.text}&rdquo;
                      </div>
                      <div className="text-[11px] text-[#71717A]">
                        Caption phrase · {phrase.source}
                      </div>
                      {phrase.appliesWhenKeywords && phrase.appliesWhenKeywords.length > 0 ? (
                        <div className="text-[11px] text-[#F59E0B] break-words">
                          Product-scoped: only required on videos mentioning{' '}
                          {phrase.appliesWhenKeywords.join(', ')}
                        </div>
                      ) : (
                        <div className="text-[11px] text-[#71717A]">
                          Applies to every video
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(phrase.text, `phr_${idx}`)}
                      aria-label={`Copy phrase ${phrase.text}`}
                      className="p-1.5 rounded-md text-[#A1A1AA] hover:text-[#06B6D4] hover:bg-[#18181B] shrink-0 cursor-pointer"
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
                    className="flex items-center justify-between gap-3 p-3 rounded-lg bg-[#09090B] border border-[#27272A]"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-[#06B6D4] truncate">
                        {bio.url}
                      </div>
                      <div className="text-[11px] text-[#71717A]">
                        Required Bio URL · {bio.source}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopy(bio.url, `bio_${idx}`)}
                      aria-label={`Copy bio url ${bio.url}`}
                      className="p-1.5 rounded-md text-[#A1A1AA] hover:text-[#06B6D4] hover:bg-[#18181B] shrink-0 cursor-pointer"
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

        {/* Content Rules & Prohibited Content */}
        <div className="bg-[#121216] border border-[#27272A] rounded-xl p-5 space-y-5">
          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-[#FAFAFA]">
              Content & Editing Rules
            </h3>
            {campaign.rules.contentRules.length === 0 ? (
              <p className="text-xs text-[#71717A]">
                No explicit formatting rules extracted.
              </p>
            ) : (
              <ul className="space-y-2">
                {campaign.rules.contentRules.map((rule, idx) => (
                  <li
                    key={`${rule.text}_${idx}`}
                    className="text-xs text-[#FAFAFA] flex items-start gap-2"
                  >
                    <span className="text-[#06B6D4] font-semibold mt-0.5">•</span>
                    <div>
                      <span>{rule.text}</span>
                      <span className="text-[#71717A] ml-1.5">
                        · {rule.source}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}

            {(campaign.rules.minClipSeconds ||
              campaign.rules.maxClipSeconds ||
              campaign.rules.audienceGeoRequirement) && (
              <div className="flex flex-wrap gap-3 pt-1 text-xs text-[#A1A1AA]">
                {campaign.rules.minClipSeconds && (
                  <span>Min Length: {campaign.rules.minClipSeconds}s</span>
                )}
                {campaign.rules.maxClipSeconds && (
                  <span>Max Length: {campaign.rules.maxClipSeconds}s</span>
                )}
                {campaign.rules.audienceGeoRequirement && (
                  <span>Target Geo: {campaign.rules.audienceGeoRequirement}</span>
                )}
              </div>
            )}
          </div>

          <div className="pt-4 border-t border-[#27272A] space-y-3">
            <h3 className="text-sm font-semibold text-[#F43F5E]">
              Prohibited Content
            </h3>
            {campaign.rules.prohibitedContent.length === 0 ? (
              <p className="text-xs text-[#71717A]">
                No specific prohibited terms listed.
              </p>
            ) : (
              <ul className="space-y-2">
                {campaign.rules.prohibitedContent.map((rule, idx) => (
                  <li
                    key={`${rule.text}_${idx}`}
                    className="text-xs text-[#FAFAFA] flex items-start gap-2"
                  >
                    <span className="text-[#F43F5E] font-semibold mt-0.5">×</span>
                    <div>
                      <span>{rule.text}</span>
                      <span className="text-[#71717A] ml-1.5">
                        · {rule.source}
                      </span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Provided Materials & Linked Documents */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-[#121216] border border-[#27272A] rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-[#FAFAFA]">
              Provided Materials ({campaign.materials.length})
            </h3>
            <span className="text-xs text-[#71717A]">
              Cleaned of global site links
            </span>
          </div>

          {campaign.materials.length === 0 ? (
            <p className="text-xs text-[#71717A]">
              No external reference folders or accounts detected yet.
            </p>
          ) : (
            <div className="divide-y divide-[#27272A]">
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
                    className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-[#18181B] border border-[#27272A] flex items-center justify-center text-[#06B6D4] shrink-0">
                        <Icon className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-[#FAFAFA] truncate">
                          {mat.label}
                        </div>
                        <div className="text-[11px] text-[#71717A] truncate">
                          {mat.type} · {mat.source}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleCopy(mat.url, mat.id)}
                        aria-label={`Copy ${mat.label} URL`}
                        className="p-1.5 rounded-md text-[#A1A1AA] hover:text-[#06B6D4] hover:bg-[#18181B] cursor-pointer"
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
                        aria-label={`Open ${mat.label}`}
                        className="p-1.5 rounded-md text-[#A1A1AA] hover:text-[#FAFAFA] hover:bg-[#18181B]"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Linked Documents & Diagnostics */}
        <div className="bg-[#121216] border border-[#27272A] rounded-xl p-5 space-y-4">
          <h3 className="text-sm font-semibold text-[#FAFAFA]">
            Linked Documents & Extraction Log
          </h3>

          {docs.length > 0 && (
            <div className="space-y-2">
              {docs.map((doc, idx) => (
                <div
                  key={`${doc.id}_${idx}`}
                  className="p-3 rounded-lg bg-[#09090B] border border-[#27272A] flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Link2 className="w-3.5 h-3.5 text-[#06B6D4] shrink-0" />
                    <span className="text-xs text-[#FAFAFA] truncate">
                      {doc.label}
                    </span>
                  </div>
                  <span
                    className={`text-xs font-medium shrink-0 ${
                      doc.docReadStatus === 'read'
                        ? 'text-[#10B981]'
                        : 'text-[#F59E0B]'
                    }`}
                  >
                    {doc.docReadStatus === 'read'
                      ? `Read (${doc.docCharCount?.toLocaleString() || 0} chars)`
                      : 'Private / Pending'}
                  </span>
                </div>
              ))}
            </div>
          )}

          <div className="space-y-1.5">
            {campaign.diagnostics.map((line, i) => (
              <div key={i} className="text-xs text-[#A1A1AA]">
                • {line}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
