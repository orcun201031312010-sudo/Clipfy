import fs from 'node:fs';
import path from 'node:path';
import type {
  ActivityItem,
  Campaign,
  PublicUser,
  RemixJob,
  SystemConfig,
  User,
} from '../shared/types';
import { stableUrlHash, verifyAndRankVideos } from '../shared/engine';

export interface ClipfyDatabase {
  users: User[];
  systemConfig: SystemConfig;
  campaigns: Campaign[];
  remixJobs: RemixJob[];
  activities: ActivityItem[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
export const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');
const DB_PATH = path.resolve(DATA_DIR, 'clipfy-db.json');

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const defaultDb = (): ClipfyDatabase => ({
  users: [],
  systemConfig: {
    botStatus: 'not_configured',
    auto_join_enabled: true,
  },
  campaigns: [],
  remixJobs: [],
  activities: [],
});

function readDbFromDisk(): ClipfyDatabase {
  if (!fs.existsSync(DB_PATH)) {
    const initial = defaultDb();
    fs.writeFileSync(DB_PATH, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
  try {
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    const parsed = JSON.parse(raw) as Partial<ClipfyDatabase>;
    const campaigns = Array.isArray(parsed.campaigns) ? parsed.campaigns : [];

    // Re-key any legacy collided material/video IDs generated from URL prefix hex ('68747470733a')
    for (const c of campaigns) {
      if (Array.isArray(c.materials)) {
        const seenMat = new Set<string>();
        for (const m of c.materials) {
          if (m.id.includes('68747470733a') || seenMat.has(m.id)) {
            m.id = `mat_${stableUrlHash(m.url)}`;
          }
          if (seenMat.has(m.id)) {
            m.id = `${m.id}_${seenMat.size}`;
          }
          seenMat.add(m.id);
        }
      }
      if (Array.isArray(c.videos)) {
        const seenVid = new Set<string>();
        for (const v of c.videos) {
          if (v.id.includes('68747470733a') || seenVid.has(v.id)) {
            const prefix = v.platform === 'TikTok' ? 'tt' : v.platform === 'Instagram Reels' ? 'ig' : 'yt';
            v.id = `${prefix}_${stableUrlHash(v.videoUrl)}`;
          }
          if (seenVid.has(v.id)) {
            v.id = `${v.id}_${seenVid.size}`;
          }
          seenVid.add(v.id);
        }
      }
    }

    const rawSys = parsed.systemConfig;
    const systemConfig: SystemConfig = {
      ...(rawSys && typeof rawSys === 'object' ? rawSys : {}),
      botStatus: rawSys?.botStatus || (rawSys?.botCookiesEncrypted ? 'active' : 'not_configured'),
      auto_join_enabled:
        typeof rawSys?.auto_join_enabled === 'boolean' ? rawSys.auto_join_enabled : true,
    };

    return {
      users: Array.isArray(parsed.users) ? parsed.users : [],
      systemConfig,
      campaigns,
      remixJobs: Array.isArray(parsed.remixJobs) ? parsed.remixJobs : [],
      activities: Array.isArray(parsed.activities) ? parsed.activities : [],
    };
  } catch (err) {
    console.error('Failed to read clipfy-db.json:', err instanceof Error ? err.message : err);
    return defaultDb();
  }
}

let writeQueue: Promise<void> = Promise.resolve();

export function getDbSnapshot(): ClipfyDatabase {
  return readDbFromDisk();
}

export async function mutateDb<T>(mutator: (db: ClipfyDatabase) => Promise<T> | T): Promise<T> {
  let result!: T;
  const run = async () => {
    const db = readDbFromDisk();
    result = await mutator(db);
    const tmpPath = `${DB_PATH}.${process.pid}.${Date.now()}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf8');
    fs.renameSync(tmpPath, DB_PATH);
  };
  writeQueue = writeQueue.then(run, run);
  await writeQueue;
  return result;
}

export function toPublicUser(user: User): PublicUser {
  const {
    passwordHash: _ph,
    personalCrCookiesEncrypted: _cr,
    crayoApiKeyEncrypted: _ck,
    ...rest
  } = user;
  return rest;
}

export function appendActivity(
  db: ClipfyDatabase,
  entry: Omit<ActivityItem, 'id' | 'createdAt'>
): ActivityItem {
  const item: ActivityItem = {
    ...entry,
    id: `act_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
  };
  db.activities.unshift(item);
  if (db.activities.length > 250) {
    db.activities = db.activities.slice(0, 250);
  }
  return item;
}

export function seedStarterWorkspaceForUser(db: ClipfyDatabase, userId: string): void {
  const existingUserCampaigns = db.campaigns.filter((c) => c.userId === userId);
  if (existingUserCampaigns.length > 0) return;

  const now = new Date().toISOString();

  // Campaign 1: AI-Banned Comedy Podcast Clipping Campaign (with unlocked Google Doc + viral competitors)
  const camp1Id = `camp_${userId.slice(0, 8)}_segura`;
  const camp1Rules: Campaign['rules'] = {
    aiBanned: true,
    aiBanReasons: [
      'Original Creator Footage Required (No AI Video or Generative AI Avatars)',
    ],
    mandatoryHashtags: ['#TomSegura', '#Preposterous'],
    requiredPhrases: [
      {
        text: 'Watch the full special on Netflix',
        source: 'Google Doc',
        docUrl: 'https://docs.google.com/document/d/1ClipfyBriefSeguraDemo/edit',
      },
    ],
    requiredBioUrls: [
      {
        url: 'https://tomsegura.com/special',
        source: 'Campaign page (after join)',
      },
    ],
    contentRules: [
      {
        text: 'Must be vertical 9:16 with bold readable captions and clean audio.',
        source: 'Google Doc',
        docUrl: 'https://docs.google.com/document/d/1ClipfyBriefSeguraDemo/edit',
      },
      {
        text: 'Minimum 18 seconds and maximum 60 seconds runtime per clip.',
        source: 'Google Doc',
        docUrl: 'https://docs.google.com/document/d/1ClipfyBriefSeguraDemo/edit',
      },
    ],
    prohibitedContent: [
      {
        text: 'No generative AI video, deepfake voiceovers, or AI-synthesized reaction faces.',
        source: 'Google Doc',
        docUrl: 'https://docs.google.com/document/d/1ClipfyBriefSeguraDemo/edit',
      },
      {
        text: 'Do not include slurs or gambling watermarks ("stake", "roobet").',
        source: 'Campaign page (after join)',
      },
    ],
    otherRequirements: [
      {
        text: 'Target US/UK/CA English-speaking comedy audiences.',
        source: 'Campaign page (after join)',
      },
    ],
    minClipSeconds: 18,
    maxClipSeconds: 60,
    audienceGeoRequirement: 'US / UK / CA',
  };

  const camp1RawVideos = [
    {
      id: `vid_${camp1Id}_1`,
      campaignId: camp1Id,
      platform: 'YouTube Shorts' as const,
      authorHandle: '@ComedyVaultClips',
      videoUrl: 'https://www.youtube.com/shorts/dQw4w9WgXcQ',
      caption: 'Tom Segura loses it talking about airport luggage fees — Watch the full special on Netflix #TomSegura #Preposterous',
      hashtags: ['#TomSegura', '#Preposterous'],
      publishedAt: '2026-11-18T14:30:00Z',
      views: 684200,
      likes: 49200,
      comments: 1420,
    },
    {
      id: `vid_${camp1Id}_2`,
      campaignId: camp1Id,
      platform: 'TikTok' as const,
      authorHandle: '@standupdaily.tv',
      videoUrl: 'https://www.tiktok.com/@standupdaily.tv/video/743901223344',
      caption: 'When your friend exaggerates every story — Watch the full special on Netflix #TomSegura #Preposterous',
      hashtags: ['#TomSegura', '#Preposterous'],
      publishedAt: '2026-11-20T18:10:00Z',
      views: 512900,
      likes: 41800,
      comments: 980,
    },
    {
      id: `vid_${camp1Id}_3`,
      campaignId: camp1Id,
      platform: 'Instagram Reels' as const,
      authorHandle: '@micdropmoments',
      videoUrl: 'https://www.instagram.com/reel/DC9xYzAb123/',
      caption: 'Tom Segura crowd work gone sideways #TomSegura',
      hashtags: ['#TomSegura'],
      publishedAt: '2026-11-22T09:15:00Z',
      views: 348500,
      likes: 22100,
      comments: 615,
    },
    {
      id: `vid_${camp1Id}_4`,
      campaignId: camp1Id,
      platform: 'YouTube Shorts' as const,
      authorHandle: '@podcasthighlights',
      videoUrl: 'https://www.youtube.com/shorts/9bZkp7q19f0',
      caption: 'This 30 second bit had the whole theater crying — Watch the full special on Netflix #TomSegura #Preposterous',
      hashtags: ['#TomSegura', '#Preposterous'],
      publishedAt: '2026-11-24T21:00:00Z',
      views: 289400,
      likes: 19400,
      comments: 410,
    },
    {
      id: `vid_${camp1Id}_5`,
      campaignId: camp1Id,
      platform: 'TikTok' as const,
      authorHandle: '@late_night_cuts',
      videoUrl: 'https://www.tiktok.com/@late_night_cuts/video/743911889900',
      caption: 'Never tell Tom Segura about your diet — Watch the full special on Netflix #TomSegura #Preposterous',
      hashtags: ['#TomSegura', '#Preposterous'],
      publishedAt: '2026-11-25T16:40:00Z',
      views: 214700,
      likes: 16200,
      comments: 350,
    },
  ];

  const camp1Verified = verifyAndRankVideos(camp1RawVideos, camp1Rules, '2026-11-10', false);

  const camp1: Campaign = {
    id: camp1Id,
    userId,
    crCampaignId: 'tom-segura-preposterous',
    url: 'https://contentrewards.com/c/campaigns/tom-segura-preposterous',
    title: 'Tom Segura — Preposterous Clips Bounty',
    summary:
      'Clip high-retention standup and podcast moments from Tom Segura’s Preposterous special. Original creator footage only with Netflix CTA and mandatory hashtags.',
    status: 'done',
    startDate: '2026-11-10',
    startDateIsApprox: false,
    endDate: '2026-12-30',
    materialsLocked: false,
    diagnostics: [
      'Unlocked campaign materials via Read-Only brief + Google Doc export',
      'Extracted 2 mandatory hashtags and Netflix CTA from brief document',
      'Evaluated top 5 viral competitor clips sorted by descending views',
    ],
    rules: camp1Rules,
    materials: [
      {
        id: 'mat_segura_doc',
        type: 'Doc',
        label: 'Official Preposterous Clipping Brief',
        url: 'https://docs.google.com/document/d/1ClipfyBriefSeguraDemo/edit',
        source: 'Campaign page (after join)',
        docReadStatus: 'read',
        docCharCount: 2840,
      },
      {
        id: 'mat_segura_drive',
        type: 'Video',
        label: 'Google Drive Raw Standup Cuts (4K)',
        url: 'https://drive.google.com/drive/folders/1SeguraRawClips',
        source: 'Campaign page (after join)',
      },
      {
        id: 'mat_segura_tt',
        type: 'Example Account',
        label: '@standupdaily.tv (TikTok)',
        url: 'https://www.tiktok.com/@standupdaily.tv',
        source: 'Google Doc',
      },
      {
        id: 'mat_segura_yt',
        type: 'Example Channel',
        label: '@ComedyVaultClips (YouTube)',
        url: 'https://www.youtube.com/@ComedyVaultClips',
        source: 'Google Doc',
      },
    ],
    platformStats: camp1Verified.platformStats,
    videos: camp1Verified.videos,
    kpis: camp1Verified.kpis,
    updatedAt: now,
  };

  // Campaign 2: Hashtag-less Gaming Campaign (AI Remix Allowed)
  const camp2Id = `camp_${userId.slice(0, 8)}_foltyn`;
  const camp2Rules: Campaign['rules'] = {
    aiBanned: false,
    aiBanReasons: [],
    mandatoryHashtags: [],
    requiredPhrases: [],
    requiredBioUrls: [],
    contentRules: [
      {
        text: 'Focus on Foltyn GTA 6 trailer breakdowns, reactions, and high-energy gaming hooks.',
        source: 'Campaign page',
      },
      {
        text: 'Clip duration between 15s and 55s with dynamic animated subtitles.',
        source: 'Campaign page',
      },
    ],
    prohibitedContent: [
      {
        text: 'No static unedited re-uploads or watermarked competitor logos ("capcut watermark").',
        source: 'Campaign page',
      },
    ],
    otherRequirements: [],
    minClipSeconds: 15,
    maxClipSeconds: 55,
  };

  const camp2RawVideos = [
    {
      id: `vid_${camp2Id}_1`,
      campaignId: camp2Id,
      platform: 'YouTube Shorts' as const,
      authorHandle: '@FoltynClipsHD',
      videoUrl: 'https://www.youtube.com/shorts/3JZ_D3ELwOQ',
      caption: 'Foltyn reacts to hidden GTA 6 map details you missed!',
      hashtags: ['#GTA6', '#Foltyn'],
      publishedAt: '2026-11-24T12:00:00Z',
      views: 492000,
      likes: 38100,
      comments: 890,
    },
    {
      id: `vid_${camp2Id}_2`,
      campaignId: camp2Id,
      platform: 'TikTok' as const,
      authorHandle: '@gta6insiderclips',
      videoUrl: 'https://www.tiktok.com/@gta6insiderclips/video/743955443322',
      caption: 'Foltyn breaks down the Vice City leak frame by frame',
      hashtags: ['#GTA6'],
      publishedAt: '2026-11-26T15:20:00Z',
      views: 318400,
      likes: 24900,
      comments: 540,
    },
    {
      id: `vid_${camp2Id}_3`,
      campaignId: camp2Id,
      platform: 'Instagram Reels' as const,
      authorHandle: '@gamingcliphub',
      videoUrl: 'https://www.instagram.com/reel/DD12AbCdEf/',
      caption: 'Foltyn losing his mind over GTA 6 physics engine',
      hashtags: ['#gaming'],
      publishedAt: '2026-11-27T19:45:00Z',
      views: 194000,
      likes: 12700,
      comments: 210,
    },
  ];

  const camp2Verified = verifyAndRankVideos(camp2RawVideos, camp2Rules, '2026-11-15', true);

  const camp2: Campaign = {
    id: camp2Id,
    userId,
    crCampaignId: 'gta-6-x-foltyn',
    url: 'https://contentrewards.com/c/campaigns/gta-6-x-foltyn',
    title: 'GTA 6 x Foltyn Creator Clips',
    summary:
      'Hashtag-less gaming discovery campaign featuring Foltyn GTA 6 reactions and commentary. AI captions, hooks, and Crayo remixes permitted.',
    status: 'done',
    startDate: '2026-11-15',
    startDateIsApprox: true,
    materialsLocked: false,
    diagnostics: [
      'No mandatory hashtags declared — automatically built keyword queries ("Foltyn GTA 6", "Foltyn")',
      'Evaluated 3 platforms ranked by descending views',
    ],
    rules: camp2Rules,
    materials: [
      {
        id: 'mat_foltyn_yt',
        type: 'Example Channel',
        label: '@FoltynClipsHD (YouTube)',
        url: 'https://www.youtube.com/@FoltynClipsHD',
        source: 'Campaign page',
      },
      {
        id: 'mat_foltyn_dropbox',
        type: 'Video',
        label: 'Dropbox B-Roll & Stream VoDs',
        url: 'https://www.dropbox.com/sh/foltyngta6/vods',
        source: 'Campaign page',
      },
    ],
    platformStats: camp2Verified.platformStats,
    videos: camp2Verified.videos,
    kpis: camp2Verified.kpis,
    updatedAt: now,
  };

  db.campaigns.push(camp1, camp2);

  appendActivity(db, {
    userId,
    type: 'video_scan',
    title: 'Workspace Initialized with Reference Campaigns',
    detail: 'Loaded Tom Segura — Preposterous and GTA 6 x Foltyn campaign briefs for immediate auditing.',
    creditsDelta: 0,
  });
}
