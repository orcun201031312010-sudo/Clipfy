import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  AlertCircle,
  Bookmark,
  CheckCircle2,
  Heart,
  MessageCircle,
  Music2,
  Play,
  Share2,
  ThumbsUp,
} from 'lucide-react';
import type { Campaign } from '../../../shared/types';
import { parseCompliantCaptionSegments } from '../../lib/spatialHelpers';

export type PreviewPlatform = 'tiktok' | 'reels' | 'shorts';

interface PhoneMockup3DProps {
  campaign?: Campaign | null;
  hookText?: string;
  caption?: string;
  videoUrl?: string;
  authorHandle?: string;
  captionStyle?: 'bold_hormozi' | 'clean_minimal' | 'neon_pop';
  aspectRatio?: '9:16' | '1:1' | '16:9';
  idPrefix?: string;
}

export function PhoneMockup3D({
  campaign,
  hookText = '',
  caption = '',
  videoUrl,
  authorHandle = '@yourhandle',
  captionStyle = 'bold_hormozi',
  aspectRatio = '9:16',
  idPrefix = 'phone',
}: PhoneMockup3DProps) {
  const [platform, setPlatform] = useState<PreviewPlatform>('tiktok');
  const [tilt, setTilt] = useState({ rx: 0, ry: 0 });

  const safeRules = campaign?.rules || {
    aiBanned: false,
    mandatoryHashtags: [],
    requiredPhrases: [],
    requiredBioUrls: [],
    contentRules: [],
    prohibitedContent: [],
    otherRequirements: [],
  };

  const compliance = useMemo(
    () => parseCompliantCaptionSegments(caption, safeRules),
    [caption, safeRules]
  );

  const isPlayableMp4 = Boolean(
    videoUrl &&
      (videoUrl.startsWith('/api/uploads/') ||
        /\.mp4(\?|$)/i.test(videoUrl) ||
        videoUrl.startsWith('blob:'))
  );

  function handlePointerMove(e: React.PointerEvent<HTMLDivElement>) {
    if (
      typeof window === 'undefined' ||
      !window.matchMedia?.('(pointer: fine)').matches
    ) {
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = (e.clientX - rect.left) / rect.width - 0.5;
    const ny = (e.clientY - rect.top) / rect.height - 0.5;
    setTilt({ rx: -ny * 8, ry: nx * 10 });
  }

  const hookClass =
    captionStyle === 'neon_pop'
      ? 'bg-[#09090B]/75 border border-[#06B6D4]/60 text-[#22D3EE] shadow-[0_0_24px_rgba(6,182,212,0.4)] font-extrabold tracking-tight uppercase'
      : captionStyle === 'clean_minimal'
      ? 'bg-black/55 backdrop-blur-md border border-white/15 text-white font-semibold'
      : 'bg-[#FACC15] text-[#09090B] font-black uppercase tracking-tight shadow-[0_4px_20px_rgba(0,0,0,0.65)]';

  const campaignTitle = campaign?.title || 'Creator Rewards Clip';

  return (
    <div className="flex flex-col items-center gap-3.5 w-full">
      {/* Platform Segmented Switcher */}
      <div
        role="tablist"
        aria-label="Preview mobile feed platform"
        className="inline-flex items-center p-1 rounded-xl bg-[#09090B]/90 border border-white/10"
      >
        {(
          [
            ['tiktok', 'TikTok UI'],
            ['reels', 'Reels UI'],
            ['shorts', 'Shorts UI'],
          ] as const
        ).map(([key, label]) => {
          const active = platform === key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setPlatform(key)}
              className={`relative px-3 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                active ? 'text-[#09090B]' : 'text-[#A1A1AA] hover:text-[#FAFAFA]'
              }`}
            >
              {active && (
                <motion.span
                  layoutId={`${idPrefix}-platform-pill`}
                  transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                  className="absolute inset-0 rounded-lg bg-[#06B6D4]"
                />
              )}
              <span className="relative z-10">{label}</span>
            </button>
          );
        })}
      </div>

      {/* 3D Perspective Phone Frame */}
      <div
        onPointerMove={handlePointerMove}
        onPointerLeave={() => setTilt({ rx: 0, ry: 0 })}
        style={{ perspective: 1000 }}
        className="w-full max-w-[270px] mx-auto"
      >
        <motion.div
          animate={{ rotateX: tilt.rx, rotateY: tilt.ry }}
          transition={{ type: 'spring', stiffness: 200, damping: 22 }}
          className="relative w-full aspect-[9/16] rounded-[34px] p-2 bg-gradient-to-b from-zinc-700/80 via-zinc-900 to-zinc-800/80 shadow-[0_24px_60px_rgba(0,0,0,0.7),0_0_32px_rgba(6,182,212,0.14)] border border-white/15"
        >
          {/* Phone Screen */}
          <div className="relative w-full h-full rounded-[26px] overflow-hidden bg-[#06070A] flex flex-col justify-between">
            {/* Dynamic Island */}
            <div className="absolute top-2.5 left-1/2 -translate-x-1/2 z-30 w-20 h-4 rounded-full bg-black border border-white/10" />

            {/* Top Platform Status Chrome */}
            <div className="relative z-20 pt-8 px-4 flex items-center justify-between text-[10px] font-semibold text-white/80">
              <span>
                {platform === 'tiktok'
                  ? 'Following · For You'
                  : platform === 'reels'
                  ? 'Reels'
                  : 'Shorts'}
              </span>
              <span className="font-mono-num text-[9px] text-[#06B6D4]">
                {aspectRatio}
              </span>
            </div>

            {/* Video / Animated Kinetic Waveform Backdrop */}
            {isPlayableMp4 && videoUrl ? (
              <video
                src={videoUrl}
                controls
                playsInline
                loop
                muted
                className="absolute inset-0 w-full h-full object-cover z-0"
              />
            ) : (
              <div
                aria-hidden="true"
                className="absolute inset-0 z-0 bg-[radial-gradient(circle_at_30%_25%,rgba(6,182,212,0.28),transparent_55%),radial-gradient(circle_at_75%_70%,rgba(16,185,129,0.22),transparent_55%),linear-gradient(180deg,#09090B_0%,#11131A_100%)] flex flex-col items-center justify-center gap-3 px-6"
              >
                <div className="w-12 h-12 rounded-full bg-white/10 border border-white/20 flex items-center justify-center backdrop-blur-sm">
                  <Play className="w-5 h-5 text-white fill-white/90 ml-0.5" />
                </div>
                <div className="flex items-end gap-1 h-7">
                  {[0.4, 0.9, 0.55, 1, 0.7, 0.85, 0.45].map((h, idx) => (
                    <motion.span
                      key={idx}
                      animate={{ scaleY: [h, 1 - h * 0.4, h] }}
                      transition={{
                        repeat: Infinity,
                        duration: 1.4,
                        delay: idx * 0.12,
                      }}
                      className="w-1 h-full rounded-full bg-[#06B6D4]/70 origin-bottom"
                    />
                  ))}
                </div>
              </div>
            )}

            {/* Opening Hook Overlay */}
            <div className="relative z-20 px-4 my-auto flex justify-center pointer-events-none">
              <div
                className={`px-3 py-1.5 rounded-lg text-center text-xs leading-snug max-w-[92%] ${hookClass}`}
              >
                {hookText.trim() || 'Opening 3-sec viral hook overlay...'}
              </div>
            </div>

            {/* Bottom Caption + Right Engagement Rail */}
            <div className="relative z-20 p-3.5 pt-8 bg-gradient-to-t from-black/95 via-black/75 to-transparent flex items-end justify-between gap-2">
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="text-[11px] font-bold text-white truncate">
                  {authorHandle}
                </div>
                <div className="text-[11px] leading-relaxed text-zinc-200 max-h-20 overflow-y-auto pr-1 break-words">
                  {compliance.segments.length === 0 ? (
                    <span className="text-zinc-500">
                      Type a caption to verify hashtags &amp; brief phrases live...
                    </span>
                  ) : (
                    compliance.segments.map((seg, idx) => {
                      if (seg.kind === 'hashtag_ok' || seg.kind === 'phrase_ok') {
                        return (
                          <span
                            key={idx}
                            className="text-[#10B981] font-semibold underline decoration-[#10B981]/50 underline-offset-2"
                          >
                            {seg.text}
                          </span>
                        );
                      }
                      if (seg.kind === 'hashtag_extra') {
                        return (
                          <span key={idx} className="text-[#06B6D4]">
                            {seg.text}
                          </span>
                        );
                      }
                      return <span key={idx}>{seg.text}</span>;
                    })
                  )}
                </div>
                <div className="flex items-center gap-1.5 text-[10px] text-zinc-400">
                  <Music2 className="w-3 h-3 shrink-0" />
                  <span className="truncate">{campaignTitle}</span>
                </div>
              </div>

              {/* Platform Action Column */}
              <div className="flex flex-col items-center gap-2.5 text-white shrink-0 pb-1">
                {platform === 'shorts' ? (
                  <>
                    <div className="flex flex-col items-center gap-0.5">
                      <ThumbsUp className="w-4 h-4" />
                      <span className="text-[9px] font-mono-num">18K</span>
                    </div>
                    <div className="flex flex-col items-center gap-0.5">
                      <MessageCircle className="w-4 h-4" />
                      <span className="text-[9px] font-mono-num">412</span>
                    </div>
                    <Share2 className="w-4 h-4" />
                  </>
                ) : (
                  <>
                    <div className="flex flex-col items-center gap-0.5">
                      <Heart className="w-4 h-4 fill-rose-500 text-rose-500" />
                      <span className="text-[9px] font-mono-num">24.8K</span>
                    </div>
                    <div className="flex flex-col items-center gap-0.5">
                      <MessageCircle className="w-4 h-4" />
                      <span className="text-[9px] font-mono-num">319</span>
                    </div>
                    {platform === 'tiktok' && (
                      <Bookmark className="w-4 h-4 fill-amber-400 text-amber-400" />
                    )}
                    <Share2 className="w-4 h-4" />
                  </>
                )}
              </div>
            </div>
          </div>
        </motion.div>
      </div>

      {/* Live Compliance Readout Below Phone */}
      <div className="w-full max-w-[290px] rounded-xl bg-[#09090B]/90 border border-white/10 p-3 space-y-1.5 text-[11px]">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold text-[#FAFAFA] flex items-center gap-1.5">
            {compliance.allCompliant ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-[#10B981]" />
            ) : (
              <AlertCircle className="w-3.5 h-3.5 text-[#F43F5E]" />
            )}
            {compliance.allCompliant ? 'Brief Rules Satisfied' : 'Compliance Check'}
          </span>
          <span className="font-mono-num text-[#71717A]">
            {compliance.matchedHashtags.length}/
            {Math.max(safeRules.mandatoryHashtags.length, 0)} tags
          </span>
        </div>

        {compliance.missingHashtags.length > 0 &&
          compliance.matchedHashtags.length === 0 && (
            <div className="text-[#F43F5E] truncate">
              Missing tag: {safeRules.mandatoryHashtags[0]}
            </div>
          )}

        {compliance.missingPhrases.length > 0 && (
          <div className="text-[#F59E0B] truncate">
            Required phrase: &ldquo;{compliance.missingPhrases[0].text}&rdquo;
          </div>
        )}

        {compliance.skippedPhrasesCount > 0 && (
          <div className="text-[#71717A]">
            {compliance.skippedPhrasesCount} product-scoped phrase(s) skipped (not triggered by caption)
          </div>
        )}
      </div>
    </div>
  );
}
