import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import type { AdminOverview, RemixJob } from '../../shared/types';
import { normalizeApifyActorId } from '../../shared/engine';
import {
  appendActivity,
  getDbSnapshot,
  mutateDb,
  toPublicUser,
  UPLOADS_DIR,
} from '../db';
import { decryptSecret, encryptSecret, maskSecret } from '../vault';
import { type AuthedRequest, requireAdmin, requireAuth } from '../middleware/auth';
import { verifyContentRewardsSession } from '../services/contentRewards';
import { syncInFlightCrayoExportsForUser } from '../services/crayo';
import {
  buildCompliantCaption,
  resolveVideoMp4Pipeline,
  scheduleCrayoJobExecution,
} from '../services/mediaResolver';

export const remixRouter = Router();
export const adminRouter = Router();
export const uploadsRouter = Router();

const mp4Upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
    filename: (_req, file, cb) => {
      const safeExt = path.extname(file.originalname).toLowerCase() === '.mov' ? '.mov' : '.mp4';
      cb(null, `clip_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${safeExt}`);
    },
  }),
  limits: { fileSize: 120 * 1024 * 1024 },
});

// Safe path-confined upload serving
uploadsRouter.get('/:filename', (req, res) => {
  const rawName = path.basename(req.params.filename);
  const resolved = path.resolve(UPLOADS_DIR, rawName);
  if (!resolved.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(resolved)) {
    res.status(404).json({ error: 'Uploaded clip not found.' });
    return;
  }
  res.sendFile(resolved);
});

remixRouter.use(requireAuth);

remixRouter.get('/jobs', async (req: AuthedRequest, res) => {
  await syncInFlightCrayoExportsForUser(req.user!);
  const db = getDbSnapshot();
  const jobs = db.remixJobs
    .filter((j) => j.userId === req.user!.id)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  res.json({ jobs });
});

remixRouter.post('/resolve-mp4', async (req: AuthedRequest, res) => {
  const { sourceVideoUrl, directMp4Url } = req.body as {
    sourceVideoUrl?: string;
    directMp4Url?: string;
  };

  if (!sourceVideoUrl && !directMp4Url) {
    res.status(400).json({ error: 'sourceVideoUrl is required.' });
    return;
  }

  const db = getDbSnapshot();
  const resolution = await resolveVideoMp4Pipeline({
    sourceVideoUrl: sourceVideoUrl || directMp4Url || '',
    directMp4Url,
    systemConfig: db.systemConfig,
  });

  res.json(resolution);
});

remixRouter.post(
  '/upload-mp4',
  mp4Upload.single('file'),
  (req: AuthedRequest, res) => {
    if (!req.file) {
      res.status(400).json({ error: 'Attach a valid .mp4 or .mov video file.' });
      return;
    }
    const url = `/api/uploads/${req.file.filename}`;
    res.status(201).json({
      mp4Url: url,
      fileName: req.file.originalname,
      sizeBytes: req.file.size,
    });
  }
);

