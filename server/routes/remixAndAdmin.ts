import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import type { AdminOverview, BotSessionEntry, RemixJob } from '../../shared/types';
import {
  calculateCampaignOpportunityScore,
  normalizeApifyActorId,
} from '../../shared/engine';
import {
  appendActivity,
  appendCreditLedger,
  getDbSnapshot,
  mutateDb,
  toPublicBotSession,
  toPublicUser,
  UPLOADS_DIR,
} from '../db';
import { decryptSecret, encryptSecret, maskSecret } from '../vault';
import {
  type AuthedRequest,
  requireAdmin,
  requireAuth,
  requireModeratorOrAdmin,
} from '../middleware/auth';
import { generateHooksWithGemini } from '../gemini';
import {
  checkBotSessionHealth,
  verifyContentRewardsSession,
} from '../services/contentRewards';
import { syncInFlightCrayoExportsForUser } from '../services/crayo';
import {
  buildCompliantCaption,
  resolveVideoMp4Pipeline,
  scheduleCrayoJobExecution,
} from '../services/mediaResolver';
import { buildDeduplicatedRadarList } from './campaignsAndCopilot';

export const remixRouter = Router();
export const adminRouter = Router();
export const uploadsRouter = Router();

const mp4Upload = multer({
  storage: multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
    filename: (_req, file, cb) => {
      const safeExt =
        path.extname(file.originalname).toLowerCase() === '.mov'
          ? '.mov'
          : '.mp4';
      cb(
        null,
        `clip_${Date.now()}_${Math.random().toString(36).slice(2, 8)}${safeExt}`
      );
    },
  }),
  limits: { fileSize: 120 * 1024 * 1024 },
});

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

