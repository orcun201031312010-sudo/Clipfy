import crypto from 'node:crypto';
import type {
  CampaignRules,
  CandidateVideo,
  PlatformStats,
  ProvidedMaterial,
  SystemConfig,
} from '../../shared/types';
import {
  buildDiscoveryQueries,
  cleanDiscoveryKeyword,
  extractInstagramShortcode,
  extractYouTubeVideoId,
  isValidVideoPostUrl,
  normalizeApifyActorId,
  verifyAndRankVideos,
} from '../../shared/engine';
import { decryptSecret } from '../vault';

type RawCandidate = Omit<
  CandidateVideo,
  'engagementRate' | 'verificationTier' | 'matchExplanation'
>;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function discoverYouTubeShorts(params: {
  campaignId: string;
  queries: string[];
  youtubeApiKey?: string;
  publishedAfter?: string;
}): Promise<{
  candidates: RawCandidate[];
  status: PlatformStats['status'];
  errorMessage?: string;
}> {
  const apiKey = params.youtubeApiKey || process.env.YOUTUBE_API_KEY;
  if (!apiKey) {
    return {
      candidates: [],
      status: 'skipped',
      errorMessage: 'YOUTUBE_API_KEY not configured in Admin Integrations.',
    };
  }

  let formattedPublishedAfter: string | undefined;
  if (params.publishedAfter) {
    const parsedDate = new Date(params.publishedAfter);
    if (!Number.isNaN(parsedDate.getTime())) {
      formattedPublishedAfter = `${parsedDate.toISOString().slice(0, 10)}T00:00:00Z`;
    }
  }

  const videoIds = new Set<string>();
  const queryList = params.queries.slice(0, 4);
  let lastError: string | undefined;

  for (const q of queryList) {
    try {
      const searchUrl = new URL('https://www.googleapis.com/youtube/v3/search');
      searchUrl.searchParams.set('part', 'snippet');
      searchUrl.searchParams.set('q', q);
      searchUrl.searchParams.set('type', 'video');
      searchUrl.searchParams.set('videoDuration', 'short');
      searchUrl.searchParams.set('order', 'viewCount');
      searchUrl.searchParams.set('maxResults', '35');
      if (formattedPublishedAfter) {
        searchUrl.searchParams.set('publishedAfter', formattedPublishedAfter);
      }
      searchUrl.searchParams.set('key', apiKey);

      const resp = await fetch(searchUrl.toString(), {
        signal: AbortSignal.timeout(15000),
      });
      if (!resp.ok) {
        const errJson = (await resp.json().catch(() => ({}))) as {
          error?: { message?: string };
        };
        lastError = errJson.error?.message || `YouTube API HTTP ${resp.status}`;
        continue;
      }
      const data = (await resp.json()) as {
        items?: { id?: { videoId?: string } }[];
      };
      for (const item of data.items || []) {
        if (item.id?.videoId) videoIds.add(item.id.videoId);
      }
    } catch (err) {
      lastError = err instanceof Error ? err.message : 'YouTube search error';
    }
  }

  if (videoIds.size === 0) {
    return {
      candidates: [],
      status: lastError ? 'blocked' : 'done',
      errorMessage: lastError,
    };
  }

  try {
    const ids = Array.from(videoIds).slice(0, 45);
    const videosUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
    videosUrl.searchParams.set('part', 'snippet,statistics,contentDetails');
    videosUrl.searchParams.set('id', ids.join(','));
    videosUrl.searchParams.set('key', apiKey);

    const vResp = await fetch(videosUrl.toString(), {
      signal: AbortSignal.timeout(15000),
    });
    if (!vResp.ok) {
      return {
        candidates: [],
        status: 'blocked',
        errorMessage: `YouTube videos detail error HTTP ${vResp.status}`,
      };
    }

    const vData = (await vResp.json()) as {
      items?: {
        id: string;
        snippet?: {
          title?: string;
          description?: string;
          channelTitle?: string;
          publishedAt?: string;
          tags?: string[];
          thumbnails?: { high?: { url?: string }; default?: { url?: string } };
        };
        statistics?: {
          viewCount?: string;
          likeCount?: string;
          commentCount?: string;
        };
      }[];
    };

    const candidates: RawCandidate[] = (vData.items || []).map((item) => {
      const caption = `${item.snippet?.title || ''} ${item.snippet?.description || ''}`.trim();
      const hashtags = Array.from(
        new Set(caption.match(/#[A-Za-z0-9_]+/g) || [])
      );
      return {
        id: `yt_${item.id}`,
        campaignId: params.campaignId,
        platform: 'YouTube Shorts',
        authorHandle: `@${(item.snippet?.channelTitle || 'creator').replace(/\s+/g, '')}`,
        videoUrl: `https://www.youtube.com/shorts/${item.id}`,
        thumbnailUrl:
          item.snippet?.thumbnails?.high?.url || item.snippet?.thumbnails?.default?.url,
        caption: caption.slice(0, 320),
        hashtags,
        publishedAt: item.snippet?.publishedAt || new Date().toISOString(),
        views: parseInt(item.statistics?.viewCount || '0', 10),
        likes: parseInt(item.statistics?.likeCount || '0', 10),
        comments: parseInt(item.statistics?.commentCount || '0', 10),
      };
    });

    return { candidates, status: 'done' };
  } catch (err) {
    return {
      candidates: [],
      status: 'blocked',
      errorMessage: err instanceof Error ? err.message : 'YouTube detail error',
    };
  }
}

async function runApifyActorAsyncWithPolling(params: {
  actorId: string;
  token: string;
  input: Record<string, unknown>;
  maxWaitMs?: number;
}): Promise<{
  items: Record<string, unknown>[];
  errorMessage?: string;
}> {
  const actorId = normalizeApifyActorId(params.actorId);
  const maxWaitMs = params.maxWaitMs ?? 55_000;
  const startedAt = Date.now();

  const startResp = await fetch(
    `https://api.apify.com/v2/acts/${encodeURIComponent(actorId)}/runs?token=${encodeURIComponent(
      params.token
    )}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params.input),
      signal: AbortSignal.timeout(60_000),
    }
  );

  if (!startResp.ok) {
    const errBody = await startResp.text().catch(() => '');
    let message = `Apify ${actorId} HTTP ${startResp.status}`;
    try {
      const parsed = JSON.parse(errBody) as { error?: { message?: string } };
      if (parsed.error?.message) message = parsed.error.message;
    } catch {
      if (errBody) message = errBody.slice(0, 180);
    }
    return { items: [], errorMessage: message };
  }

  const startJson = (await startResp.json()) as {
    data?: {
      id?: string;
      defaultDatasetId?: string;
      status?: string;
      statusMessage?: string;
    };
  };

  const runId = startJson.data?.id;
  let datasetId = startJson.data?.defaultDatasetId;
  let status = startJson.data?.status || 'RUNNING';
  let statusMessage = startJson.data?.statusMessage;

  if (!runId || !datasetId) {
    return {
      items: [],
      errorMessage: `Apify actor ${actorId} did not return a run or dataset ID.`,
    };
  }

  while (
    (status === 'READY' || status === 'RUNNING') &&
    Date.now() - startedAt < maxWaitMs
  ) {
    await sleep(3000);
    const pollResp = await fetch(
      `https://api.apify.com/v2/actor-runs/${encodeURIComponent(runId)}?token=${encodeURIComponent(
        params.token
      )}`,
      { signal: AbortSignal.timeout(60_000) }
    );
    if (!pollResp.ok) break;
    const pollJson = (await pollResp.json()) as {
      data?: {
        defaultDatasetId?: string;
        status?: string;
        statusMessage?: string;
      };
    };
    if (pollJson.data?.defaultDatasetId) datasetId = pollJson.data.defaultDatasetId;
    status = pollJson.data?.status || status;
    statusMessage = pollJson.data?.statusMessage || statusMessage;
  }

  const itemsResp = await fetch(
    `https://api.apify.com/v2/datasets/${encodeURIComponent(
      datasetId
    )}/items?token=${encodeURIComponent(params.token)}&limit=60&clean=true`,
    { signal: AbortSignal.timeout(60_000) }
  );

  if (!itemsResp.ok) {
    return {
      items: [],
      errorMessage: statusMessage || `Apify dataset fetch failed (HTTP ${itemsResp.status})`,
    };
  }

  const items = (await itemsResp.json()) as Record<string, unknown>[];
  if (!Array.isArray(items) || items.length === 0) {
    if (status === 'FAILED' || status === 'ABORTED' || status === 'TIMED-OUT') {
      return {
        items: [],
        errorMessage: statusMessage || `Apify actor ${actorId} ${status.toLowerCase()}`,
      };
    }
    if (status === 'RUNNING' || status === 'READY') {
      return {
        items: [],
        errorMessage: `Apify actor ${actorId} still running after ${Math.round(maxWaitMs / 1000)}s`,
      };
    }
  }

  return { items: Array.isArray(items) ? items : [] };
}

function mapApifyItemsToCandidates(
  items: Record<string, unknown>[],
  campaignId: string,
  platform: 'TikTok' | 'Instagram Reels'
): RawCandidate[] {
  const candidates: RawCandidate[] = [];

  for (const item of items.slice(0, 50)) {
    if (item.error || item.errorDescription) continue;

    let videoUrl = String(
      item.webVideoUrl || item.url || item.postUrl || ''
    ).trim();

    const itemType = String(item.type || '').toLowerCase();
    const rawViews = Number(
      item.playCount ||
        item.videoPlayCount ||
        item.videoViewCount ||
        item.viewsCount ||
        0
    );
    const hasVideoStream =
      typeof item.videoUrl === 'string' && item.videoUrl.trim().length > 0;
    const isVideoItem =
      item.isVideo === true ||
      itemType === 'video' ||
      item.productType === 'clips' ||
      hasVideoStream ||
      rawViews > 0;

    if (platform === 'Instagram Reels') {
      // Skip static photo posts (/p/ with 0 views and no video stream, or explicit Image type)
      if (
        itemType === 'image' ||
        ((!videoUrl || /\/p\//i.test(videoUrl)) && rawViews <= 0 && !hasVideoStream && item.isVideo !== true)
      ) {
        continue;
      }

      const shortCode = typeof item.shortCode === 'string' ? item.shortCode.trim() : '';
      if (
        shortCode &&
        /^[a-zA-Z0-9_-]{4,30}$/.test(shortCode) &&
        isVideoItem &&
        (!videoUrl || !/\/reel\//i.test(videoUrl))
      ) {
        // Prefer canonical /reel/ link for Instagram video clips
        if (!videoUrl || item.productType === 'clips' || itemType === 'video' || !isValidVideoPostUrl(videoUrl, 'Instagram Reels')) {
          videoUrl = `https://www.instagram.com/reel/${shortCode}/`;
        }
      }
    }

    if (!isValidVideoPostUrl(videoUrl, platform)) {
      continue;
    }

    const caption = String(
      item.text || item.caption || item.description || ''
    ).trim();
    const authorMeta = item.authorMeta as Record<string, unknown> | undefined;
    const rawAuthor = String(
      authorMeta?.name ||
        item.ownerUsername ||
        item.author ||
        'creator'
    )
      .replace(/^@+/, '')
      .replace(/\s+/g, '');
    const authorHandle = `@${rawAuthor || 'creator'}`;

    const views = rawViews;
    const likes = Number(item.diggCount || item.likesCount || 0);
    const comments = Number(item.commentCount || item.commentsCount || 0);
    const publishedAt = String(
      item.createTimeISO ||
        item.timestamp ||
        item.takenAt ||
        new Date().toISOString()
    );
    const videoMeta = item.videoMeta as Record<string, unknown> | undefined;
    const directMp4Url =
      typeof item.videoUrl === 'string' &&
      item.videoUrl.startsWith('http') &&
      !item.videoUrl.includes('instagram.com/') &&
      !item.videoUrl.includes('tiktok.com/')
        ? item.videoUrl
        : typeof videoMeta?.downloadAddr === 'string' &&
          videoMeta.downloadAddr.startsWith('http')
        ? videoMeta.downloadAddr
        : undefined;

    const thumbnailUrl =
      typeof item.displayUrl === 'string'
        ? item.displayUrl
        : typeof videoMeta?.coverUrl === 'string'
        ? videoMeta.coverUrl
        : Array.isArray(item.covers) && typeof item.covers[0] === 'string'
        ? item.covers[0]
        : undefined;

    const rawItemTags = Array.isArray(item.hashtags)
      ? item.hashtags
          .map((t) => {
            if (typeof t === 'string') return t;
            if (t && typeof t === 'object' && typeof (t as { name?: unknown }).name === 'string') {
              return String((t as { name: string }).name);
            }
            return '';
          })
          .filter(Boolean)
          .map((t) => (t.startsWith('#') ? t : `#${t}`))
      : [];

    const hashtags = Array.from(
      new Set([
        ...rawItemTags,
        ...(caption.match(/#[A-Za-z0-9_]+/g) || []),
      ])
    );

    const urlDigest = crypto
      .createHash('sha256')
      .update(videoUrl)
      .digest('hex')
      .slice(0, 16);

    candidates.push({
      id: `${platform === 'TikTok' ? 'tt' : 'ig'}_${urlDigest}`,
      campaignId,
      platform,
      authorHandle,
      videoUrl,
      directMp4Url,
      thumbnailUrl,
      caption: caption.slice(0, 320),
      hashtags,
      publishedAt,
      views: Number.isFinite(views) ? views : 0,
      likes: Number.isFinite(likes) ? likes : 0,
      comments: Number.isFinite(comments) ? comments : 0,
    });
  }

  return candidates;
}

