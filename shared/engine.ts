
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
  RuleEntry,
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

/**
 * Returns unlocked Google Drive / Dropbox raw-footage links from Provided Materials
 * (used by the Remix modal when automated .mp4 extraction fails).
 */
export function findRawFootageFolderMaterials(
  materials: ProvidedMaterial[]
): ProvidedMaterial[] {
  return materials.filter((m) => {
    if (m.type !== 'Video') return false;
    try {
      const host = new URL(m.url).hostname.toLowerCase().replace(/^www\./, '');
      return (
        host === 'dropbox.com' ||
        host.endsWith('.dropbox.com') ||
        host === 'drive.google.com'
      );
    } catch {
      return false;
    }
  });
}

// ---------------------------------------------------------------------------
// Product-scoped conditional required phrases
// ---------------------------------------------------------------------------

export interface ParsedPhraseRule {
  text: string;
  appliesWhenKeywords?: string[];
}

function stripDiacritics(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/** Lowercase, accent-free, letters+digits only. "#Shark Cryo-Glow" -> "sharkcryoglow". */
export function compactForMatch(value: string): string {
  return stripDiacritics(value)
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
}

function collapseWhitespaceLower(value: string): string {
  return value.toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Trims wrapping quotes/guillemets only (keeps inner apostrophes such as French "l'appareil"). */
export function cleanPhraseForCaption(text: string): string {
  return text.replace(/^["“”'‘’«»\s]+|["“”'‘’«»\s]+$/g, '').trim();
}

const GENERIC_TOPIC_TOKENS = new Set([
  'caption', 'captions', 'required', 'mandatory', 'phrase', 'phrases', 'mention', 'mentions',
  'note', 'notes', 'rule', 'rules', 'hashtag', 'hashtags', 'description', 'legend', 'legende',
  'important', 'reminder', 'requirement', 'requirements', 'obligatoire', 'obligatoires',
  'requis', 'texte', 'text', 'all', 'every', 'each', 'video', 'videos', 'clip', 'clips',
  'post', 'posts', 'must', 'include', 'the', 'a', 'le', 'la', 'les', 'des', 'tous', 'toutes',
  'legal', 'disclaimer', 'example', 'examples', 'instance', 'tiktok', 'instagram', 'youtube',
  'shorts', 'reels', 'reel', 'everyone', 'creator', 'creators', 'clipper', 'clippers',
  'cta', 'bio', 'link',
]);

function isSpecificTopic(topic: string): boolean {
  const tokens = stripDiacritics(topic)
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
  if (tokens.length === 0 || tokens.length > 6) return false;
  return tokens.some((t) => !GENERIC_TOPIC_TOKENS.has(t));
}

function tokenizeTopic(subTopic: string): string[] {
  return stripDiacritics(
    subTopic.replace(/^[#@]+/, '').replace(/([a-z0-9])([A-Z])/g, '$1 $2')
  )
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

/**
 * Turns a product/topic label into match keywords.
 * "Shark CryoGlow" -> ["sharkcryoglow", "cryoglow"]  (the bare brand "shark" is intentionally
 * NOT emitted so sibling products like #SharkPowerDetectSpeed are not caught).
 * Several products can be listed with "/", "&", "+", ",", "and", "et", "or", "ou".
 */
export function buildAppliesWhenKeywords(topic: string): string[] {
  const keywords = new Set<string>();
  const subTopics = topic
    .split(/\s*[\/&+;|,]\s*|\s+(?:and|et|or|ou)\s+/i)
    .map((s) => s.trim())
    .filter(Boolean);

  for (const sub of subTopics) {
    const tokens = tokenizeTopic(sub);
    if (tokens.length === 0) continue;
    const full = tokens.join('');
    if (full.length < 3) continue;
    keywords.add(full);
    for (let i = 1; i < tokens.length; i++) {
      const suffix = tokens.slice(i).join('');
      if (suffix.length >= 5) keywords.add(suffix);
    }
  }
  return Array.from(keywords);
}

/** True when the rule has no scope, or when the candidate text mentions one of its keywords. */
export function phraseRuleApplies(rule: RuleEntry, candidateText: string): boolean {
  const keywords = (rule.appliesWhenKeywords || [])
    .map((k) => compactForMatch(k))
    .filter(Boolean);
  if (keywords.length === 0) return true;
  const compact = compactForMatch(candidateText);
  return keywords.some((k) => compact.includes(k));
}

export function selectApplicablePhrases(
  rules: RuleEntry[],
  candidateText: string
): RuleEntry[] {
  return rules.filter((rule) => phraseRuleApplies(rule, candidateText));
}

const REQUIRED_PHRASE_CUE =
  /caption\s+(?:must|should)\s+(?:include|contain|mention)|(?:must|should)\s+(?:include|contain)\s+(?:the\s+)?(?:phrase|mention|text|line)|required\s+(?:caption|phrase|mention|text)|include\s+in\s+(?:the\s+)?(?:caption|description)|required\s+in\s+(?:the\s+)?(?:caption|description)|obligatoires?|l[ée]gende\s+doit|doit\s+(?:contenir|inclure|mentionner|figurer)|dans\s+la\s+l[ée]gende|mention\s+obligatoire/i;

const UNQUOTED_FALLBACK_CUE =
  /caption\s+(?:must|should)\s+include|required\s+caption|must\s+include\s+phrase|include\s+in\s+(?:the\s+)?caption/i;

const QUOTE_PATTERN =
  /«\s*([^»]{3,160}?)\s*»|[“"]\s*([^”"]{3,160}?)\s*[”"]|(?<!\w)'([^']{3,140})'(?!\w)/;

const CONDITION_FOR_PREFIX =
  /^(?:for|pour|when\s+(?:promoting|posting\s+about|featuring|showing)|if\s+(?:you\s+)?(?:promote|promoting|post(?:ing)?\s+about|feature|featuring)|si\s+(?:vous\s+)?(?:promouvez|pr[ée]sentez|parlez\s+de))\s+(?:the\s+|le\s+|la\s+|les\s+|l['’]\s*)?(.{2,60}?)\s*(?:[,:：]|\s+(?:include|must|should|caption|add|use|mention|la\s+l[ée]gende|doit|ajouter|utiliser)\b).*$/i;

const TRAILING_SCOPE =
  /(?:only\s+(?:for|on|when\s+(?:promoting|posting\s+about|featuring))|uniquement\s+(?:pour|sur|avec|si)|seulement\s+(?:pour|sur))\s+(?:the\s+|le\s+|la\s+|les\s+|l['’]\s*)?([^,.;()«»“”"]{2,60})/i;

function extractQuotedPhrase(
  line: string
): { phrase: string; start: number; end: number } | null {
  const m = QUOTE_PATTERN.exec(line);
  if (!m || m.index === undefined) return null;
  const phrase = (m[1] ?? m[2] ?? m[3] ?? '').trim();
  if (phrase.length < 3) return null;
  return { phrase, start: m.index, end: m.index + m[0].length };
}

function extractConditionTopic(prefix: string): string | null {
  const p = prefix.trim();
  if (!p) return null;

  let topic: string | null = null;
  const forMatch = p.match(CONDITION_FOR_PREFIX);
  if (forMatch) {
    topic = forMatch[1];
  } else {
    const colonMatch = p.match(/^(.{2,60}?)\s*[:：]\s*$/);
    if (colonMatch) topic = colonMatch[1];
  }

  if (!topic) return null;
  const trimmed = topic.trim();
  return isSpecificTopic(trimmed) ? trimmed : null;
}

function extractTrailingScopeTopic(suffix: string): string | null {
  const m = suffix.match(TRAILING_SCOPE);
  if (!m) return null;
  const topic = m[1].trim();
  return isSpecificTopic(topic) ? topic : null;
}

/**
 * Parses one brief line into a required caption phrase, detecting product-scoped prefixes:
 *   Shark CryoGlow : « Certifié Dispositif Médical (CE) » obligatoire dans la légende
 *   For Shark CryoGlow, caption must include "Medical Device (CE)"
 *   Caption must include "Medical Device (CE)" only for Shark CryoGlow
 * Returns null when the line is not a required-phrase rule.
 */
export function parseRequiredPhraseLine(line: string): ParsedPhraseRule | null {
  const cleaned = line
    .replace(/^[\s\-–—•*·]+/, '')
    .replace(/^\d+[.)]\s+/, '')
    .trim();
  if (!cleaned || !REQUIRED_PHRASE_CUE.test(cleaned)) return null;

  const quoted = extractQuotedPhrase(cleaned);
  if (!quoted) {
    if (!UNQUOTED_FALLBACK_CUE.test(cleaned) || !cleaned.includes(':')) return null;
    const phrase = cleaned.replace(/^.*?:\s*/, '').trim();
    return phrase.length >= 3 ? { text: phrase.slice(0, 140) } : null;
  }

  const prefix = cleaned.slice(0, quoted.start);
  const suffix = cleaned.slice(quoted.end);
  const topic = extractConditionTopic(prefix) ?? extractTrailingScopeTopic(suffix);
  const keywords = topic ? buildAppliesWhenKeywords(topic) : [];

  return keywords.length > 0
    ? { text: quoted.phrase, appliesWhenKeywords: keywords }
    : { text: quoted.phrase };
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
    