remixRouter.post('/generate-hooks', async (req: AuthedRequest, res) => {
  const {
    campaignId,
    sourceVideoUrl,
    customHook,
    hookCount,
    targetLanguage,
  } = req.body as {
    campaignId?: string;
    sourceVideoUrl?: string;
    customHook?: string;
    hookCount?: number;
    targetLanguage?: string;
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

  const normalizeUrl = (u: string) => u.trim().replace(/\/+$/, '');
  const sourceVideo = sourceVideoUrl
    ? campaign.videos.find(
        (v) => normalizeUrl(v.videoUrl) === normalizeUrl(sourceVideoUrl)
      )
    : undefined;
  const sourceContext = sourceVideo
    ? `${sourceVideo.caption} ${sourceVideo.hashtags.join(' ')}`
    : '';

  const count: 1 | 3 = hookCount === 3 ? 3 : 1;
  const result = await generateHooksWithGemini({
    campaign,
    sourceContext,
    customHook,
    targetLanguage,
    hookCount: count,
  });

  if (result.usedGemini) {
    await mutateDb((db) => {
      if (!db.systemConfig.telemetry) {
        db.systemConfig.telemetry = { geminiCalls: 0, crayoJobs: 0, cacheHits: 0 };
      }
      db.systemConfig.telemetry.geminiCalls += 1;
    });
  }

  res.json(result);
});

remixRouter.post('/start', async (req: AuthedRequest, res) => {
  const {
    campaignId,
    sourceVideoUrl,
    directMp4Url,
    customHook,
    aspectRatio,
    captionStyle,
    hookTone,
    targetLanguage,
  } = req.body as {
    campaignId?: string;
    sourceVideoUrl?: string;
    directMp4Url?: string;
    customHook?: string;
    aspectRatio?: '9:16' | '1:1' | '16:9';
    captionStyle?: 'bold_hormozi' | 'clean_minimal' | 'neon_pop';
    hookTone?: string;
    targetLanguage?: string;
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

  // CRITICAL: Role-based AI-ban enforcement (Admin override preserved)
  if (campaign.rules.aiBanned && !req.user!.is_admin) {
    res.status(403).json({
      error: 'Blocked: Campaign requires original creator footage (0 credits spent)',
    });
    return;
  }

  if (req.user!.credits < 1) {
    res.status(402).json({
      error:
        'Insufficient credits. Ask an admin to top up your credits before remixing.',
    });
    return;
  }

  // Execute .mp4 resolver BEFORE deducting credits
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

  const normalizeUrl = (u: string) => u.trim().replace(/\/+$/, '');
  const sourceVideo = sourceVideoUrl
    ? campaign.videos.find(
        (v) => normalizeUrl(v.videoUrl) === normalizeUrl(sourceVideoUrl)
      )
    : undefined;
  const sourceContext = sourceVideo
    ? `${sourceVideo.caption} ${sourceVideo.hashtags.join(' ')}`
    : '';

  const effectiveCampaign =
    campaign.adminOverrideHashtags && campaign.adminOverrideHashtags.length > 0
      ? {
          ...campaign,
          rules: {
            ...campaign.rules,
            mandatoryHashtags: campaign.adminOverrideHashtags,
          },
        }
      : campaign;

  const { caption, compliant } = buildCompliantCaption(
    effectiveCampaign,
    customHook,
    sourceContext
  );
  const jobId = `job_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;

  const { job, updatedUser } = await mutateDb((db) => {
    const user = db.users.find((u) => u.id === req.user!.id);
    if (!user) throw new Error('User not found.');
    if (user.credits < 1) throw new Error('Insufficient credits.');

    user.credits -= 1;
    user.totalSpentCredits = (user.totalSpentCredits ?? 0) + 1;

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
      hookTone,
      targetLanguage,
      createdAt: new Date().toISOString(),
    };
    db.remixJobs.unshift(newJob);

    if (!db.systemConfig.telemetry) {
      db.systemConfig.telemetry = { geminiCalls: 0, crayoJobs: 0, cacheHits: 0 };
    }
    db.systemConfig.telemetry.crayoJobs += 1;

    appendActivity(db, {
      userId: user.id,
      type: 'credit_charge',
      title: 'Escrowed 1 Credit for Crayo Remix',
      detail: `Confirmed .mp4 source (${resolved.stepUsed}) for ${campaign.title}.`,
      creditsDelta: -1,
    });
    appendCreditLedger(db, {
      userId: user.id,
      delta: -1,
      reason: `Crayo Remix queued for ${campaign.title}`,
      campaignId: campaign.id,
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

remixRouter.post('/batch-start', async (req: AuthedRequest, res) => {
  const {
    campaignId,
    sourceVideoUrl,
    directMp4Url,
    hooks,
    aspectRatio,
    captionStyle,
    targetLanguage,
  } = req.body as {
    campaignId?: string;
    sourceVideoUrl?: string;
    directMp4Url?: string;
    hooks?: { hookText?: string; tone?: string }[];
    aspectRatio?: '9:16' | '1:1' | '16:9';
    captionStyle?: 'bold_hormozi' | 'clean_minimal' | 'neon_pop';
    targetLanguage?: string;
  };

  if (!campaignId) {
    res.status(400).json({ error: 'campaignId is required.' });
    return;
  }

  const validHooks = Array.isArray(hooks)
    ? hooks
        .map((h) => ({
          hookText: String(h?.hookText || '').trim(),
          tone: String(h?.tone || 'curiosity').trim(),
        }))
        .filter((h) => h.hookText.length > 0)
        .slice(0, 3)
    : [];

  if (validHooks.length === 0) {
    res.status(400).json({ error: 'Provide at least 1 hook variation to launch batch remix.' });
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

  if (campaign.rules.aiBanned && !req.user!.is_admin) {
    res.status(403).json({
      error: 'Blocked: Campaign requires original creator footage (0 credits spent)',
    });
    return;
  }

  const totalCost = validHooks.length;
  if (req.user!.credits < totalCost) {
    res.status(402).json({
      error: `Insufficient credits for ${totalCost}-clip batch remix (need ${totalCost}, have ${req.user!.credits}).`,
    });
    return;
  }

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
  const normalizeUrl = (u: string) => u.trim().replace(/\/+$/, '');
  const sourceVideo = sourceVideoUrl
    ? campaign.videos.find(
        (v) => normalizeUrl(v.videoUrl) === normalizeUrl(sourceVideoUrl)
      )
    : undefined;
  const sourceContext = sourceVideo
    ? `${sourceVideo.caption} ${sourceVideo.hashtags.join(' ')}`
    : '';

  const effectiveCampaign =
    campaign.adminOverrideHashtags && campaign.adminOverrideHashtags.length > 0
      ? {
          ...campaign,
          rules: {
            ...campaign.rules,
            mandatoryHashtags: campaign.adminOverrideHashtags,
          },
        }
      : campaign;

  const { jobs, updatedUser } = await mutateDb((db) => {
    const user = db.users.find((u) => u.id === req.user!.id);
    if (!user) throw new Error('User not found.');
    if (user.credits < totalCost) throw new Error('Insufficient credits.');

    user.credits -= totalCost;
    user.totalSpentCredits = (user.totalSpentCredits ?? 0) + totalCost;

    const createdJobs: RemixJob[] = validHooks.map((item, idx) => {
      const { caption, compliant } = buildCompliantCaption(
        effectiveCampaign,
        item.hookText,
        sourceContext
      );
      const job: RemixJob = {
        id: `job_${Date.now()}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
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
        hookTone: item.tone,
        targetLanguage,
        createdAt: new Date().toISOString(),
      };
      return job;
    });

    db.remixJobs.unshift(...createdJobs);

    if (!db.systemConfig.telemetry) {
      db.systemConfig.telemetry = { geminiCalls: 0, crayoJobs: 0, cacheHits: 0 };
    }
    db.systemConfig.telemetry.crayoJobs += createdJobs.length;

    appendActivity(db, {
      userId: user.id,
      type: 'credit_charge',
      title: `Batch 3-Hook A/B Remix (${totalCost} Credits)`,
      detail: `Queued ${createdJobs.length} Crayo jobs in parallel (${resolved.stepUsed}) for ${campaign.title}.`,
      creditsDelta: -totalCost,
    });
    appendCreditLedger(db, {
      userId: user.id,
      delta: -totalCost,
      reason: `Batch A/B Remix (${createdJobs.length} variations) for ${campaign.title}`,
      campaignId: campaign.id,
    });

    return { jobs: createdJobs, updatedUser: user };
  });

  // Schedule all batch jobs in parallel
  for (let i = 0; i < jobs.length; i++) {
    const job = jobs[i];
    const hook = validHooks[i];
    scheduleCrayoJobExecution({
      jobId: job.id,
      user: updatedUser,
      campaignTitle: `${campaign.title} (${hook.tone})`,
      resolvedMp4Url,
      aspectRatio: aspectRatio || updatedUser.remixDefaults.aspectRatio,
      captionStyle: captionStyle || updatedUser.remixDefaults.captionStyle,
      customHook: hook.hookText,
      generatedCaption: job.generatedCaption,
    });
  }

  res.status(201).json({
    jobs,
    user: toPublicUser(updatedUser),
  });
});