async function discoverApifyPlatform(params: {
  campaignId: string;
  platform: 'TikTok' | 'Instagram Reels';
  title: string;
  hashtags: string[];
  queries: string[];
  handles: string[];
  apifyToken?: string;
}): Promise<{
  candidates: RawCandidate[];
  status: PlatformStats['status'];
  errorMessage?: string;
}> {
  const token = params.apifyToken || process.env.APIFY_API_TOKEN;
  if (!token) {
    return {
      candidates: [],
      status: 'skipped',
      errorMessage: 'APIFY_API_TOKEN not configured in Admin Integrations.',
    };
  }

  const cleanHashtags = Array.from(
    new Set(
      params.hashtags
        .map((h) => h.replace(/^#/, '').replace(/\s+/g, '').trim())
        .filter(Boolean)
    )
  ).slice(0, 6);

  const cleanBrand = cleanDiscoveryKeyword(params.title);
  const cleanKeywords = Array.from(
    new Set(
      params.queries
        .filter((q) => !q.startsWith('#') && !q.startsWith('@'))
        .map((q) => cleanDiscoveryKeyword(q))
        .filter(Boolean)
    )
  ).slice(0, 4);
  if (cleanKeywords.length === 0 && cleanBrand) {
    cleanKeywords.push(cleanBrand);
  }

  const cleanHandles = Array.from(
    new Set(
      params.handles
        .map((h) => h.replace(/^@/, '').trim())
        .filter((h) => /^[a-zA-Z0-9._]{2,40}$/.test(h))
    )
  ).slice(0, 4);

  const attempts: { actorId: string; input: Record<string, unknown> }[] = [];

  if (params.platform === 'TikTok') {
    if (cleanHashtags.length > 0) {
      attempts.push({
        actorId: 'clockworks~tiktok-hashtag-scraper',
        input: {
          hashtags: cleanHashtags,
          resultsPerPage: 25,
        },
      });
    }
    if (cleanKeywords.length > 0 || cleanHashtags.length > 0 || cleanHandles.length > 0) {
      attempts.push({
        actorId: 'clockworks~tiktok-scraper',
        input: {
          ...(cleanHashtags.length > 0 ? { hashtags: cleanHashtags } : {}),
          ...(cleanKeywords.length > 0 ? { searchQueries: cleanKeywords } : {}),
          ...(cleanHandles.length > 0 ? { profiles: cleanHandles } : {}),
          resultsPerPage: 25,
          shouldDownloadVideos: false,
        },
      });
    }
  } else {
    if (cleanHashtags.length > 0) {
      attempts.push({
        actorId: 'apify~instagram-hashtag-scraper',
        input: {
          hashtags: cleanHashtags,
          resultsLimit: 25,
          resultsType: 'reels',
        },
      });
      if (cleanHandles.length > 0) {
        attempts.push({
          actorId: 'apify~instagram-reel-scraper',
          input: {
            username: cleanHandles,
            resultsLimit: 25,
          },
        });
      }
    } else {
      if (cleanHandles.length > 0) {
        attempts.push({
          actorId: 'apify~instagram-reel-scraper',
          input: {
            username: cleanHandles,
            resultsLimit: 25,
          },
        });
      }
      const brandSlugs = Array.from(
        new Set(
          cleanKeywords
            .flatMap((kw) => [
              kw.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase(),
              ...kw
                .split(/\s+/)
                .map((w) => w.replace(/[^a-zA-Z0-9_]/g, '').toLowerCase()),
            ])
            .filter((s) => s.length >= 3)
        )
      ).slice(0, 3);
      if (brandSlugs.length > 0) {
        attempts.push({
          actorId: 'apify~instagram-hashtag-scraper',
          input: {
            hashtags: brandSlugs,
            resultsLimit: 25,
            resultsType: 'reels',
          },
        });
      }
    }
  }

  let lastError: string | undefined;

  for (const attempt of attempts) {
    try {
      const res = await runApifyActorAsyncWithPolling({
        actorId: attempt.actorId,
        token,
        input: attempt.input,
        maxWaitMs: 55_000,
      });

      const candidates = mapApifyItemsToCandidates(
        res.items,
        params.campaignId,
        params.platform
      );
      if (candidates.length > 0) {
        return { candidates, status: 'done' };
      }
      if (res.errorMessage) {
        lastError = res.errorMessage;
      }
    } catch (err) {
      lastError =
        err instanceof Error ? err.message : `Apify ${params.platform} error`;
    }
  }

  return {
    candidates: [],
    status: lastError ? 'blocked' : 'done',
    errorMessage: lastError,
  };
}

export async function runCompetitorDiscovery(params: {
  campaignId: string;
  title: string;
  summary?: string;
  rules: CampaignRules;
  materials: ProvidedMaterial[];
  startDate?: string;
  startDateIsApprox: boolean;
  systemConfig: SystemConfig;
  existingVideos?: CandidateVideo[];
}): Promise<{
  videos: CandidateVideo[];
  platformStats: PlatformStats[];
  kpis: ReturnType<typeof verifyAndRankVideos>['kpis'];
  queriesUsed: string[];
}> {
  const queries = buildDiscoveryQueries(
    params.title,
    params.rules,
    params.materials,
    params.summary || ''
  );

  const handles = params.materials
    .filter((m) => m.type === 'Example Account' || m.type === 'Example Channel')
    .map((m) => {
      const match = m.label.match(/@[a-zA-Z0-9._-]+/);
      return match ? match[0] : '';
    })
    .filter(Boolean);

  const ytKey = decryptSecret(params.systemConfig.youtubeApiKeyEncrypted) || undefined;
  const apifyToken = decryptSecret(params.systemConfig.apifyApiTokenEncrypted) || undefined;

  const [ytRes, ttRes, igRes] = await Promise.all([
    discoverYouTubeShorts({
      campaignId: params.campaignId,
      queries,
      youtubeApiKey: ytKey,
      publishedAfter: params.startDate,
    }),
    discoverApifyPlatform({
      campaignId: params.campaignId,
      platform: 'TikTok',
      title: params.title,
      hashtags: params.rules.mandatoryHashtags,
      queries,
      handles,
      apifyToken,
    }),
    discoverApifyPlatform({
      campaignId: params.campaignId,
      platform: 'Instagram Reels',
      title: params.title,
      hashtags: params.rules.mandatoryHashtags,
      queries,
      handles,
      apifyToken,
    }),
  ]);

  const manualExisting: RawCandidate[] = (params.existingVideos || [])
    .filter((v) => v.isManualLink)
    .map(({ engagementRate: _e, verificationTier: _t, matchExplanation: _m, ...rest }) => rest);

  const seenUrls = new Set<string>();
  const seenIds = new Set<string>();
  const combined: RawCandidate[] = [];
  for (const item of [
    ...manualExisting,
    ...ytRes.candidates,
    ...ttRes.candidates,
    ...igRes.candidates,
  ]) {
    if (seenUrls.has(item.videoUrl)) continue;
    seenUrls.add(item.videoUrl);
    if (seenIds.has(item.id)) {
      const suffix = crypto
        .createHash('sha256')
        .update(item.videoUrl)
        .digest('hex')
        .slice(0, 8);
      item.id = `${item.id}_${suffix}`;
    }
    seenIds.add(item.id);
    combined.push(item);
  }

  const verified = verifyAndRankVideos(
    combined,
    params.rules,
    params.startDate,
    params.startDateIsApprox,
    { title: params.title, summary: params.summary }
  );

  // Merge provider blocked/skipped statuses cleanly onto platformStats
  const statusMap = new Map<
    PlatformStats['platform'],
    { status: PlatformStats['status']; errorMessage?: string }
  >([
    ['YouTube Shorts', { status: ytRes.status, errorMessage: ytRes.errorMessage }],
    ['TikTok', { status: ttRes.status, errorMessage: ttRes.errorMessage }],
    ['Instagram Reels', { status: igRes.status, errorMessage: igRes.errorMessage }],
  ]);

  const syncedStats: PlatformStats[] = verified.platformStats.map((stat) => {
    const providerInfo = statusMap.get(stat.platform);
    if (providerInfo && stat.foundCount === 0 && providerInfo.status !== 'done') {
      return {
        ...stat,
        status: providerInfo.status,
        errorMessage: providerInfo.errorMessage,
      };
    }
    return stat;
  });

  return {
    videos: verified.videos,
    platformStats: syncedStats,
    kpis: verified.kpis,
    queriesUsed: queries,
  };
}

export async function fetchManualVideoMetadata(
  videoUrl: string,
  campaignId: string
): Promise<RawCandidate> {
  const parsed = new URL(videoUrl.trim());
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Only http/https video URLs are supported.');
  }
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  let platform: CandidateVideo['platform'] = 'YouTube Shorts';
  if (host.includes('tiktok.com')) platform = 'TikTok';
  else if (host.includes('instagram.com')) platform = 'Instagram Reels';

  let authorHandle = '@creator';
  let caption = `Manual reference clip from ${videoUrl}`;
  let thumbnailUrl: string | undefined;

  // Free oEmbed metadata check (YouTube / TikTok)
  try {
    const oembedEndpoint =
      platform === 'YouTube Shorts'
        ? `https://www.youtube.com/oembed?url=${encodeURIComponent(videoUrl)}&format=json`
        : platform === 'TikTok'
        ? `https://www.tiktok.com/oembed?url=${encodeURIComponent(videoUrl)}`
        : null;

    if (oembedEndpoint) {
      const resp = await fetch(oembedEndpoint, {
        signal: AbortSignal.timeout(8000),
      });
      if (resp.ok) {
        const json = (await resp.json()) as {
          title?: string;
          author_name?: string;
          thumbnail_url?: string;
        };
        if (json.title) caption = json.title;
        if (json.author_name) {
          authorHandle = json.author_name.startsWith('@')
            ? json.author_name
            : `@${json.author_name.replace(/\s+/g, '')}`;
        }
        if (json.thumbnail_url) thumbnailUrl = json.thumbnail_url;
      }
    }
  } catch {
    // Fallback to URL handle extraction
    const handleMatch = parsed.pathname.match(/\/@([a-zA-Z0-9._-]+)/);
    if (handleMatch?.[1]) authorHandle = `@${handleMatch[1]}`;
  }

  const hashtags = Array.from(new Set(caption.match(/#[A-Za-z0-9_]+/g) || []));

  return {
    id: `man_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    campaignId,
    platform,
    authorHandle,
    videoUrl: videoUrl.trim(),
    thumbnailUrl,
    caption,
    hashtags,
    publishedAt: new Date().toISOString(),
    views: 0,
    likes: 0,
    comments: 0,
    isManualLink: true,
  };
}

export async function fetchLivePostMetrics(
  postUrl: string,
  systemConfig: SystemConfig
): Promise<{
  platform: 'tiktok' | 'youtube' | 'instagram';
  views: number;
  likes: number;
  syncedLive: boolean;
}> {
  const parsed = new URL(postUrl.trim());
  const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
  let platform: 'tiktok' | 'youtube' | 'instagram' = 'tiktok';
  if (host.includes('youtube.com') || host === 'youtu.be') {
    platform = 'youtube';
  } else if (host.includes('instagram.com') || host === 'instagr.am') {
    platform = 'instagram';
  }

  if (platform === 'youtube') {
    const videoId = extractYouTubeVideoId(postUrl);
    const ytKey = decryptSecret(systemConfig.youtubeApiKeyEncrypted) || process.env.YOUTUBE_API_KEY;
    if (videoId && ytKey) {
      try {
        const apiUrl = new URL('https://www.googleapis.com/youtube/v3/videos');
        apiUrl.searchParams.set('part', 'statistics');
        apiUrl.searchParams.set('id', videoId);
        apiUrl.searchParams.set('key', ytKey);
        const resp = await fetch(apiUrl.toString(), {
          signal: AbortSignal.timeout(8000),
        });
        if (resp.ok) {
          const data = (await resp.json()) as {
            items?: { statistics?: { viewCount?: string; likeCount?: string } }[];
          };
          const stats = data.items?.[0]?.statistics;
          if (stats) {
            return {
              platform,
              views: Math.max(0, parseInt(stats.viewCount || '0', 10) || 0),
              likes: Math.max(0, parseInt(stats.likeCount || '0', 10) || 0),
              syncedLive: true,
            };
          }
        }
      } catch {
        // Fallback to watch page scrape below
      }
    }

    if (videoId) {
      try {
        const resp = await fetch(`https://www.youtube.com/watch?v=${videoId}`, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          },
          signal: AbortSignal.timeout(8000),
        });
        if (resp.ok) {
          const html = await resp.text();
          const viewMatch = html.match(/"viewCount"\s*:\s*"?(\d+)"?/);
          if (viewMatch?.[1]) {
            return {
              platform,
              views: Math.max(0, parseInt(viewMatch[1], 10) || 0),
              likes: 0,
              syncedLive: true,
            };
          }
        }
      } catch {
        // Ignore network failure
      }
    }
  } else if (platform === 'tiktok') {
    try {
      const resp = await fetch(
        `https://www.tikwm.com/api/?url=${encodeURIComponent(postUrl)}`,
        {
          headers: { Accept: 'application/json' },
          signal: AbortSignal.timeout(8000),
        }
      );
      if (resp.ok) {
        const json = (await resp.json()) as {
          code?: number;
          data?: { play_count?: number; digg_count?: number };
        };
        if (json.code === 0 && json.data) {
          return {
            platform,
            views: Math.max(0, Number(json.data.play_count) || 0),
            likes: Math.max(0, Number(json.data.digg_count) || 0),
            syncedLive: true,
          };
        }
      }
    } catch {
      // Ignore network failure
    }
  } else if (platform === 'instagram') {
    const shortcode = extractInstagramShortcode(postUrl);
    if (shortcode) {
      try {
        const resp = await fetch(
          `https://www.instagram.com/reel/${shortcode}/embed/captioned/`,
          {
            headers: {
              'User-Agent':
                'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            },
            signal: AbortSignal.timeout(8000),
          }
        );
        if (resp.ok) {
          const html = await resp.text();
          const playMatch = html.match(/"video_play_count"\s*:\s*(\d+)/);
          const viewMatch = html.match(/"video_view_count"\s*:\s*(\d+)/);
          const likeMatch = html.match(/"edge_media_preview_like"\s*:\s*\{\s*"count"\s*:\s*(\d+)/);
          const views = Number(playMatch?.[1] || viewMatch?.[1] || 0);
          const likes = Number(likeMatch?.[1] || 0);
          if (views > 0 || likes > 0) {
            return { platform, views, likes, syncedLive: true };
          }
        }
      } catch {
        // Ignore network failure
      }
    }
  }

  return {
    platform,
    views: 0,
    likes: 0,
    syncedLive: false,
  };
}

