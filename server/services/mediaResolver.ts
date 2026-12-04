import type { Campaign, RemixJob, SystemConfig, User } from '../../shared/types';
import {
  extractInstagramEmbedMp4Url,
  extractInstagramShortcode,
  extractYouTubeVideoId,
  isSocialWebpageUrl,
  normalizeApifyActorId,
  pickBestApifyMp4Url,
  pickProgressiveMp4FromYoutubePlayer,
  pickTikwmMp4Url,
} from '../../shared/engine';
import { decryptSecret } from '../vault';
import { scheduleCrayoPipeline } from './crayo';

export interface ResolveMp4Result {
  resolved: boolean;
  mp4Url?: string;
  stepUsed:
    | 'cached_direct'
    | 'youtubei_player'
    | 'tikwm_free'
    | 'instagram_embed'
    | 'apify_downloader'
    | 'manual_required';
  reason?: string;
}

const DEFAULT_APIFY_EXTRACTOR_ACTOR = 'apify~social-media-video-downloader';

function detectPlatformFromUrl(
  videoUrl: string
): 'TikTok' | 'Instagram Reels' | 'YouTube Shorts' | 'Other' {
  try {
    const host = new URL(videoUrl).hostname.toLowerCase();
    if (host.includes('tiktok.com')) return 'TikTok';
    if (host.includes('instagram.com') || host.includes('instagr.am')) {
      return 'Instagram Reels';
    }
    if (host.includes('youtube.com') || host.includes('youtu.be')) {
      return 'YouTube Shorts';
    }
  } catch {
    return 'Other';
  }
  return 'Other';
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function runApifyActorForMp4(params: {
  actorId: string;
  apifyToken: string;
  input: Record<string, unknown>;
  maxWaitMs?: number;
}): Promise<string | null> {
  const safeActor = normalizeApifyActorId(params.actorId);
  const maxWaitMs = params.maxWaitMs ?? 50_000;
  const startedAt = Date.now();

  const startResp = await fetch(
    `https://api.apify.com/v2/acts/${encodeURIComponent(safeActor)}/runs?token=${encodeURIComponent(
      params.apifyToken
    )}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params.input),
      signal: AbortSignal.timeout(55_000),
    }
  );
  if (!startResp.ok) return null;

  const startJson = (await startResp.json().catch(() => null)) as {
    data?: { id?: string; defaultDatasetId?: string; status?: string };
  } | null;
  const runId = startJson?.data?.id;
  let datasetId = startJson?.data?.defaultDatasetId;
  let status = startJson?.data?.status || 'RUNNING';
  if (!runId || !datasetId) return null;

  while (
    (status === 'READY' || status === 'RUNNING') &&
    Date.now() - startedAt < maxWaitMs
  ) {
    await sleep(2500);
    const pollResp = await fetch(
      `https://api.apify.com/v2/actor-runs/${encodeURIComponent(runId)}?token=${encodeURIComponent(
        params.apifyToken
      )}`,
      { signal: AbortSignal.timeout(55_000) }
    );
    if (!pollResp.ok) break;
    const pollJson = (await pollResp.json().catch(() => null)) as {
      data?: { defaultDatasetId?: string; status?: string };
    } | null;
    if (pollJson?.data?.defaultDatasetId) datasetId = pollJson.data.defaultDatasetId;
    status = pollJson?.data?.status || status;
  }

  const itemsResp = await fetch(
    `https://api.apify.com/v2/datasets/${encodeURIComponent(
      datasetId
    )}/items?token=${encodeURIComponent(params.apifyToken)}&limit=10&clean=true`,
    { signal: AbortSignal.timeout(55_000) }
  );
  if (!itemsResp.ok) return null;
  const items = (await itemsResp.json().catch(() => null)) as unknown;
  return pickBestApifyMp4Url(items);
}

async function resolveYoutubeProgressiveMp4ViaInnertube(
  videoUrl: string
): Promise<string | null> {
  const videoId = extractYouTubeVideoId(videoUrl);
  if (!videoId) return null;

  const clientConfigs = [
    {
      client: {
        clientName: 'ANDROID',
        clientVersion: '20.10.38',
        androidSdkVersion: 30,
        hl: 'en',
        gl: 'US',
      },
      userAgent:
        'com.google.android.youtube/20.10.38 (Linux; U; Android 11) gzip',
    },
    {
      client: {
        clientName: 'ANDROID_VR',
        clientVersion: '1.56.21',
        androidSdkVersion: 32,
        hl: 'en',
        gl: 'US',
      },
      userAgent:
        'com.google.android.apps.youtube.vr.oculus/1.56.21 (Linux; U; Android 12; Quest 3)',
    },
    {
      client: {
        clientName: 'IOS',
        clientVersion: '20.10.4',
        deviceMake: 'Apple',
        deviceModel: 'iPhone16,2',
        hl: 'en',
        gl: 'US',
      },
      userAgent:
        'com.google.ios.youtube/20.10.4 (iPhone16,2; U; CPU iOS 18_3_2 like Mac OS X;)',
    },
  ];

  for (const cfg of clientConfigs) {
    try {
      const resp = await fetch(
        'https://www.youtube.com/youtubei/v1/player?prettyPrint=false',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'User-Agent': cfg.userAgent,
          },
          body: JSON.stringify({
            videoId,
            context: { client: cfg.client },
            contentCheckOk: true,
            racyCheckOk: true,
          }),
          signal: AbortSignal.timeout(12000),
        }
      );

      if (!resp.ok) continue;
      const json = (await resp.json().catch(() => null)) as unknown;
      const directMp4 = pickProgressiveMp4FromYoutubePlayer(json);
      if (directMp4) return directMp4;
    } catch {
      // Try next mobile InnerTube client
    }
  }

  return null;
}

async function resolveTikTokMp4ViaTikwm(videoUrl: string): Promise<string | null> {
  try {
    const resp = await fetch(
      `https://www.tikwm.com/api/?url=${encodeURIComponent(videoUrl)}`,
      {
        headers: {
          Accept: 'application/json',
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        },
        signal: AbortSignal.timeout(12_000),
      }
    );
    if (!resp.ok) return null;
    const json = (await resp.json().catch(() => null)) as unknown;
    return pickTikwmMp4Url(json);
  } catch {
    return null;
  }
}