// --- Admin Panel Routes ---
adminRouter.use(requireAuth);

function buildUsersWithStats(db: ReturnType<typeof getDbSnapshot>) {
  const counts = new Map<string, number>();
  for (const job of db.remixJobs) {
    counts.set(job.userId, (counts.get(job.userId) || 0) + 1);
  }
  return db.users.map((u) => ({
    ...toPublicUser(u),
    remixedCount: counts.get(u.id) || 0,
  }));
}

function buildAdminSystemStatus(db: ReturnType<typeof getDbSnapshot>) {
  const yt = decryptSecret(db.systemConfig.youtubeApiKeyEncrypted);
  const apify = decryptSecret(db.systemConfig.apifyApiTokenEncrypted);
  const gemini = decryptSecret(db.systemConfig.geminiApiKeyEncrypted);

  return {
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
    hasGeminiKey: Boolean(
      gemini ||
        (process.env.GEMINI_API_KEY &&
          process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY')
    ),
    geminiKeyMasked: gemini
      ? maskSecret(gemini)
      : process.env.GEMINI_API_KEY &&
        process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY'
      ? 'env-configured'
      : undefined,
    apifyMp4ActorId:
      db.systemConfig.apifyMp4ActorId || 'apify~social-media-video-downloader',
    botStatus: db.systemConfig.botStatus,
    botStatusMessage: db.systemConfig.botStatusMessage,
    botCookieSummary: db.systemConfig.botCookieSummary,
    auto_join_enabled: db.systemConfig.auto_join_enabled,
    lastBotJoinAt: db.systemConfig.lastBotJoinAt,
    researchCooldownSeconds: db.systemConfig.researchCooldownSeconds ?? 15,
    telemetry: db.systemConfig.telemetry || {
      geminiCalls: 0,
      crayoJobs: 0,
      cacheHits: 0,
    },
  };
}

adminRouter.get('/overview', requireModeratorOrAdmin, (_req, res) => {
  const db = getDbSnapshot();
  const overview: AdminOverview = {
    users: buildUsersWithStats(db),
    systemStatus: buildAdminSystemStatus(db),
    botPool: (db.systemConfig.botPool || []).map(toPublicBotSession),
    cachedCampaigns: buildDeduplicatedRadarList(db),
    totalCampaigns: db.campaigns.length,
    totalRemixJobs: db.remixJobs.length,
  };
  res.json(overview);
});

adminRouter.get('/users', requireAdmin, (_req, res) => {
  const db = getDbSnapshot();
  res.json({ users: buildUsersWithStats(db) });
});

async function handleCreditAdjustment(req: AuthedRequest, res: import('express').Response) {
  const body = req.body as {
    delta?: number;
    creditsDelta?: number;
    note?: string;
    reason?: string;
  };
  const amount = Number(body.delta ?? body.creditsDelta);
  const note = String(body.note ?? body.reason ?? '').trim();

  if (!Number.isInteger(amount) || Math.abs(amount) > 10000) {
    res
      .status(400)
      .json({ error: 'Provide a valid integer credit adjustment (-10000 to +10000).' });
    return;
  }

  try {
    const updatedUser = await mutateDb((db) => {
      const target = db.users.find((u) => u.id === req.params.id);
      if (!target) throw new Error('User not found.');
      target.credits = Math.max(0, target.credits + amount);
      const reasonText =
        note || `Admin adjustment (${amount >= 0 ? `+${amount}` : amount}) by ${req.user!.email}`;

      appendActivity(db, {
        userId: target.id,
        type: 'admin_adjustment',
        title: `Admin Adjusted Credits (${amount >= 0 ? `+${amount}` : amount})`,
        detail: `${reasonText} · New balance: ${target.credits} credits.`,
        creditsDelta: amount,
      });
      appendCreditLedger(db, {
        userId: target.id,
        delta: amount,
        reason: reasonText,
      });
      return target;
    });
    res.json({ user: toPublicUser(updatedUser) });
  } catch (err) {
    res
      .status(404)
      .json({ error: err instanceof Error ? err.message : 'User not found.' });
  }
}

adminRouter.post('/users/:id/credits', requireAdmin, handleCreditAdjustment);
adminRouter.patch('/users/:id/credits', requireAdmin, handleCreditAdjustment);

adminRouter.patch('/users/:id/role', requireAdmin, async (req: AuthedRequest, res) => {
  const { is_admin, isModerator } = req.body as {
    is_admin?: boolean;
    isModerator?: boolean;
  };
  if (typeof is_admin !== 'boolean' && typeof isModerator !== 'boolean') {
    res.status(400).json({ error: 'Provide is_admin or isModerator boolean.' });
    return;
  }

  try {
    const updatedUser = await mutateDb((db) => {
      const target = db.users.find((u) => u.id === req.params.id);
      if (!target) throw new Error('User not found.');

      if (typeof is_admin === 'boolean' && !is_admin && target.is_admin) {
        const remainingAdmins = db.users.filter(
          (u) => u.id !== target.id && u.is_admin
        ).length;
        if (remainingAdmins === 0) {
          throw new Error('Cannot remove Admin role from the last workspace administrator.');
        }
      }

      if (typeof is_admin === 'boolean') target.is_admin = is_admin;
      if (typeof isModerator === 'boolean') target.isModerator = isModerator;

      appendActivity(db, {
        userId: target.id,
        type: 'admin_adjustment',
        title: 'Updated Account Role',
        detail: `Role updated to ${
          target.is_admin
            ? 'Admin'
            : target.isModerator
            ? 'Moderator'
            : 'Creator'
        } by ${req.user!.email}.`,
        creditsDelta: 0,
      });
      return target;
    });

    res.json({ user: toPublicUser(updatedUser) });
  } catch (err) {
    res
      .status(400)
      .json({ error: err instanceof Error ? err.message : 'Unable to update role.' });
  }
});

adminRouter.put('/integrations', requireAdmin, async (req: AuthedRequest, res) => {
  const {
    youtubeApiKey,
    apifyApiToken,
    geminiApiKey,
    apifyMp4ActorId,
    researchCooldownSeconds,
  } = req.body as {
    youtubeApiKey?: string;
    apifyApiToken?: string;
    geminiApiKey?: string;
    apifyMp4ActorId?: string;
    researchCooldownSeconds?: number;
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
      db.systemConfig.youtubeApiKeyEncrypted = encryptSecret(
        youtubeApiKey.trim()
      );
    }
    if (apifyApiToken?.trim()) {
      db.systemConfig.apifyApiTokenEncrypted = encryptSecret(
        apifyApiToken.trim()
      );
    }
    if (geminiApiKey?.trim()) {
      db.systemConfig.geminiApiKeyEncrypted = encryptSecret(geminiApiKey.trim());
    }
    if (normalizedActorId) {
      db.systemConfig.apifyMp4ActorId = normalizedActorId;
    }
    if (
      typeof researchCooldownSeconds === 'number' &&
      Number.isFinite(researchCooldownSeconds)
    ) {
      db.systemConfig.researchCooldownSeconds = Math.max(
        0,
        Math.min(300, Math.round(researchCooldownSeconds))
      );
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

adminRouter.put('/cooldown', requireAdmin, async (req: AuthedRequest, res) => {
  const { researchCooldownSeconds } = req.body as {
    researchCooldownSeconds?: number;
  };
  const seconds = Number(researchCooldownSeconds);
  if (!Number.isFinite(seconds) || seconds < 0 || seconds > 300) {
    res
      .status(400)
      .json({ error: 'Cooldown must be between 0 and 300 seconds.' });
    return;
  }
  const saved = await mutateDb((db) => {
    db.systemConfig.researchCooldownSeconds = Math.round(seconds);
    return db.systemConfig.researchCooldownSeconds;
  });
  res.json({ researchCooldownSeconds: saved });
});

// Multi-Bot Pool Management + Legacy /bot-session compatibility
adminRouter.post('/bots', requireAdmin, async (req: AuthedRequest, res) => {
  const { label, rawCookies } = req.body as {
    label?: string;
    rawCookies?: string;
  };
  if (!rawCookies || !rawCookies.trim()) {
    res
      .status(400)
      .json({ error: 'Paste bot account cookies (JSON or Cookie header).' });
    return;
  }

  try {
    const verified = await verifyContentRewardsSession(rawCookies);
    const botStatus: BotSessionEntry['status'] =
      verified.status === 'active' ? 'active' : 'expired';

    const result = await mutateDb((db) => {
      if (!Array.isArray(db.systemConfig.botPool)) {
        db.systemConfig.botPool = [];
      }
      const entry: BotSessionEntry = {
        id: `bot_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        label:
          (label || '').trim() || `Shared Bot #${db.systemConfig.botPool.length + 1}`,
        cookiesEncrypted: encryptSecret(verified.cookieHeader),
        cookieSummary: verified.summary,
        status: botStatus,
        lastCheckedAt: new Date().toISOString(),
        lastError: botStatus === 'active' ? undefined : verified.message,
        successCount: 0,
      };
      db.systemConfig.botPool.push(entry);

      const primary =
        db.systemConfig.botPool.find((b) => b.status === 'active') ||
        db.systemConfig.botPool[0];
      if (primary) {
        db.systemConfig.botCookiesEncrypted = primary.cookiesEncrypted;
        db.systemConfig.botCookieSummary = primary.cookieSummary;
        db.systemConfig.botStatus = primary.status === 'active' ? 'active' : 'expired';
        db.systemConfig.botStatusMessage = verified.message;
      }

      appendActivity(db, {
        userId: req.user!.id,
        type: 'auto_join',
        title: `Added Bot "${entry.label}" (${botStatus.toUpperCase()})`,
        detail: verified.message,
        creditsDelta: 0,
      });

      return db.systemConfig.botPool.map(toPublicBotSession);
    });

    res.status(201).json({
      botPool: result,
      message: verified.message,
    });
  } catch (err) {
    res
      .status(400)
      .json({ error: err instanceof Error ? err.message : 'Invalid cookies.' });
  }
});

adminRouter.delete('/bots/:id', requireAdmin, async (req: AuthedRequest, res) => {
  const botPool = await mutateDb((db) => {
    db.systemConfig.botPool = (db.systemConfig.botPool || []).filter(
      (b) => b.id !== req.params.id
    );
    const primary =
      db.systemConfig.botPool.find((b) => b.status === 'active') ||
      db.systemConfig.botPool[0];
    if (primary) {
      db.systemConfig.botCookiesEncrypted = primary.cookiesEncrypted;
      db.systemConfig.botCookieSummary = primary.cookieSummary;
      db.systemConfig.botStatus = primary.status === 'active' ? 'active' : 'expired';
    } else {
      delete db.systemConfig.botCookiesEncrypted;
      delete db.systemConfig.botCookieSummary;
      db.systemConfig.botStatus = 'not_configured';
      db.systemConfig.botStatusMessage = undefined;
    }
    return db.systemConfig.botPool.map(toPublicBotSession);
  });
  res.json({ botPool });
});

adminRouter.post('/bots/health-check', requireAdmin, async (req: AuthedRequest, res) => {
  const snap = getDbSnapshot();
  const pool = snap.systemConfig.botPool || [];

  const results = await Promise.all(
    pool.map(async (entry) => ({
      id: entry.id,
      health: await checkBotSessionHealth(entry),
    }))
  );

  const updatedPool = await mutateDb((db) => {
    for (const r of results) {
      const target = (db.systemConfig.botPool || []).find((b) => b.id === r.id);
      if (!target) continue;
      target.status = r.health.status;
      target.lastCheckedAt = r.health.lastCheckedAt;
      target.lastError = r.health.lastError;
    }
    const primary = (db.systemConfig.botPool || []).find(
      (b) => b.status === 'active'
    );
    db.systemConfig.botStatus = primary
      ? 'active'
      : (db.systemConfig.botPool || []).length > 0
      ? 'expired'
      : 'not_configured';
    if (primary) {
      db.systemConfig.botCookiesEncrypted = primary.cookiesEncrypted;
      db.systemConfig.botCookieSummary = primary.cookieSummary;
      db.systemConfig.botStatusMessage = 'Verified active via Bot Pool health check.';
    }

    appendActivity(db, {
      userId: req.user!.id,
      type: 'auto_join',
      title: `Bot Pool Health Check (${results.length} Bots)`,
      detail: `Active bots: ${(db.systemConfig.botPool || []).filter((b) => b.status === 'active').length}/${results.length}.`,
      creditsDelta: 0,
    });

    return (db.systemConfig.botPool || []).map(toPublicBotSession);
  });

  res.json({ botPool: updatedPool, checkedCount: results.length });
});

adminRouter.post('/bot-session', requireAdmin, async (req: AuthedRequest, res) => {
  const { rawCookies } = req.body as { rawCookies?: string };
  if (!rawCookies || !rawCookies.trim()) {
    res
      .status(400)
      .json({ error: 'Paste Shared Bot cookies (JSON or Cookie header).' });
    return;
  }

  try {
    const verified = await verifyContentRewardsSession(rawCookies);
    const encrypted = encryptSecret(verified.cookieHeader);
    await mutateDb((db) => {
      db.systemConfig.botCookiesEncrypted = encrypted;
      db.systemConfig.botCookieSummary = verified.summary;
      db.systemConfig.botStatus = verified.status;
      db.systemConfig.botStatusMessage = verified.message;

      if (!Array.isArray(db.systemConfig.botPool)) {
        db.systemConfig.botPool = [];
      }
      const mappedStatus: BotSessionEntry['status'] =
        verified.status === 'active' ? 'active' : 'expired';
      if (db.systemConfig.botPool.length === 0) {
        db.systemConfig.botPool.push({
          id: 'bot_primary_1',
          label: 'Primary Shared Bot',
          cookiesEncrypted: encrypted,
          cookieSummary: verified.summary,
          status: mappedStatus,
          lastCheckedAt: new Date().toISOString(),
          lastError: mappedStatus === 'active' ? undefined : verified.message,
          successCount: 0,
        });
      } else {
        db.systemConfig.botPool[0] = {
          ...db.systemConfig.botPool[0],
          cookiesEncrypted: encrypted,
          cookieSummary: verified.summary,
          status: mappedStatus,
          lastCheckedAt: new Date().toISOString(),
          lastError: mappedStatus === 'active' ? undefined : verified.message,
        };
      }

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
    res
      .status(400)
      .json({ error: err instanceof Error ? err.message : 'Invalid cookies.' });
  }
});

adminRouter.put('/bot-session/toggle', requireAdmin, async (req: AuthedRequest, res) => {
  const { enabled } = req.body as { enabled?: boolean };
  const next = await mutateDb((db) => {
    db.systemConfig.auto_join_enabled = Boolean(enabled);
    return db.systemConfig.auto_join_enabled;
  });
  res.json({ auto_join_enabled: next });
});

adminRouter.post(
  '/campaigns/:id/override',
  requireModeratorOrAdmin,
  async (req: AuthedRequest, res) => {
    const {
      adminPinnedNote,
      adminOverrideHashtags,
      adminBudgetStatus,
      budgetRemaining,
      budgetRemainingPercent,
      cpmRate,
      maxPayoutPerClip,
    } = req.body as {
      adminPinnedNote?: string;
      adminOverrideHashtags?: string[] | string;
      adminBudgetStatus?: string;
      budgetRemaining?: number;
      budgetRemainingPercent?: number;
      cpmRate?: number;
      maxPayoutPerClip?: number;
    };

    const normalizedHashtags: string[] | undefined = Array.isArray(
      adminOverrideHashtags
    )
      ? adminOverrideHashtags
          .map((t) => String(t).trim())
          .filter(Boolean)
          .map((t) => (t.startsWith('#') ? t : `#${t}`))
      : typeof adminOverrideHashtags === 'string'
      ? adminOverrideHashtags
          .split(/[\s,]+/)
          .map((t) => t.trim())
          .filter(Boolean)
          .map((t) => (t.startsWith('#') ? t : `#${t}`))
      : undefined;

    try {
      const result = await mutateDb((db) => {
        const target = db.campaigns.find(
          (c) => c.id === req.params.id || c.crCampaignId === req.params.id
        );
        if (!target) throw new Error('Cached campaign not found.');

        const crId = target.crCampaignId;
        const matches = db.campaigns.filter(
          (c) => c.crCampaignId === crId || c.id === target.id
        );

        for (const camp of matches) {
          if (typeof adminPinnedNote === 'string') {
            camp.adminPinnedNote = adminPinnedNote.trim() || undefined;
          }
          if (normalizedHashtags !== undefined) {
            camp.adminOverrideHashtags =
              normalizedHashtags.length > 0 ? normalizedHashtags : undefined;
            if (normalizedHashtags.length > 0) {
              camp.rules.mandatoryHashtags = normalizedHashtags;
            }
          }
          if (typeof adminBudgetStatus === 'string') {
            camp.adminBudgetStatus = adminBudgetStatus.trim() || undefined;
          }
          if (typeof budgetRemaining === 'number' && Number.isFinite(budgetRemaining)) {
            camp.budgetRemaining = Math.max(0, Math.round(budgetRemaining));
          }
          if (
            typeof budgetRemainingPercent === 'number' &&
            Number.isFinite(budgetRemainingPercent)
          ) {
            camp.budgetRemainingPercent = Math.max(
              0,
              Math.min(100, Math.round(budgetRemainingPercent))
            );
          }
          if (typeof cpmRate === 'number' && Number.isFinite(cpmRate)) {
            camp.cpmRate = Math.max(0.05, Number(cpmRate.toFixed(2)));
          }
          if (
            typeof maxPayoutPerClip === 'number' &&
            Number.isFinite(maxPayoutPerClip)
          ) {
            camp.maxPayoutPerClip = Math.max(1, Math.round(maxPayoutPerClip));
          }

          camp.opportunityScore = calculateCampaignOpportunityScore({
            budgetRemaining: camp.budgetRemaining,
            budgetRemainingPercent: camp.budgetRemainingPercent,
            cpmRate: camp.cpmRate,
            viewsToBeatTop5: camp.viewsToBeatTop5 ?? camp.kpis?.viewsToBeat5th,
            aiBanned: camp.rules.aiBanned,
          });
          camp.updatedAt = new Date().toISOString();
        }

        appendActivity(db, {
          userId: req.user!.id,
          type: 'admin_adjustment',
          title: `Updated Campaign Override (${target.title})`,
          detail: `Pinned brief overrides applied across ${matches.length} workspace copy(s).`,
          creditsDelta: 0,
        });

        return {
          campaign: target,
          cachedCampaigns: buildDeduplicatedRadarList(db),
        };
      });

      res.json(result);
    } catch (err) {
      res
        .status(404)
        .json({ error: err instanceof Error ? err.message : 'Not found.' });
    }
  }
);
