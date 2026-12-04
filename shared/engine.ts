import type {
  Campaign,
  CampaignKPIs,
  CampaignRules,
  CandidateVideo,
  PlatformStats,
  PreflightCheckInput,
  PreflightChecklistItem,
  PreflightResult,
  ProvidedMaterial,
} from './types';

export interface ParsedCookieSet {
  cookieHeader: string;
  cookieMap: Record<string, string>;
  summary: string;
  count: number;
}

export function stableUrlHash(input: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 = Math.imul(h2 ^ ch, 0x85ebca6b);
  }
  return (
    (h1 >>> 0).toString(16).padStart(8, '0') +
    (h2 >>> 0).toString(16).padStart(8, '0')
  );
}

const GLOBAL_NOISE_HANDLES = new Set([
  'contentrewards',
  'contentrewardscom',
  'whop',
  'discord',
  'twitter',
  'x',
  'privacy',
  'terms',
  'login',
  'signup',
  'auth',
  'support',
  'help',
  'pricing',
  'about',
  'careers',
  'share',
  'sharer',
  'intent',
]);

export function normalizeContentRewardsUrl(rawUrl: string): {
  normalizedUrl: string;
  crCampaignId: string;
} {
  const trimmed = rawUrl.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed.startsWith('http') ? trimmed : `https://${trimmed}`);
  } catch {
    throw new Error('Please enter a valid contentrewards.com campaign URL.');
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  if (host !== 'contentrewards.com') {
    throw new Error('Only contentrewards.com campaign URLs are supported.');
  }

  const match = parsed.pathname.match(/\/c\/campaigns\/([a-zA-Z0-9_-]+)/);
  if (!match) {
    // Allow fallback /campaigns/{id} or query param if encountered
    const alt = parsed.pathname.match(/\/campaigns\/([a-zA-Z0-9_-]+)/);
    if (!alt) {
      throw new Error(
        'Campaign URL must follow https://contentrewards.com/c/campaigns/{campaignId}'
      );
    }
    const id = alt[1];
    return {
      normalizedUrl: `https://contentrewards.com/c/campaigns/${id}`,
      crCampaignId: id,
    };
  }

  const crCampaignId = match[1];
  return {
    normalizedUrl: `https://contentrewards.com/c/campaigns/${crCampaignId}`,
    crCampaignId,
  };
}

export function parseCookieInput(rawInput: string): ParsedCookieSet {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('Cookie input cannot be empty.');
  }

  const cookieMap: Record<string, string> = {};

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(trimmed);
    } catch {
      throw new Error('Invalid JSON cookie export. Paste a Cookie-Editor JSON array or raw Cookie header.');
    }

    const list = Array.isArray(parsed) ? parsed : [parsed];
    for (const item of list) {
      if (item && typeof item === 'object') {
        const record = item as Record<string, unknown>;
        const name = typeof record.name === 'string' ? record.name.trim() : '';
        const value = typeof record.value === 'string' ? record.value : '';
        if (name && value !== undefined) {
          cookieMap[name] = value;
        }
      }
    }
  } else {
    const cleanHeader = trimmed.replace(/^cookie:\s*/i, '');
    const parts = cleanHeader.split(';');
    for (const part of parts) {
      const idx = part.indexOf('=');
      if (idx > 0) {
        const name = part.slice(0, idx).trim();
        const value = part.slice(idx + 1).trim();
        if (name) {
          cookieMap[name] = value;
        }
      }
    }
  }

  const keys = Object.keys(cookieMap);
  if (keys.length === 0) {
    throw new Error('No valid cookies were detected in the provided input.');
  }

  const cookieHeader = keys.map((k) => `${k}=${cookieMap[k]}`).join('; ');
  const prioritized = keys.sort((a, b) => {
    const score = (k: string) =>
      k.startsWith('__Host-') ? 0 : k.startsWith('__Secure-') ? 1 : 2;
    return score(a) - score(b);
  });
  const previewNames = prioritized.slice(0, 4).join(', ');
  const suffix = prioritized.length > 4 ? ` (+${prioritized.length - 4} more)` : '';

  return {
    cookieHeader,
    cookieMap,
    summary: `${previewNames}${suffix}`,
    count: keys.length,
  };
}

export function inspectCrJwtExpiry(cookieMap: Record<string, string>): {
  status: 'active' | 'expired' | 'missing_jwt';
  message?: string;
  expiresAtIso?: string;
} {
  const token =
    cookieMap['__Host-cr-access-token'] ||
    cookieMap['cr-access-token'] ||
    cookieMap['__Secure-cr-access-token'];

  if (!token) {
    return { status: 'missing_jwt' };
  }

  const segments = token.split('.');
  if (segments.length < 2) {
    return { status: 'missing_jwt' };
  }

  try {
    const base64 = segments[1].replace(/-/g, '+').replace(/_/g, '/');
    const pad = base64.length % 4 === 0 ? '' : '='.repeat(4 - (base64.length % 4));
    const jsonStr = Buffer.from(base64 + pad, 'base64').toString('utf8');
    const payload = JSON.parse(jsonStr) as { exp?: number };
    if (typeof payload.exp === 'number') {
      const expMs = payload.exp * 1000;
      const expiresAtIso = new Date(expMs).toISOString();
      if (expMs < Date.now()) {
        return {
          status: 'expired',
          expiresAtIso,
          message:
            'Access token expired — refresh contentrewards.com in your browser and re-export JSON cookies.',
        };
      }
      return { status: 'active', expiresAtIso };
    }
  } catch {
    return { status: 'missing_jwt' };
  }

  return { status: 'active' };
}