async function resolveInstagramReelMp4ViaEmbed(videoUrl: string): Promise<string | null> {
  const shortcode = extractInstagramShortcode(videoUrl);
  if (!shortcode) return null;

  const embedUrls = [
    `https://www.instagram.com/reel/${shortcode}/embed/captioned/`,
    `https://www.instagram.com/p/${shortcode}/embed/captioned/`,
  ];

  for (const url of embedUrls) {
    try {
      const resp = await fetch(url, {
        headers: {
          Accept:
            'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.9',
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(12_000),
      });
      if (!resp.ok) continue;
      const html = await resp.text();
      const extracted = extractInstagramEmbedMp4Url(html);
      if (extracted) return extracted;
    } catch {
      // Try next embed variant
    }
  }

  return null;
}

export async function resolveVideoMp4Pipeline(params: {
  sourceVideoUrl: string;
  directMp4Url?: string;
  systemConfig: SystemConfig;
}): Promise<ResolveMp4Result> {
  const sourceUrl = params.sourceVideoUrl.trim();

  // Step A: Cached direct .mp4 URL or local uploaded /api/uploads/ clip (0 credits)
  if (
    params.directMp4Url &&
    (/^\/api\/uploads\//i.test(params.directMp4Url.trim()) ||
      (/^https?:\/\//i.test(params.directMp4Url.trim()) &&
        !isSocialWebpageUrl(params.directMp4Url)))
  ) {
    return {
      resolved: true,
      mp4Url: params.directMp4Url.trim(),
      stepUsed: 'cached_direct',
    };
  }

  if (
    sourceUrl.startsWith('/api/uploads/') ||
    (/\.mp4(\?|$)/i.test(sourceUrl) && !isSocialWebpageUrl(sourceUrl))
  ) {
    return {
      resolved: true,
      mp4Url: sourceUrl,
      stepUsed: 'cached_direct',
    };
  }

  const platform = detectPlatformFromUrl(sourceUrl);

  // Step B (Free Zero-Apify-Credit Direct Resolvers):
  // B1: YouTube & YouTube Shorts via InnerTube ANDROID / IOS player endpoint
  if (platform === 'YouTube Shorts' || extractYouTubeVideoId(sourceUrl)) {
    const ytMp4 = await resolveYoutubeProgressiveMp4ViaInnertube(sourceUrl);
    if (ytMp4) {
      return {
        resolved: true,
        mp4Url: ytMp4,
        stepUsed: 'youtubei_player',
      };
    }
  }

  // B2: TikTok via free TikWM API (watermark-free data.play)
  if (platform === 'TikTok') {
    const tikwmMp4 = await resolveTikTokMp4ViaTikwm(sourceUrl);
    if (tikwmMp4) {
      return {
        resolved: true,
        mp4Url: tikwmMp4,
        stepUsed: 'tikwm_free',
      };
    }
  }

  // B3: Instagram Reels via /reel/{shortcode}/embed/captioned/
  if (platform === 'Instagram Reels' || extractInstagramShortcode(sourceUrl)) {
    const igMp4 = await resolveInstagramReelMp4ViaEmbed(sourceUrl);
    if (igMp4) {
      return {
        resolved: true,
        mp4Url: igMp4,
        stepUsed: 'instagram_embed',
      };
    }
  }

  // Step C: Apify Video Downloader fallback via APIFY_API_TOKEN (only if free resolvers returned null)
  const apifyToken =
    decryptSecret(params.systemConfig.apifyApiTokenEncrypted) ||
    process.env.APIFY_API_TOKEN;

  if (apifyToken && /^https?:\/\//i.test(sourceUrl)) {
    const primaryActor =
      params.systemConfig.apifyMp4ActorId?.trim() ||
      DEFAULT_APIFY_EXTRACTOR_ACTOR;

    const actorAttempts: {
      actorId: string;
      input: Record<string, unknown>;
    }[] = [
      {
        actorId: primaryActor,
        input:
          normalizeApifyActorId(primaryActor) === DEFAULT_APIFY_EXTRACTOR_ACTOR
            ? { links: [sourceUrl] }
            : { links: [sourceUrl], url: sourceUrl },
      },
    ];

    if (
      platform === 'YouTube Shorts' &&
      normalizeApifyActorId(primaryActor) !== 'streamers~youtube-video-downloader'
    ) {
      actorAttempts.push({
        actorId: 'streamers~youtube-video-downloader',
        input: {
          startUrls: [{ url: sourceUrl }],
          maxResults: 1,
          maxResultsShorts: 1,
          downloadRandomVideos: false,
        },
      });
    } else if (
      platform === 'TikTok' &&
      normalizeApifyActorId(primaryActor) !== 'clockworks~tiktok-scraper'
    ) {
      actorAttempts.push({
        actorId: 'clockworks~tiktok-scraper',
        input: {
          postURLs: [sourceUrl],
          shouldDownloadVideos: true,
          resultsPerPage: 1,
        },
      });
    } else if (
      platform === 'Instagram Reels' &&
      normalizeApifyActorId(primaryActor) !== 'apify~instagram-reel-scraper'
    ) {
      actorAttempts.push({
        actorId: 'apify~instagram-reel-scraper',
        input: {
          directUrls: [sourceUrl],
          resultsLimit: 1,
        },
      });
    }

    for (const attempt of actorAttempts) {
      try {
        const extractedMp4 = await runApifyActorForMp4({
          actorId: attempt.actorId,
          apifyToken,
          input: attempt.input,
        });
        if (extractedMp4) {
          return {
            resolved: true,
            mp4Url: extractedMp4,
            stepUsed: 'apify_downloader',
          };
        }
      } catch {
        // Proceed to next Apify actor or Step D
      }
    }
  }

  // Step D: Manual .mp4 Upload / Direct URL Fallback (0 credits charged)
  const reason =
    'Free direct .mp4 extraction and optional fallback could not obtain a playable stream for this link (0 credits charged). Upload a local .mp4 file or paste a direct .mp4 URL below to send to Crayo AI.';

  return {
    resolved: false,
    stepUsed: 'manual_required',
    reason,
  };
}

export function buildCompliantCaption(campaign: Campaign, customHook?: string): {
  caption: string;
  compliant: boolean;
} {
  const parts: string[] = [];
  if (customHook?.trim()) {
    parts.push(customHook.trim());
  } else {
    parts.push(`Wait until you hear the ending on this ${campaign.title} clip`);
  }

  for (const phrase of campaign.rules.requiredPhrases) {
    const clean = phrase.text.replace(/["“'”]/g, '').trim();
    if (clean) parts.push(clean);
  }

  if (campaign.rules.mandatoryHashtags.length > 0) {
    parts.push(campaign.rules.mandatoryHashtags.join(' '));
  }

  const caption = parts.join(' ').trim();
  const lower = caption.toLowerCase();
  const hasAllTags = campaign.rules.mandatoryHashtags.every((t) =>
    lower.includes(t.toLowerCase())
  );
  return { caption, compliant: hasAllTags };
}

export function scheduleCrayoJobExecution(params: {
  jobId: string;
  user: User;
  campaignTitle?: string;
  resolvedMp4Url: string;
  aspectRatio: string;
  captionStyle: string;
  customHook?: string;
  generatedCaption: string;
}): void {
  scheduleCrayoPipeline({
    jobId: params.jobId,
    user: params.user,
    campaignTitle: params.campaignTitle || 'Clipfy Remix',
    resolvedMp4Url: params.resolvedMp4Url,
    aspectRatio: params.aspectRatio,
    captionStyle: params.captionStyle,
    customHook: params.customHook,
    generatedCaption: params.generatedCaption,
  });
}