remixRouter.post('/start', async (req: AuthedRequest, res) => {
  const {
    campaignId,
    sourceVideoUrl,
    directMp4Url,
    customHook,
    aspectRatio,
    captionStyle,
  } = req.body as {
    campaignId?: string;
    sourceVideoUrl?: string;
    directMp4Url?: string;
    customHook?: string;
    aspectRatio?: '9:16' | '1:1' | '16:9';
    captionStyle?: 'bold_hormozi' | 'clean_minimal' | 'neon_pop';
  };

  if (!campaignId) {
    res.status(400).json({ error: 'campaignId is required.' });
    return;
  }

  const snap = getDbSnapshot();
  const campaign = snap.campaigns.find(
    (c) => c.id === campaignId && (c.userId === req.user!.id || req.user!.is_admin)
  );
  if (!campaign) {
    res.status(404).json({ error: 'Campaign not found.' });
    return;
  }

  // CRITICAL: Role-based AI-ban enforcement
  if (campaign.rules.aiBanned && !req.user!.is_admin) {
    res.status(403).json({
      error: 'Blocked: Campaign requires original creator footage (0 credits spent)',
    });
    return;
  }

  if (req.user!.credits < 1) {
    res.status(402).json({
      error: 'Insufficient credits. Ask an admin to top up your credits before remixing.',
    });
    return;
  }

  // Execute 4-step .mp4 resolver BEFORE deducting credits
  const resolved = await resolveVideoMp4Pipeline({
    sourceVideoUrl: sourceVideoUrl || directMp4Url || '',
    directMp4Url,
    systemConfig: snap.systemConfig,
  });

  if (!resolved.resolved || !resolved.mp4Url) {
    res.status(422).json({
      resolved: false,
      requiresManualMp4: true,
      creditsSpent: 0,
      error: resolved.reason,
    });
    return;
  }

  const resolvedMp4Url = resolved.mp4Url;

  // Product-scoped phrase rules: use the source competitor video's caption/hashtags (when it is a
  // known campaign video) to decide which conditional required phrases belong in the caption.
  const normalizeUrl = (u: string) => u.trim().replace(/\/+$/, '');
  const sourceVideo = sourceVideoUrl
    ? campaign.videos.find((v) => normalizeUrl(v.videoUrl) === normalizeUrl(sourceVideoUrl))
    : undefined;
  const sourceContext = sourceVideo
    ? `${sourceVideo.caption} ${sourceVideo.hashtags.join(' ')}`
    : '';

  const { caption, compliant } = buildCompliantCaption(campaign, customHook, sourceContext);
  const jobId = `job_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const { job, updatedUser } = await mutateDb((db) => {
    const user = db.users.find((u) => u.id === req.user!.id);
    if (!user) throw new Error('User not found.');
    if (user.credits < 1) throw new Error('Insufficient credits.');

    user.credits -= 1;

    const newJob: RemixJob = {
      id: jobId,
      userId: user.id,
      campaignId: campaign.id,
      campaignTitle: campaign.title,
      sourceVideoUrl: sourceVideoUrl || resolvedMp4Url,
      resolvedMp4Url,
      status: 'queued',
      progress: 10,
      generatedCaption: caption,
      captionCompliant: compliant,
      creditCharged: 1,
      createdAt: new Date().toISOString(),
    };
    db.remixJobs.unshift(newJob);

    appendActivity(db, {
      userId: user.id,
      type: 'credit_charge',
      title: 'Escrowed 1 Credit for Crayo Remix',
      detail: `Confirmed .mp4 source (${resolved.stepUsed}) for ${campaign.title}.`,
      creditsDelta: -1,
    });

    return { job: newJob, updatedUser: user };
  });

  scheduleCrayoJobExecution({
    jobId: job.id,
    user: updatedUser,
    campaignTitle: campaign.title,
    resolvedMp4Url,
    aspectRatio: aspectRatio || updatedUser.remixDefaults.aspectRatio,
    captionStyle: captionStyle || updatedUser.remixDefaults.captionStyle,
    customHook,
    generatedCaption: caption,
  });

  res.status(201).json({
    job,
    user: toPublicUser(updatedUser),
  });
});

// --- Admin Panel Routes ---
adminRouter.use(requireAuth, requireAdmin);

adminRouter.get('/overview', (_req, res) => {
  const db = getDbSnapshot();
  const yt = decryptSecret(db.systemConfig.youtubeApiKeyEncrypted);
  const apify = decryptSecret(db.systemConfig.apifyApiTokenEncrypted);
  const gemini = decryptSecret(db.systemConfig.geminiApiKeyEncrypted);

  const overview: AdminOverview = {
    users: db.users.map(toPublicUser),
    systemStatus: {
      hasYoutubeKey: Boolean(yt || process.env.YOUTUBE_API_KEY),
      youtubeKeyMasked: yt
        ? maskSecret(yt)
        : process.env.YOUTUBE_API_KEY
        ? 'env-configured'
        : undefined,
      hasApifyToken: Boolean(apify || process.env.APIFY_API_TOKEN),
      apifyTokenMasked: apify
        ? maskSecret(apify)
        : process.env.APIFY_API_TOKEN
        ? 'env-configured'
        : undefined,
      hasGeminiKey: Boolean(gemini || (process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY')),
      geminiKeyMasked: gemini
        ? maskSecret(gemini)
        : process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
        ? 'env-configured'
        : undefined,
      apifyMp4ActorId:
        db.systemConfig.apifyMp4ActorId || 'apify~social-media-video-downloader',
      botStatus: db.systemConfig.botStatus,
      botStatusMessage: db.systemConfig.botStatusMessage,
      botCookieSummary: db.systemConfig.botCookieSummary,
      auto_join_enabled: db.systemConfig.auto_join_enabled,
      lastBotJoinAt: db.systemConfig.lastBotJoinAt,
    },
    totalCampaigns: db.campaigns.length,
    totalRemixJobs: db.remixJobs.length,
  };

  res.json(overview);
});

adminRouter.post('/users/:id/credits', async (req: AuthedRequest, res) => {
  const { delta } = req.body as { delta?: number };
  const amount = Number(delta);
  if (!Number.isInteger(amount) || Math.abs(amount) > 1000) {
    res.status(400).json({ error: 'Provide a valid integer credit adjustment.' });
    return;
  }

  try {
    const updatedUser = await mutateDb((db) => {
      const target = db.users.find((u) => u.id === req.params.id);
      if (!target) throw new Error('User not found.');
      target.credits = Math.max(0, target.credits + amount);
      appendActivity(db, {
        userId: target.id,
        type: 'admin_adjustment',
        title: `Admin Adjusted Credits (${amount >= 0 ? `+${amount}` : amount})`,
        detail: `Updated balance to ${target.credits} credits by ${req.user!.email}.`,
        creditsDelta: amount,
      });
      return target;
    });
    res.json({ user: toPublicUser(updatedUser) });
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'User not found.' });
  }
});

adminRouter.put('/integrations', async (req: AuthedRequest, res) => {
  const {
    youtubeApiKey,
    apifyApiToken,
    geminiApiKey,
    apifyMp4ActorId,
  } = req.body as {
    youtubeApiKey?: string;
    apifyApiToken?: string;
    geminiApiKey?: string;
    apifyMp4ActorId?: string;
  };

  let normalizedActorId: string | undefined;
  if (apifyMp4ActorId?.trim()) {
    try {
      normalizedActorId = normalizeApifyActorId(apifyMp4ActorId);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Invalid Apify Actor ID.',
      });
      return;
    }
  }

  await mutateDb((db) => {
    if (youtubeApiKey?.trim()) {
      db.systemConfig.youtubeApiKeyEncrypted = encryptSecret(youtubeApiKey.trim());
    }
    if (apifyApiToken?.trim()) {
      db.systemConfig.apifyApiTokenEncrypted = encryptSecret(apifyApiToken.trim());
    }
    if (geminiApiKey?.trim()) {
      db.systemConfig.geminiApiKeyEncrypted = encryptSecret(geminiApiKey.trim());
    }
    if (normalizedActorId) {
      db.systemConfig.apifyMp4ActorId = normalizedActorId;
    }
    appendActivity(db, {
      userId: req.user!.id,
      type: 'admin_adjustment',
      title: 'Updated Platform API Integrations',
      detail: 'Encrypted system integration keys updated in vault.',
      creditsDelta: 0,
    });
  });

  res.json({ ok: true });
});

adminRouter.post('/bot-session', async (req: AuthedRequest, res) => {
  const { rawCookies } = req.body as { rawCookies?: string };
  if (!rawCookies || !rawCookies.trim()) {
    res.status(400).json({ error: 'Paste Shared Bot cookies (JSON or Cookie header).' });
    return;
  }

  try {
    const verified = await verifyContentRewardsSession(rawCookies);
    await mutateDb((db) => {
      db.systemConfig.botCookiesEncrypted = encryptSecret(verified.cookieHeader);
      db.systemConfig.botCookieSummary = verified.summary;
      db.systemConfig.botStatus = verified.status;
      db.systemConfig.botStatusMessage = verified.message;
      appendActivity(db, {
        userId: req.user!.id,
        type: 'auto_join',
        title: `Shared Bot Session ${verified.status.toUpperCase()}`,
        detail: verified.message,
        creditsDelta: 0,
      });
    });

    res.json({
      botStatus: verified.status,
      botCookieSummary: verified.summary,
      botStatusMessage: verified.message,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid cookies.' });
  }
});

adminRouter.put('/bot-session/toggle', async (req: AuthedRequest, res) => {
  const { enabled } = req.body as { enabled?: boolean };
  const next = await mutateDb((db) => {
    db.systemConfig.auto_join_enabled = Boolean(enabled);
    return db.systemConfig.auto_join_enabled;
  });
  res.json({ auto_join_enabled: next });
});