export function cleanExtractedUrl(rawUrl: string): string {
  return rawUrl
    .trim()
    .replace(/\\+$/g, '')
    .replace(/["'`,;)\]>]+$/g, '')
    .replace(/^["'<(\[]+/g, '');
}

export function classifyMaterialUrl(
  rawUrl: string,
  source: ProvidedMaterial['source']
): ProvidedMaterial | null {
  const cleaned = cleanExtractedUrl(rawUrl);
  if (!cleaned.startsWith('http://') && !cleaned.startsWith('https://')) {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(cleaned);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  const path = parsed.pathname.replace(/\/+$/, '');
  const lowerPath = path.toLowerCase();

  // Filter contentrewards internal navigation/assets
  if (host === 'contentrewards.com' || host.endsWith('.contentrewards.com')) {
    return null;
  }

  // Google Docs
  if (host === 'docs.google.com' && /\/document\/d\/[a-zA-Z0-9_-]+/.test(path)) {
    const docIdMatch = path.match(/\/document\/d\/([a-zA-Z0-9_-]+)/);
    return {
      id: `mat_${docIdMatch?.[1] || stableUrlHash(cleaned)}`,
      type: 'Doc',
      label: `Campaign Brief Doc (${docIdMatch?.[1]?.slice(0, 8) || 'Google Doc'})`,
      url: cleaned,
      source,
      docReadStatus: 'pending',
    };
  }

  // Google Drive / Dropbox Video Folders & Files
  if (
    host === 'dropbox.com' ||
    host.endsWith('.dropbox.com') ||
    (host === 'drive.google.com' && /\/(drive|file|folders|open)/.test(lowerPath))
  ) {
    return {
      id: `mat_${stableUrlHash(cleaned)}`,
      type: 'Video',
      label: host.includes('dropbox') ? 'Dropbox Footage Folder' : 'Google Drive Clips Folder',
      url: cleaned,
      source,
    };
  }

  // Instagram
  if (host === 'instagram.com' || host === 'instagr.am') {
    if (/^\/(reel|reels|p|tv)\//.test(lowerPath)) {
      return {
        id: `mat_${stableUrlHash(cleaned)}`,
        type: 'Video',
        label: `Instagram Reference Reel`,
        url: cleaned,
        source,
      };
    }
    const handleMatch = path.match(/^\/@?([a-zA-Z0-9._]{2,40})$/);
    if (handleMatch) {
      const handle = handleMatch[1].toLowerCase();
      if (GLOBAL_NOISE_HANDLES.has(handle)) return null;
      return {
        id: `mat_ig_${handle}`,
        type: 'Example Account',
        label: `@${handle} (Instagram)`,
        url: `https://www.instagram.com/${handle}/`,
        source,
      };
    }
    return null;
  }

  // TikTok
  if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) {
    if (/\/video\/\d+/.test(lowerPath)) {
      return {
        id: `mat_${stableUrlHash(cleaned)}`,
        type: 'Video',
        label: 'TikTok Reference Clip',
        url: cleaned,
        source,
      };
    }
    const handleMatch = path.match(/^\/@([a-zA-Z0-9._]{2,40})$/);
    if (handleMatch) {
      const handle = handleMatch[1].toLowerCase();
      if (GLOBAL_NOISE_HANDLES.has(handle)) return null;
      return {
        id: `mat_tt_${handle}`,
        type: 'Example Account',
        label: `@${handle} (TikTok)`,
        url: `https://www.tiktok.com/@${handle}`,
        source,
      };
    }
    return null;
  }

  // YouTube
  if (host === 'youtube.com' || host === 'youtu.be' || host === 'm.youtube.com') {
    if (
      host === 'youtu.be' ||
      lowerPath.startsWith('/watch') ||
      lowerPath.startsWith('/shorts/')
    ) {
      return {
        id: `mat_${stableUrlHash(cleaned)}`,
        type: 'Video',
        label: 'YouTube Reference Video',
        url: cleaned,
        source,
      };
    }
    if (lowerPath.startsWith('/@') || lowerPath.startsWith('/channel/') || lowerPath.startsWith('/c/')) {
      const channelName = path.split('/').filter(Boolean)[0] || 'YouTube Channel';
      if (GLOBAL_NOISE_HANDLES.has(channelName.replace(/^@/, '').toLowerCase())) {
        return null;
      }
      return {
        id: `mat_yt_${channelName.replace(/[^a-zA-Z0-9_-]/g, '')}`,
        type: 'Example Channel',
        label: `${channelName} (YouTube)`,
        url: cleaned,
        source,
      };
    }
    return null;
  }

  return null;
}

export function extractMaterialsFromHtml(
  rawHtml: string,
  source: ProvidedMaterial['source']
): ProvidedMaterial[] {
  // Strip site-wide navigation, header, footer, and static scripts containing global brand links
  const stripped = rawHtml
    .replace(/<header[\s\S]*?<\/header>/gi, ' ')
    .replace(/<nav[\s\S]*?<\/nav>/gi, ' ')
    .replace(/<footer[\s\S]*?<\/footer>/gi, ' ');

  const urlRegex = /https?:\/\/[^\s"'<>\\`)\]]+/gi;
  const matches = stripped.match(urlRegex) || [];
  const dedupByUrl = new Map<string, ProvidedMaterial>();
  const seenIds = new Set<string>();

  for (const rawUrl of matches) {
    const classified = classifyMaterialUrl(rawUrl, source);
    if (!classified || dedupByUrl.has(classified.url)) continue;
    if (seenIds.has(classified.id)) {
      classified.id = `${classified.id}_${stableUrlHash(classified.url).slice(0, 6)}`;
    }
    seenIds.add(classified.id);
    dedupByUrl.set(classified.url, classified);
  }

  return Array.from(dedupByUrl.values());
}

export function extractRulesDeterministically(
  text: string,
  sourceLabel: string,
  docUrl?: string
): Partial<CampaignRules> {
  const normalized = text.replace(/\r\n/g, '\n');
  const lines = normalized
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  // Hashtags
  const hashtagMatches = normalized.match(/#[A-Za-z][A-Za-z0-9_]{1,40}/g) || [];
  const ignoredTags = new Set(['#include', '#000', '#fff', '#121216', '#06b6d4', '#1']);
  const seenTagsLower = new Set<string>();
  const mandatoryHashtags: string[] = [];
  for (const tag of hashtagMatches) {
    const lower = tag.toLowerCase();
    if (ignoredTags.has(lower) || seenTagsLower.has(lower)) continue;
    seenTagsLower.add(lower);
    mandatoryHashtags.push(tag);
    if (mandatoryHashtags.length >= 20) break;
  }

  // AI ban detection
  const aiBanPatterns = [
    /no\s+(generative\s+)?ai(\s+video|\s+content|\s+generated|\s+voice)?/i,
    /original\s+creator\s+footage\s+required/i,
    /no\s+deepfakes?/i,
    /ai[\s-]generated\s+(videos?|clips?|avatars?)\s+(are\s+)?(prohibited|not\s+allowed|banned)/i,
    /must\s+not\s+use\s+ai/i,
  ];
  const aiBanReasons: string[] = [];
  for (const line of lines) {
    if (aiBanPatterns.some((rx) => rx.test(line))) {
      aiBanReasons.push(line.slice(0, 180));
    }
  }
  const aiBanned = aiBanReasons.length > 0;

  // Required phrases
  const requiredPhrases: CampaignRules['requiredPhrases'] = [];
  for (const line of lines) {
    if (/caption\s+must\s+include|required\s+caption|must\s+include\s+phrase|include\s+in\s+caption/i.test(line)) {
      const quoted = line.match(/["“']([^"”']{3,140})["”']/);
      const phrase = quoted ? quoted[1] : line.replace(/^.*?:\s*/, '');
      if (phrase.length >= 3) {
        requiredPhrases.push({ text: phrase, source: sourceLabel, docUrl });
      }
    }
  }

  // Required bio URLs
  const requiredBioUrls: CampaignRules['requiredBioUrls'] = [];
  for (const line of lines) {
    if (/bio|link\s+in\s+bio|profile\s+link/i.test(line)) {
      const urls = line.match(/https?:\/\/[^\s"'<>]+/gi) || [];
      for (const u of urls) {
        requiredBioUrls.push({ url: cleanExtractedUrl(u), source: sourceLabel, docUrl });
      }
    }
  }

  // Prohibited content
  const prohibitedContent: CampaignRules['prohibitedContent'] = [];
  for (const line of lines) {
    if (/prohibited|banned|do\s+not|never\s+post|not\s+allowed|no\s+nsfw|no\s+reuploads|watermark/i.test(line)) {
      prohibitedContent.push({ text: line.slice(0, 220), source: sourceLabel, docUrl });
    }
  }

  // Content rules
  const contentRules: CampaignRules['contentRules'] = [];
  for (const line of lines) {
    if (
      /must\s+be|minimum|seconds|vertical|9:16|subtitles|captions|hook|credit|tag\s+@/i.test(
        line
      ) &&
      !prohibitedContent.some((p) => p.text === line)
    ) {
      contentRules.push({ text: line.slice(0, 220), source: sourceLabel, docUrl });
    }
  }

  // Clip duration extraction
  let minClipSeconds: number | undefined;
  let maxClipSeconds: number | undefined;
  const minDurMatch = normalized.match(/(?:at\s+least|min(?:imum)?)\s+(\d{1,3})\s*(?:sec|seconds|s\b)/i);
  if (minDurMatch) minClipSeconds = parseInt(minDurMatch[1], 10);
  const maxDurMatch = normalized.match(/(?:max(?:imum)?|under|up\s+to)\s+(\d{1,3})\s*(?:sec|seconds|s\b)/i);
  if (maxDurMatch) maxClipSeconds = parseInt(maxDurMatch[1], 10);

  return {
    aiBanned,
    aiBanReasons: Array.from(new Set(aiBanReasons)),
    mandatoryHashtags,
    requiredPhrases,
    requiredBioUrls,
    contentRules: contentRules.slice(0, 10),
    prohibitedContent: prohibitedContent.slice(0, 10),
    otherRequirements: [],
    minClipSeconds,
    maxClipSeconds,
  };
}

export function mergeRules(base: CampaignRules, incoming: Partial<CampaignRules>): CampaignRules {
  const dedupByText = <T extends { text: string }>(arr: T[]): T[] => {
    const map = new Map<string, T>();
    for (const item of arr) {
      const key = item.text.trim().toLowerCase();
      if (key && !map.has(key)) map.set(key, item);
    }
    return Array.from(map.values());
  };

  const dedupUrls = (arr: CampaignRules['requiredBioUrls']) => {
    const map = new Map<string, CampaignRules['requiredBioUrls'][number]>();
    for (const item of arr) {
      if (!map.has(item.url)) map.set(item.url, item);
    }
    return Array.from(map.values());
  };

  return {
    aiBanned: base.aiBanned || Boolean(incoming.aiBanned),
    aiBanReasons: Array.from(
      new Set([...base.aiBanReasons, ...(incoming.aiBanReasons || [])])
    ),
    mandatoryHashtags: Array.from(
      new Set([...base.mandatoryHashtags, ...(incoming.mandatoryHashtags || [])])
    ),
    requiredPhrases: dedupByText([
      ...base.requiredPhrases,
      ...(incoming.requiredPhrases || []),
    ]),
    requiredBioUrls: dedupUrls([
      ...base.requiredBioUrls,
      ...(incoming.requiredBioUrls || []),
    ]),
    contentRules: dedupByText([
      ...base.contentRules,
      ...(incoming.contentRules || []),
    ]),
    prohibitedContent: dedupByText([
      ...base.prohibitedContent,
      ...(incoming.prohibitedContent || []),
    ]),
    otherRequirements: dedupByText([
      ...base.otherRequirements,
      ...(incoming.otherRequirements || []),
    ]),
    minEngagementRate: incoming.minEngagementRate ?? base.minEngagementRate,
    minClipSeconds: incoming.minClipSeconds ?? base.minClipSeconds,
    maxClipSeconds: incoming.maxClipSeconds ?? base.maxClipSeconds,
    audienceGeoRequirement:
      incoming.audienceGeoRequirement || base.audienceGeoRequirement,
  };
}

const AGENCY_NOISE_REGEX =
  /\b(viral\s*clips?|content\s*rewards?|clip\s*farm|clipping\s*campaign|clips?\s*bounty|campaign|brief|bounty|creator\s*clips?|ugc|official|clips)\b/gi;

export function stripAgencyNoiseFromTitle(title: string): string {
  return title
    .replace(/[®™©]/g, ' ')
    .replace(AGENCY_NOISE_REGEX, ' ')
    .replace(/\s+[x×|•—-]\s+/gi, ' ')
    .replace(/^[x×|•—-\s]+|[x×|•—-\s]+$/gi, '')
    .replace(/[^\w\s@#]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseCampaignStartDate(
  html: string,
  referenceNow: Date = new Date()
): { startDate?: string; startDateIsApprox: boolean } {
  const toIsoDay = (d: Date): string => d.toISOString().slice(0, 10);
  const subtractDays = (days: number): string => {
    const dt = new Date(referenceNow.getTime() - days * 24 * 60 * 60 * 1000);
    return toIsoDay(dt);
  };

  const visibleText = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');

  // 1. Explicit relative launch strings ("Launched 1 week ago", "Launched 3 days ago", "Launched yesterday")
  const relYesterday = visibleText.match(/\b(?:launched|started|created|posted)\s+yesterday\b/i);
  if (relYesterday) {
    return { startDate: subtractDays(1), startDateIsApprox: true };
  }
  const relToday = visibleText.match(
    /\b(?:launched|started|created|posted)\s+(?:today|just\s+now|(?:\d+|an?)\s+(?:hour|hours|hr|hrs|minute|minutes|min|mins)\s+ago)\b/i
  );
  if (relToday) {
    return { startDate: toIsoDay(referenceNow), startDateIsApprox: true };
  }

  const relStrictMatch =
    visibleText.match(
      /\b(?:launched|started|created)\s+(?:about\s+|around\s+|over\s+|nearly\s+)?(a|an|\d{1,3})\s+(day|days|week|weeks|month|months)\s+ago\b/i
    ) ||
    html.match(
      /\b(?:launched|started|created)\s+(?:about\s+|around\s+|over\s+|nearly\s+)?(a|an|\d{1,3})\s+(day|days|week|weeks|month|months)\s+ago\b/i
    );

  const relFallbackMatch =
    relStrictMatch ||
    visibleText.match(/\b(a|an|\d{1,3})\s+(day|days|week|weeks|month|months)\s+ago\b/i);

  if (relFallbackMatch) {
    const countRaw = relFallbackMatch[1].toLowerCase();
    const count = countRaw === 'a' || countRaw === 'an' ? 1 : parseInt(countRaw, 10);
    const unit = relFallbackMatch[2].toLowerCase();
    if (!Number.isNaN(count) && count >= 0) {
      const days = unit.startsWith('week')
        ? count * 7
        : unit.startsWith('month')
        ? count * 30
        : count;
      return { startDate: subtractDays(days), startDateIsApprox: true };
    }
  }

  // 2. JSON metadata launch timestamps near campaign fields (handles escaped quotes in Next.js RSC payloads)
  const jsonDateMatch = html.match(
    /\\?"(?:launchedAt|launchDate|startDate|publishedAt|createdAt)\\?"\s*:\s*\\?"(202[4-9]-\d{2}-\d{2})/i
  );
  if (jsonDateMatch?.[1]) {
    return { startDate: jsonDateMatch[1], startDateIsApprox: false };
  }

  // 3. Explicit text calendar date ("Launched Nov 26, 2026" or ISO in visible text)
  const textDateMatch = visibleText.match(
    /\b(?:launched|start(?:ed|s)?|from)\s+(?:on\s+)?([A-Z][a-z]{2,8}\s+\d{1,2},?\s+202[4-9])\b/i
  );
  if (textDateMatch?.[1]) {
    const parsed = Date.parse(textDateMatch[1]);
    if (!Number.isNaN(parsed)) {
      return { startDate: toIsoDay(new Date(parsed)), startDateIsApprox: false };
    }
  }

  const visibleIso = visibleText.match(/\b(202[5-9]-\d{2}-\d{2})\b/);
  if (visibleIso?.[1]) {
    return { startDate: visibleIso[1], startDateIsApprox: true };
  }

  return { startDate: undefined, startDateIsApprox: true };
}

const BRIEF_STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'your', 'into', 'about',
  'clip', 'clips', 'clipping', 'campaign', 'campaigns', 'campagne', 'brief', 'briefs',
  'bounty', 'creator', 'creators', 'viral', 'viralclip', 'viralclips', 'content',
  'rewards', 'contentrewards', 'must', 'video', 'videos', 'short', 'shorts', 'reels',
  'tiktok', 'youtube', 'instagram', 'earn', 'views', 'per', 'payout', 'accepting',
  'promouvoir', 'objets', 'presentes', 'présentés', 'influenceurs', 'pour', 'dans',
  'avec', 'vous', 'nous', 'sur', 'les', 'des', 'une', 'est', 'sont', 'respecter',
  'bien', 'qui', 'audited', 'official', 'budget', 'left', 'grabs', 'plenty', 'room',
  'join', 'joined', 'joining', 'spots', 'remaining', 'total', 'rate', 'minimum',
  'maximum', 'apply', 'unlock', 'unlocked', 'visible', 'once', 'after', 'materials',
  'material', 'reference', 'google', 'doc', 'docs', 'googledoc', 'googledocs',
  'drive', 'dropbox', 'sent', 'send', 'document', 'folder', 'link', 'links', 'page',
  'click', 'here', 'read', 'rules', 'rule', 'required', 'requirement', 'requirements',
  'mandatory', 'optional', 'note', 'notes', 'please', 'make', 'sure', 'check',
  'account', 'accounts', 'channel', 'channels', 'example', 'examples',
]);

export function cleanDiscoveryKeyword(raw: string): string {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (trimmed.startsWith('#') || trimmed.startsWith('@')) return trimmed;

  const stripped = stripAgencyNoiseFromTitle(trimmed);
  const tokens = stripped
    .split(/\s+/)
    .filter((w) => {
      const lower = w.toLowerCase();
      return lower.length > 1 && lower !== 'x' && !BRIEF_STOP_WORDS.has(lower);
    });
  return tokens.join(' ').trim();
}

function extractContextKeywords(text: string): string[] {
  if (!text) return [];
  const normalized = text
    .replace(/[®™©]/g, ' ')
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(AGENCY_NOISE_REGEX, ' ');

  const phrases: string[] = [];
  // Multi-word capitalized subject/brand phrases (e.g., "Shark Ninja", "GTA 6")
  const multiCap = normalized.match(/\b[A-Z][a-zA-Z0-9]+(?:\s+[A-Z0-9][a-zA-Z0-9]*){1,2}\b/g) || [];
  for (const p of multiCap) {
    const keptWords = p
      .trim()
      .split(/\s+/)
      .filter((w) => w.length >= 2 && !BRIEF_STOP_WORDS.has(w.toLowerCase()));
    if (keptWords.length >= 2) {
      phrases.push(keptWords.join(' '));
    }
  }

  // Domain-meaningful single words
  const tokens = normalized
    .replace(/[^\w\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 4 && !BRIEF_STOP_WORDS.has(w.toLowerCase()));

  return Array.from(new Set([...phrases, ...tokens]));
}

export function buildDiscoveryQueries(
  title: string,
  rules: CampaignRules,
  materials: ProvidedMaterial[],
  summary = ''
): string[] {
  const queries: string[] = [];

  // 1. Add up to 2 unlocked example account handles
  const handles = materials
    .filter((m) => m.type === 'Example Account' || m.type === 'Example Channel')
    .map((m) => {
      const match = m.label.match(/@[a-zA-Z0-9._-]+/);
      return match ? match[0] : '';
    })
    .filter(Boolean)
    .slice(0, 2);

  // 2. Clean brand/subject phrase from title (stripping agency noise & boilerplate)
  const cleanedBrand = cleanDiscoveryKeyword(title);
  const brandTokens = cleanedBrand
    .split(/\s+/)
    .filter((w) => w.length > 1 && w.toLowerCase() !== 'x');

  // Extract context keywords/phrases from summary & content rules
  const contextText = [
    summary,
    ...(rules.contentRules || []).map((r) => r.text),
    ...(rules.otherRequirements || []).map((r) => r.text),
  ]
    .filter(Boolean)
    .join(' ');
  const contextKeywords = extractContextKeywords(contextText).filter(
    (k) => k.toLowerCase() !== cleanedBrand.toLowerCase()
  );

  // 3. Hashtag campaigns (keep up to 6 brief hashtags + clean brand keyword fallback)
  if (rules.mandatoryHashtags.length > 0) {
    for (const tag of rules.mandatoryHashtags.slice(0, 6)) {
      queries.push(tag);
    }
    if (cleanedBrand) {
      queries.push(cleanedBrand);
    }
    for (const h of handles) {
      queries.push(`${h} ${rules.mandatoryHashtags[0]}`);
    }
  } else {
    // 4. Hashtag-less campaigns: prioritize multi-word brand/subject queries before bare single words
    const multiWordContexts = contextKeywords.filter((k) => /\s/.test(k));
    const singleContexts = contextKeywords.filter((k) => !/\s/.test(k)).slice(0, 2);

    if (brandTokens.length >= 2) {
      queries.push(cleanedBrand);
      queries.push(`${brandTokens[brandTokens.length - 1]} ${brandTokens.slice(0, -1).join(' ')}`);
      for (const mc of multiWordContexts.slice(0, 2)) {
        queries.push(mc);
      }
      queries.push(brandTokens[brandTokens.length - 1]);
    } else if (cleanedBrand) {
      for (const mc of multiWordContexts.slice(0, 2)) {
        queries.push(mc.toLowerCase().includes(cleanedBrand.toLowerCase()) ? mc : `${cleanedBrand} ${mc}`);
      }
      for (const sc of singleContexts) {
        queries.push(`${cleanedBrand} ${sc}`);
      }
      if (multiWordContexts.length === 0 && singleContexts.length === 0) {
        queries.push(`${cleanedBrand} review`);
        queries.push(`${cleanedBrand} unboxing`);
      }
      queries.push(cleanedBrand);
    }
    for (const h of handles) {
      queries.push(h);
    }
  }

  return Array.from(
    new Set(
      queries
        .map((q) => (q.startsWith('#') || q.startsWith('@') ? q.trim() : cleanDiscoveryKeyword(q)))
        .filter(Boolean)
    )
  ).slice(0, 8);
}

function extractProhibitedTerms(rules: CampaignRules): string[] {
  const terms: string[] = [];
  for (const item of rules.prohibitedContent) {
    const quoted = item.text.match(/["“']([^"”']{2,40})["”']/g) || [];
    for (const q of quoted) {
      terms.push(q.replace(/["“'”]/g, '').toLowerCase());
    }
  }
  return Array.from(new Set(terms));
}

const OFF_TOPIC_CATEGORY_PATTERNS: { label: string; allowIfBriefMentions: RegExp; videoPattern: RegExp }[] = [
  {
    label: 'motorcycles / superbikes',
    allowIfBriefMentions: /\b(kawasaki|motorcycle|motorbike|superbike|sportbike|motovlog|zx6r|zx10r)\b/i,
    videoPattern: /\b(kawasaki|zx6r|zx10r|zx4r|zx14r|ninja\s*(?:300|400|500|650|1000|h2r?)|motorcycle|motorbike|superbike|sportbike|motovlog|wheelie|bikelife)\b/i,
  },
  {
    label: 'anime / shinobi / fictional ninja',
    allowIfBriefMentions: /\b(naruto|sasuke|boruto|anime|manga|shinobi|tmnt|ninjago|fortnite)\b/i,
    videoPattern: /\b(naruto|sasuke|boruto|anime|manga|shinobi|hokage|konoha|tmnt|ninja\s*turtles|lego\s*ninjago|ninjago|katana|shuriken)\b/i,
  },
];

export function verifyAndRankVideos(
  rawCandidates: Omit<CandidateVideo, 'engagementRate' | 'verificationTier' | 'matchExplanation'>[],
  rules: CampaignRules,
  startDate?: string,
  startDateIsApprox = true,
  campaignContext?: { title?: string; summary?: string }
): {
  videos: CandidateVideo[];
  platformStats: PlatformStats[];
  kpis: CampaignKPIs;
} {
  // Sort by views descending FIRST so 200K-500K+ viral videos are evaluated first
  const sorted = [...rawCandidates].sort((a, b) => b.views - a.views);

  const prohibitedTerms = extractProhibitedTerms(rules);
  const requiredTagsLower = rules.mandatoryHashtags.map((h) => h.toLowerCase());
  const requiredPhraseTexts = rules.requiredPhrases
    .map((p) => p.text.trim().toLowerCase())
    .filter((p) => p.length >= 3 && p.length <= 80);

  const briefCorpus = [
    campaignContext?.title || '',
    campaignContext?.summary || '',
    ...(rules.contentRules || []).map((r) => r.text),
    ...(rules.otherRequirements || []).map((r) => r.text),
  ]
    .join(' ')
    .trim();

  let minPublishMs = 0;
  if (startDate) {
    const parsedStart = Date.parse(startDate);
    if (!Number.isNaN(parsedStart)) {
      const marginMs = startDateIsApprox ? 7 * 24 * 60 * 60 * 1000 : 0;
      minPublishMs = parsedStart - marginMs;
    }
  }

  interface EvalResult {
    candidate: Omit<CandidateVideo, 'engagementRate' | 'verificationTier' | 'matchExplanation'>;
    engagementRate: number;
    dateOk: boolean;
    prohibitedHit?: string;
    offTopicReason?: string;
    matchedTags: string[];
    missingTags: string[];
    phrasesOk: boolean;
    missingPhrase?: string;
  }

  const evaluated: EvalResult[] = sorted.map((c) => {
    const safeViews = Number.isFinite(c.views) ? c.views : 0;
    const safeLikes = Number.isFinite(c.likes) ? Math.max(0, c.likes) : 0;
    const safeComments = Number.isFinite(c.comments) ? Math.max(0, c.comments) : 0;
    // Never divide by 1 when views <= 0; clamp valid engagement rates to [0, 100]
    const engagementRate =
      safeViews > 0
        ? Math.min(100, Number((((safeLikes + safeComments) / safeViews) * 100).toFixed(2)))
        : 0;

    const captionLower = (c.caption || '').toLowerCase();
    const videoTagsLower = Array.from(
      new Set([
        ...(c.hashtags || []).map((t) => (t.startsWith('#') ? t.toLowerCase() : `#${t.toLowerCase()}`)),
        ...((c.caption || '').match(/#[a-zA-Z0-9_]+/g) || []).map((t) => t.toLowerCase()),
      ])
    );

    const pubMs = Date.parse(c.publishedAt);
    const dateOk = minPublishMs === 0 || (!Number.isNaN(pubMs) && pubMs >= minPublishMs);

    const prohibitedHit = prohibitedTerms.find((term) => captionLower.includes(term));

    const tagAndCaptionText = `${c.caption || ''} ${(c.hashtags || []).join(' ')}`;
    const matchedOffTopic = OFF_TOPIC_CATEGORY_PATTERNS.find(
      (cat) =>
        !cat.allowIfBriefMentions.test(briefCorpus) &&
        cat.videoPattern.test(tagAndCaptionText)
    );
    const offTopicReason = matchedOffTopic
      ? `Off-topic category (${matchedOffTopic.label})`
      : undefined;

    const matchedTags = requiredTagsLower.filter(
      (req) => videoTagsLower.includes(req) || captionLower.includes(req)
    );
    const missingTags = requiredTagsLower.filter((req) => !matchedTags.includes(req));

    let phrasesOk = true;
    let missingPhrase: string | undefined;
    for (const phrase of requiredPhraseTexts) {
      if (!captionLower.includes(phrase)) {
        phrasesOk = false;
        missingPhrase = phrase;
        break;
      }
    }

    return {
      candidate: c,
      engagementRate,
      dateOk,
      prohibitedHit,
      offTopicReason,
      matchedTags,
      missingTags,
      phrasesOk,
      missingPhrase,
    };
  });

  // Match ANY (>= 1) of the campaign's hashtags so multi-product campaigns verify per-product clips
  const fullMatchFlags = evaluated.map((ev) => {
    if (!ev.dateOk || ev.prohibitedHit || ev.offTopicReason) return false;
    if (requiredTagsLower.length > 0 && ev.matchedTags.length === 0) return false;
    if (!ev.phrasesOk) return false;
    return true;
  });

  const fullMatchCount = fullMatchFlags.filter(Boolean).length;

  const finalVideos: CandidateVideo[] = evaluated.map((ev, idx) => {
    const isFull = fullMatchFlags[idx];
    if (isFull) {
      const tagSummary =
        requiredTagsLower.length > 0
          ? `Matched ${ev.matchedTags.join(', ')} (${ev.matchedTags.length}/${requiredTagsLower.length} brief tags)`
          : 'Matched brief keywords & publish window';
      return {
        ...ev.candidate,
        engagementRate: ev.engagementRate,
        verificationTier: 'full_brief_match',
        matchExplanation: `${tagSummary} · Published ${ev.candidate.publishedAt.slice(0, 10)}`,
      };
    }

    // Near-match fallback: matched date & no prohibited/off-topic hits, but missing required phrase
    const hasPartialTagMatch =
      requiredTagsLower.length > 0
        ? ev.matchedTags.length >= 1
        : ev.dateOk && !ev.prohibitedHit && !ev.offTopicReason;

    if (ev.dateOk && !ev.prohibitedHit && !ev.offTopicReason && hasPartialTagMatch) {
      const missingNote = ev.missingPhrase
        ? `Missing caption phrase "${ev.missingPhrase}"`
        : ev.missingTags.length > 0
        ? `Matched ${ev.matchedTags.join(', ')}`
        : 'Partial metadata match';
      return {
        ...ev.candidate,
        engagementRate: ev.engagementRate,
        verificationTier: 'tag_date_near_match',
        matchExplanation:
          fullMatchCount === 0
            ? `Tag & Date Verified · ${missingNote}`
            : `Near-match (${missingNote})`,
      };
    }

    const reason = ev.prohibitedHit
      ? `Contains prohibited term "${ev.prohibitedHit}"`
      : ev.offTopicReason
      ? ev.offTopicReason
      : !ev.dateOk
      ? `Published before campaign window (${(ev.candidate.publishedAt || 'unknown').slice(0, 10)})`
      : `Missing brief hashtags (expected any of ${requiredTagsLower.slice(0, 4).join(', ')})`;

    return {
      ...ev.candidate,
      engagementRate: ev.engagementRate,
      verificationTier: 'rejected',
      matchExplanation: reason,
      rejectionReason: reason,
    };
  });

  // Synced platform stats computed AFTER final verification
  const platforms: PlatformStats['platform'][] = [
    'TikTok',
    'YouTube Shorts',
    'Instagram Reels',
  ];
  const platformStats: PlatformStats[] = platforms.map((platform) => {
    const group = finalVideos.filter((v) => v.platform === platform);
    const fullCount = group.filter((v) => v.verificationTier === 'full_brief_match').length;
    const nearCount = group.filter((v) => v.verificationTier === 'tag_date_near_match').length;
    return {
      platform,
      status: 'done',
      foundCount: group.length,
      matchedTagsDateCount: fullCount + nearCount,
      passedFullBriefCount: fullCount,
    };
  });

  // KPI calculation strictly from qualifying (non-rejected) videos; exclude 0-view items from avgEngagement
  const qualifying = finalVideos.filter((v) => v.verificationTier !== 'rejected');
  const pool = qualifying;
  const viewsDesc = [...pool].map((v) => v.views).sort((a, b) => b - a);
  const viewsToBeat5th =
    viewsDesc.length >= 5
      ? viewsDesc[4]
      : viewsDesc.length > 0
      ? viewsDesc[viewsDesc.length - 1]
      : 0;
  const medianViews =
    viewsDesc.length === 0
      ? 0
      : viewsDesc.length % 2 === 1
      ? viewsDesc[Math.floor(viewsDesc.length / 2)]
      : Math.round(
          (viewsDesc[viewsDesc.length / 2 - 1] + viewsDesc[viewsDesc.length / 2]) / 2
        );
  const bestVideoViews = viewsDesc.length > 0 ? viewsDesc[0] : 0;
  const engPool = pool.filter((v) => v.views > 0);
  const avgEngagement =
    engPool.length > 0
      ? Number(
          (engPool.reduce((acc, v) => acc + v.engagementRate, 0) / engPool.length).toFixed(2)
        )
      : 0;

  return {
    videos: finalVideos,
    platformStats,
    kpis: {
      viewsToBeat5th,
      medianViews,
      bestVideoViews,
      avgEngagement,
    },
  };
}

export function runPreflightCheck(
  campaign: Campaign,
  input: PreflightCheckInput
): PreflightResult {
  const items: PreflightChecklistItem[] = [];
  const captionLower = input.draftCaption.toLowerCase();

  // 1. Mandatory hashtags
  if (campaign.rules.mandatoryHashtags.length > 0) {
    const missingTags = campaign.rules.mandatoryHashtags.filter(
      (t) => !captionLower.includes(t.toLowerCase())
    );
    items.push({
      id: 'hashtags',
      label: 'Mandatory Hashtags',
      passed: missingTags.length === 0,
      severity: missingTags.length === 0 ? 'pass' : 'fail',
      detail:
        missingTags.length === 0
          ? `All ${campaign.rules.mandatoryHashtags.length} required hashtag(s) present.`
          : `Missing: ${missingTags.join(', ')}`,
    });
  } else {
    items.push({
      id: 'hashtags',
      label: 'Mandatory Hashtags',
      passed: true,
      severity: 'pass',
      detail: 'No mandatory hashtags specified in brief.',
    });
  }

  // 2. Required caption phrases
  if (campaign.rules.requiredPhrases.length > 0) {
    const missingPhrases = campaign.rules.requiredPhrases
      .map((p) => p.text)
      .filter((phrase) => {
        const clean = phrase.replace(/["“'”]/g, '').trim().toLowerCase();
        return clean.length >= 3 && !captionLower.includes(clean);
      });
    items.push({
      id: 'phrases',
      label: 'Required Caption Phrases',
      passed: missingPhrases.length === 0,
      severity: missingPhrases.length === 0 ? 'pass' : 'fail',
      detail:
        missingPhrases.length === 0
          ? 'All required caption phrases included.'
          : `Missing phrase: "${missingPhrases[0]}"`,
    });
  }

  // 3. Prohibited content / slurs check
  const prohibitedHits = campaign.rules.prohibitedContent.filter((rule) => {
    const quoted = rule.text.match(/["“']([^"”']{3,40})["”']/);
    if (quoted) {
      return captionLower.includes(quoted[1].toLowerCase());
    }
    return false;
  });
  items.push({
    id: 'prohibited',
    label: 'Prohibited Content & Keywords',
    passed: prohibitedHits.length === 0,
    severity: prohibitedHits.length === 0 ? 'pass' : 'fail',
    detail:
      prohibitedHits.length === 0
        ? 'No prohibited keywords detected in your caption.'
        : `Violates rule: ${prohibitedHits[0].text}`,
  });

  // 4. Required Bio URL
  if (campaign.rules.requiredBioUrls.length > 0) {
    const bioLower = input.bioUrl.trim().toLowerCase();
    const matchedBio = campaign.rules.requiredBioUrls.some((b) =>
      bioLower.includes(b.url.toLowerCase().replace(/^https?:\/\/(www\.)?/, ''))
    );
    items.push({
      id: 'bio_url',
      label: 'Required Bio URL',
      passed: matchedBio,
      severity: matchedBio ? 'pass' : 'fail',
      detail: matchedBio
        ? 'Profile bio URL matches brief requirement.'
        : `Bio must link to ${campaign.rules.requiredBioUrls[0].url}`,
    });
  }

  // 5. Clip length seconds
  const minSec = campaign.rules.minClipSeconds;
  const maxSec = campaign.rules.maxClipSeconds;
  if (minSec !== undefined || maxSec !== undefined) {
    const dur = input.clipDurationSeconds;
    const minOk = minSec === undefined || dur >= minSec;
    const maxOk = maxSec === undefined || dur <= maxSec;
    const ok = dur > 0 && minOk && maxOk;
    items.push({
      id: 'duration',
      label: 'Clip Duration Window',
      passed: ok,
      severity: ok ? 'pass' : 'fail',
      detail: ok
        ? `${dur}s is within campaign duration rules.`
        : `Duration ${dur}s violates rule (${minSec ? `min ${minSec}s` : ''}${
            minSec && maxSec ? ', ' : ''
          }${maxSec ? `max ${maxSec}s` : ''}).`,
    });
  }

  // 6. AI footage check
  if (campaign.rules.aiBanned) {
    items.push({
      id: 'ai_footage',
      label: 'Original Footage Policy',
      passed: input.usesOriginalFootageOnly,
      severity: input.usesOriginalFootageOnly ? 'pass' : 'fail',
      detail: input.usesOriginalFootageOnly
        ? 'Confirmed original creator footage (no generative AI video).'
        : 'Campaign strictly bans generative AI video — switch to original source footage.',
    });
  }

  const passedCount = items.filter((i) => i.passed).length;
  const overallPassed = passedCount === items.length;

  // Build compliant caption suggestion
  const parts: string[] = [];
  const trimmedDraft = input.draftCaption.trim();
  if (trimmedDraft) parts.push(trimmedDraft);
  for (const p of campaign.rules.requiredPhrases) {
    const clean = p.text.replace(/["“'”]/g, '').trim();
    if (clean && !captionLower.includes(clean.toLowerCase())) {
      parts.push(clean);
    }
  }
  const missingTags = campaign.rules.mandatoryHashtags.filter(
    (t) => !captionLower.includes(t.toLowerCase())
  );
  if (missingTags.length > 0) {
    parts.push(missingTags.join(' '));
  }

  return {
    overallPassed,
    scoreLabel: `${passedCount} of ${items.length} checks passed`,
    items,
    suggestedCompliantCaption: parts.join(' ').trim(),
  };
}

export function extractYouTubeVideoId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase().replace(/^(www\.|m\.)/, '');
    if (host === 'youtu.be') {
      const candidate = parsed.pathname.split('/').filter(Boolean)[0] || '';
      return /^[a-zA-Z0-9_-]{11}$/.test(candidate) ? candidate : null;
    }
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      const v = parsed.searchParams.get('v') || '';
      if (/^[a-zA-Z0-9_-]{11}$/.test(v)) return v;
      const parts = parsed.pathname.split('/').filter(Boolean);
      if (
        (parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live') &&
        parts[1] &&
        /^[a-zA-Z0-9_-]{11}$/.test(parts[1])
      ) {
        return parts[1];
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function isSocialWebpageUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase().replace(/^(www\.|m\.)/, '');
    const lowerPath = parsed.pathname.toLowerCase();
    if (host === 'youtube.com' || host === 'youtu.be') return true;
    if (host === 'tiktok.com' && !lowerPath.endsWith('.mp4')) return true;
    if (
      (host === 'instagram.com' || host === 'instagr.am') &&
      !lowerPath.endsWith('.mp4')
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function isValidVideoPostUrl(
  rawUrl: string,
  platform: 'TikTok' | 'Instagram Reels' | 'YouTube Shorts'
): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }

  const host = parsed.hostname.toLowerCase().replace(/^(www\.|m\.)/, '');
  const path = parsed.pathname;
  const lowerPath = path.toLowerCase();

  if (platform === 'YouTube Shorts') {
    return extractYouTubeVideoId(trimmed) !== null;
  }

  if (platform === 'TikTok') {
    if (host === 'vm.tiktok.com' || host === 'vt.tiktok.com') {
      return /^\/[a-zA-Z0-9_-]{4,}\/?$/.test(path);
    }
    if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) {
      return /\/video\/\d{5,}/i.test(lowerPath);
    }
    return false;
  }

  if (platform === 'Instagram Reels') {
    if (host === 'instagram.com' || host === 'instagr.am') {
      return (
        /^\/(?:reel|reels|p|tv)\/[a-zA-Z0-9_-]{4,}/i.test(path) ||
        /^\/[a-zA-Z0-9._]+\/(?:reel|p)\/[a-zA-Z0-9_-]{4,}/i.test(path)
      );
    }
    return false;
  }

  return false;
}

export function normalizeApifyActorId(rawActorId: string): string {
  const trimmed = rawActorId.trim().replace('/', '~');
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._~-]{1,120}$/.test(trimmed) || trimmed.includes('..')) {
    throw new Error(
      'Invalid Apify Actor ID. Use format like "apify~social-media-video-downloader" or "clockworks~tiktok-scraper".'
    );
  }
  return trimmed;
}

export function pickBestApifyMp4Url(items: unknown): string | null {
  if (!Array.isArray(items) || items.length === 0) return null;

  const isDirectStream = (candidate: unknown): candidate is string => {
    if (typeof candidate !== 'string') return false;
    const trimmed = candidate.trim();
    if (!/^https?:\/\//i.test(trimmed)) return false;
    return !isSocialWebpageUrl(trimmed);
  };

  for (const rawItem of items) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const item = rawItem as Record<string, unknown>;

    const directKeys = [
      item.mp4Url,
      item.downloadUrl,
      item.streamUrl,
      item.downloadAddr,
      item.videoUrl,
      item.video_url,
      item.mediaUrl,
    ];
    for (const candidate of directKeys) {
      if (isDirectStream(candidate)) return candidate.trim();
    }

    const videoMeta = item.videoMeta as Record<string, unknown> | undefined;
    if (videoMeta && isDirectStream(videoMeta.downloadAddr)) {
      return videoMeta.downloadAddr.trim();
    }

    const mediaLists = [item.medias, item.formats, item.videos, item.downloadLinks];
    for (const list of mediaLists) {
      if (!Array.isArray(list)) continue;
      const scored: { url: string; score: number }[] = [];
      for (const entry of list) {
        if (!entry || typeof entry !== 'object') continue;
        const m = entry as Record<string, unknown>;
        const urlCandidate = m.url || m.downloadUrl || m.mp4Url;
        if (!isDirectStream(urlCandidate)) continue;
        const ext = String(m.extension || m.ext || m.mimeType || '').toLowerCase();
        const quality = String(m.quality || m.qualityLabel || '').toLowerCase();
        let score = 0;
        if (ext.includes('mp4') || urlCandidate.toLowerCase().includes('.mp4')) score += 100;
        if (m.audioAvailable !== false) score += 20;
        if (quality.includes('hd') || quality.includes('1080') || quality.includes('720')) score += 40;
        if (quality.includes('no_watermark') || quality.includes('nowatermark')) score += 50;
        scored.push({ url: urlCandidate.trim(), score });
      }
      scored.sort((a, b) => b.score - a.score);
      if (scored[0]) return scored[0].url;
    }

    if (isDirectStream(item.url) && /\.mp4(\?|$)/i.test(item.url)) {
      return item.url.trim();
    }
  }

  return null;
}

export function pickProgressiveMp4FromYoutubePlayer(playerJson: unknown): string | null {
  if (!playerJson || typeof playerJson !== 'object') return null;
  const data = playerJson as {
    streamingData?: {
      formats?: {
        itag?: number;
        url?: string;
        mimeType?: string;
        bitrate?: number;
        qualityLabel?: string;
      }[];
    };
  };

  const formats = data.streamingData?.formats;
  if (!Array.isArray(formats) || formats.length === 0) return null;

  const mp4Candidates = formats
    .filter(
      (f) =>
        typeof f.url === 'string' &&
        /^https:\/\//i.test(f.url) &&
        (!f.mimeType || f.mimeType.toLowerCase().includes('video/mp4') || f.itag === 18 || f.itag === 22)
    )
    .sort((a, b) => {
      const rank = (f: typeof a) =>
        f.itag === 22 ? 2 : f.itag === 18 ? 1 : 0;
      const rDiff = rank(b) - rank(a);
      if (rDiff !== 0) return rDiff;
      return (b.bitrate || 0) - (a.bitrate || 0);
    });

  return mp4Candidates[0]?.url || null;
}

export function pickTikwmMp4Url(tikwmJson: unknown): string | null {
  if (!tikwmJson || typeof tikwmJson !== 'object') return null;
  const payload = tikwmJson as {
    code?: number;
    data?: {
      play?: unknown;
      hdplay?: unknown;
      wmplay?: unknown;
    };
  };

  const data = payload.data;
  if (!data || typeof data !== 'object') return null;

  const rawCandidates = [data.hdplay, data.play, data.wmplay];
  for (const cand of rawCandidates) {
    if (typeof cand !== 'string') continue;
    const trimmed = cand.trim();
    if (!trimmed) continue;
    const resolved = trimmed.startsWith('/') ? `https://www.tikwm.com${trimmed}` : trimmed;
    if (/^https?:\/\//i.test(resolved) && !isSocialWebpageUrl(resolved)) {
      return resolved;
    }
  }
  return null;
}

export function extractInstagramShortcode(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase().replace(/^(www\.|m\.)/, '');
    if (host !== 'instagram.com' && host !== 'instagr.am') return null;
    const match =
      parsed.pathname.match(/^\/(?:reel|reels|p|tv)\/([a-zA-Z0-9_-]{4,40})/i) ||
      parsed.pathname.match(/^\/[a-zA-Z0-9._]+\/(?:reel|p)\/([a-zA-Z0-9_-]{4,40})/i);
    return match?.[1] || null;
  } catch {
    return null;
  }
}

export function extractInstagramEmbedMp4Url(embedHtml: string): string | null {
  if (!embedHtml) return null;

  const decodeCandidate = (raw: string): string =>
    raw
      .replace(/\\+u0026/gi, '&')
      .replace(/\\+u0025/gi, '%')
      .replace(/\\+\//g, '/')
      .replace(/&amp;/gi, '&')
      .trim();

  const patterns = [
    /\\?"video_url\\?"\s*:\s*\\?"(https?:(?:\\[^"]|[^"\\])+)\\?"/i,
    /<video[^>]+src=["'](https?:\/\/[^"']+)["']/i,
    /<meta[^>]+property=["']og:video(?::secure_url)?["'][^>]+content=["'](https?:\/\/[^"']+)["']/i,
  ];

  for (const rx of patterns) {
    const m = embedHtml.match(rx);
    if (m?.[1]) {
      const url = decodeCandidate(m[1]);
      if (/^https?:\/\//i.test(url) && !isSocialWebpageUrl(url)) {
        return url;
      }
    }
  }

  return null;
}

export const DEFAULT_CRAYO_BASE_URL = 'https://api.crayo.ai';

export function normalizeCrayoBaseUrl(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return DEFAULT_CRAYO_BASE_URL;

  let parsed: URL;
  try {
    parsed = new URL(trimmed.includes('://') ? trimmed : `https://${trimmed}`);
  } catch {
    throw new Error('Invalid Crayo API Base URL. Use a valid http(s) URL like https://api.crayo.ai.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Crayo API Base URL must use http:// or https://.');
  }

  let normalizedPath = parsed.pathname.replace(/\/+$/, '');
  if (/\/v1$/i.test(normalizedPath)) {
    normalizedPath = normalizedPath.slice(0, -3);
  }
  return `${parsed.origin}${normalizedPath}`;
}

export function parseCrayoApiError(
  payload: unknown,
  fallbackStatus?: number
): { code?: string; message: string } {
  if (payload && typeof payload === 'object') {
    const rec = payload as {
      error?: { code?: unknown; message?: unknown } | string;
      message?: unknown;
    };
    if (rec.error && typeof rec.error === 'object') {
      const code =
        typeof rec.error.code === 'string' && rec.error.code.trim()
          ? rec.error.code.trim()
          : undefined;
      const msg =
        typeof rec.error.message === 'string' && rec.error.message.trim()
          ? rec.error.message.trim()
          : undefined;
      if (msg) {
        return {
          code,
          message: code ? `${code}: ${msg}` : msg,
        };
      }
      if (code) {
        return { code, message: code };
      }
    }
    if (typeof rec.error === 'string' && rec.error.trim()) {
      return { message: rec.error.trim() };
    }
    if (typeof rec.message === 'string' && rec.message.trim()) {
      return { message: rec.message.trim() };
    }
  }
  return {
    message: fallbackStatus
      ? `Crayo API responded HTTP ${fallbackStatus}.`
      : 'Crayo API request failed.',
  };
}

export function shouldUseCrayoAutoClip(lengthSeconds?: number): boolean {
  return (
    typeof lengthSeconds === 'number' &&
    Number.isFinite(lengthSeconds) &&
    lengthSeconds >= 60 &&
    lengthSeconds <= 10800
  );
}

export interface CrayoProjectBuildInput {
  title: string;
  assetId: string;
  durationSeconds?: number;
  aspectRatio?: string;
  hookText?: string;
  captionStyle?: string;
}

export interface CrayoProjectPayload {
  title: string;
  scenes: {
    asset_id: string;
    start_ms: number;
    end_ms: number;
    trim_start_ms: number;
    volume: number;
    fit: 'cover' | 'contain';
  }[];
  texts?: {
    text: string;
    start_ms: number;
    end_ms: number;
    position: 'top' | 'center' | 'bottom';
    font_size: number;
    color: string;
    background_color: string;
  }[];
}

export function buildCrayoProjectPayload(input: CrayoProjectBuildInput): CrayoProjectPayload {
  const safeDuration =
    typeof input.durationSeconds === 'number' &&
    Number.isFinite(input.durationSeconds) &&
    input.durationSeconds > 1
      ? input.durationSeconds
      : 15;

  const sceneEndMs = Math.min(Math.max(1000, Math.floor(safeDuration * 1000)), 600_000);
  const fit: 'cover' | 'contain' = input.aspectRatio === '16:9' ? 'contain' : 'cover';

  const payload: CrayoProjectPayload = {
    title: (input.title || 'Clipfy Remix').trim().slice(0, 200) || 'Clipfy Remix',
    scenes: [
      {
        asset_id: input.assetId,
        start_ms: 0,
        end_ms: sceneEndMs,
        trim_start_ms: 0,
        volume: 100,
        fit,
      },
    ],
  };

  const cleanHook = (input.hookText || '').trim().slice(0, 200);
  if (cleanHook) {
    const style = input.captionStyle || 'bold_hormozi';
    payload.texts = [
      {
        text: cleanHook,
        start_ms: 0,
        end_ms: Math.min(3500, sceneEndMs),
        position: 'top',
        font_size: style === 'bold_hormozi' ? 84 : style === 'neon_pop' ? 78 : 68,
        color: style === 'neon_pop' ? '#06b6d4' : '#ffffff',
        background_color: style === 'clean_minimal' ? 'transparent' : '#09090b',
      },
    ];
  }

  return payload;
}


