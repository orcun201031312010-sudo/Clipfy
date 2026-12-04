import { Router } from 'express';
import multer from 'multer';
import type { Campaign, PreflightCheckInput } from '../../shared/types';
import { runPreflightCheck, verifyAndRankVideos } from '../../shared/engine';
import { appendActivity, getDbSnapshot, mutateDb } from '../db';
import { analyzeFileWithGemini, generateCopilotReply } from '../gemini';
import { type AuthedRequest, requireAuth } from '../middleware/auth';
import { fetchAndParseCampaign } from '../services/contentRewards';
import {
  fetchManualVideoMetadata,
  runCompetitorDiscovery,
} from '../services/discovery';

export const campaignsRouter = Router();
export const copilotRouter = Router();
export const activitiesRouter = Router();

const uploadMemory = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 25 * 1024 * 1024 },
});

const ALLOWED_DOC_VIDEO_MIMES = new Map<string, string>([
  ['application/pdf', 'application/pdf'],
  [
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  ],
  [
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ],
  [
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  ],
  ['text/plain', 'text/plain'],
  ['video/mp4', 'video/mp4'],
  ['video/quicktime', 'video/quicktime'],
  ['video/webm', 'video/webm'],
]);

function resolveMimeType(originalName: string, incomingMime: string): string | null {
  if (ALLOWED_DOC_VIDEO_MIMES.has(incomingMime)) {
    return ALLOWED_DOC_VIDEO_MIMES.get(incomingMime)!;
  }
  const lower = originalName.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.docx'))
    return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
  if (lower.endsWith('.xlsx'))
    return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (lower.endsWith('.pptx'))
    return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  if (lower.endsWith('.txt')) return 'text/plain';
  if (lower.endsWith('.mp4')) return 'video/mp4';
  if (lower.endsWith('.mov')) return 'video/quicktime';
  if (lower.endsWith('.webm')) return 'video/webm';
  return null;
}

campaignsRouter.use(requireAuth);
copilotRouter.use(requireAuth);
activitiesRouter.use(requireAuth);

campaignsRouter.get('/', (req: AuthedRequest, res) => {
  const db = getDbSnapshot();
  const list = db.campaigns
    .filter((c) => c.userId === req.user!.id)
    .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  res.json({ campaigns: list });
});

campaignsRouter.get('/:id', (req: AuthedRequest, res) => {
  const db = getDbSnapshot();
  const campaign = db.campaigns.find(
    (c) => c.id === req.params.id && (c.userId === req.user!.id || req.user!.is_admin)
  );
  if (!campaign) {
    res.status(404).json({ error: 'Campaign not found.' });
    return;
  }
  res.json({ campaign });
});

async function executeCampaignPipeline(params: {
  userId: string;
  campaignId: string;
  rawUrl: string;
  existingCampaign?: Campaign;
}): Promise<Campaign> {
  const snapshot = getDbSnapshot();
  const user = snapshot.users.find((u) => u.id === params.userId);
  if (!user) throw new Error('User not found.');

  const scraped = await fetchAndParseCampaign({
    rawUrl: params.rawUrl,
    personalCookiesEncrypted: user.personalCrCookiesEncrypted,
    personalCrStatus: user.personalCrStatus,
    systemConfig: snapshot.systemConfig,
  });

  const discovery = await runCompetitorDiscovery({
    campaignId: params.campaignId,
    title: scraped.title,
    summary: scraped.summary,
    rules: scraped.rules,
    materials: scraped.materials,
    startDate: scraped.startDate,
    startDateIsApprox: scraped.startDateIsApprox,
    systemConfig: snapshot.systemConfig,
    existingVideos: params.existingCampaign?.videos,
  });

  const hasBlockedPlatform = discovery.platformStats.some(
    (p) => p.status === 'blocked'
  );
  const status: Campaign['status'] =
    scraped.materialsLocked || hasBlockedPlatform ? 'partial' : 'done';

  const campaignRecord: Campaign = {
    id: params.campaignId,
    userId: params.userId,
    crCampaignId: scraped.crCampaignId,
    url: scraped.normalizedUrl,
    title: scraped.title,
    summary: scraped.summary,
    status,
    startDate: scraped.startDate,
    startDateIsApprox: scraped.startDateIsApprox,
    endDate: scraped.endDate,
    materialsLocked: scraped.materialsLocked,
    diagnostics: [
      ...scraped.diagnostics,
      `Discovery queries executed: ${discovery.queriesUsed.join(', ') || 'None'}`,
    ],
    rules: scraped.rules,
    materials: scraped.materials,
    platformStats: discovery.platformStats,
    videos: discovery.videos,
    kpis: discovery.kpis,
    updatedAt: new Date().toISOString(),
  };

  await mutateDb((db) => {
    const idx = db.campaigns.findIndex((c) => c.id === campaignRecord.id);
    if (idx >= 0) {
      db.campaigns[idx] = campaignRecord;
    } else {
      db.campaigns.unshift(campaignRecord);
    }

    if (scraped.usedBotAutoJoin) {
      db.systemConfig.lastBotJoinAt = new Date().toISOString();
      appendActivity(db, {
        userId: params.userId,
        type: 'auto_join',
        title: 'Shared Bot Auto-Joined Campaign',
        detail: `Unlocked ${scraped.materials.length} reference link(s) for ${scraped.title}.`,
        creditsDelta: 0,
      });
    }

    const docsRead = scraped.materials.filter(
      (m) => m.type === 'Doc' && m.docReadStatus === 'read'
    ).length;
    if (docsRead > 0) {
      appendActivity(db, {
        userId: params.userId,
        type: 'doc_extraction',
        title: `Parsed ${docsRead} Google Doc Brief(s)`,
        detail: `Merged hashtags, bio URLs, and prohibited rules for ${scraped.title}.`,
        creditsDelta: 0,
      });
    }

    appendActivity(db, {
      userId: params.userId,
      type: 'video_scan',
      title: `Completed Competitor Scan (${discovery.videos.length} Videos)`,
      detail: `Analyzed ${scraped.title} across TikTok, YouTube Shorts, and Instagram Reels.`,
      creditsDelta: 0,
    });
  });

  return campaignRecord;
}

campaignsRouter.post('/analyze', async (req: AuthedRequest, res) => {
  const { url } = req.body as { url?: string };
  if (!url || !url.trim()) {
    res.status(400).json({ error: 'Campaign URL is required.' });
    return;
  }

  try {
    const campaignId = `camp_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const campaign = await executeCampaignPipeline({
      userId: req.user!.id,
      campaignId,
      rawUrl: url,
    });
    res.status(201).json({ campaign });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to analyze campaign URL.',
    });
  }
});

campaignsRouter.post('/:id/rerun', async (req: AuthedRequest, res) => {
  const db = getDbSnapshot();
  const existing = db.campaigns.find(
    (c) => c.id === req.params.id && c.userId === req.user!.id
  );
  if (!existing) {
    res.status(404).json({ error: 'Campaign not found.' });
    return;
  }

  try {
    const campaign = await executeCampaignPipeline({
      userId: req.user!.id,
      campaignId: existing.id,
      rawUrl: existing.url,
      existingCampaign: existing,
    });
    res.json({ campaign });
  } catch (err) {
    res.status(400).json({
      error: err instanceof Error ? err.message : 'Failed to re-run campaign audit.',
    });
  }
});

campaignsRouter.post('/:id/reverify', async (req: AuthedRequest, res) => {
  try {
    const updated = await mutateDb((db) => {
      const c = db.campaigns.find(
        (item) => item.id === req.params.id && item.userId === req.user!.id
      );
      if (!c) throw new Error('Campaign not found.');

      const raw = c.videos.map(
        ({ engagementRate: _e, verificationTier: _t, matchExplanation: _m, ...rest }) =>
          rest
      );
      const verified = verifyAndRankVideos(
        raw,
        c.rules,
        c.startDate,
        c.startDateIsApprox,
        { title: c.title, summary: c.summary }
      );
      c.videos = verified.videos;
      c.platformStats = verified.platformStats.map((s) => {
        const prev = c.platformStats.find((p) => p.platform === s.platform);
        if (s.foundCount === 0 && prev && prev.status !== 'done') {
          return { ...s, status: prev.status, errorMessage: prev.errorMessage };
        }
        return s;
      });
      c.kpis = verified.kpis;
      c.updatedAt = new Date().toISOString();

      appendActivity(db, {
        userId: req.user!.id,
        type: 'video_scan',
        title: 'Re-verified Stored Videos (0 Credits)',
        detail: `Re-applied current brief rules across ${c.videos.length} stored video(s).`,
        creditsDelta: 0,
      });

      return c;
    });

    res.json({ campaign: updated });
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Not found.' });
  }
});

campaignsRouter.post('/:id/add-video', async (req: AuthedRequest, res) => {
  const { videoUrl } = req.body as { videoUrl?: string };
  if (!videoUrl || !videoUrl.trim()) {
    res.status(400).json({ error: 'Video URL is required.' });
    return;
  }

  let parsedUrl: URL;
  try {
    parsedUrl = new URL(videoUrl.trim());
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      throw new Error('Invalid protocol');
    }
  } catch {
    res.status(400).json({ error: 'Enter a valid http/https TikTok, YouTube Shorts, or Instagram Reel URL.' });
    return;
  }

  try {
    const manualRaw = await fetchManualVideoMetadata(
      parsedUrl.toString(),
      String(req.params.id)
    );

    const updated = await mutateDb((db) => {
      const c = db.campaigns.find(
        (item) => item.id === req.params.id && item.userId === req.user!.id
      );
      if (!c) throw new Error('Campaign not found.');

      const existingRaw = c.videos.map(
        ({ engagementRate: _e, verificationTier: _t, matchExplanation: _m, ...rest }) =>
          rest
      );
      const verified = verifyAndRankVideos(
        [manualRaw, ...existingRaw],
        c.rules,
        c.startDate,
        c.startDateIsApprox,
        { title: c.title, summary: c.summary }
      );
      c.videos = verified.videos;
      c.platformStats = verified.platformStats;
      c.kpis = verified.kpis;
      c.updatedAt = new Date().toISOString();

      appendActivity(db, {
        userId: req.user!.id,
        type: 'video_scan',
        title: 'Added Manual Competitor Video (0 Credits)',
        detail: `Checked oEmbed metadata and verified ${manualRaw.videoUrl}.`,
        creditsDelta: 0,
      });

      return c;
    });

    res.json({ campaign: updated });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Unable to add video.' });
  }
});

campaignsRouter.post('/:id/preflight-check', (req: AuthedRequest, res) => {
  const db = getDbSnapshot();
  const campaign = db.campaigns.find(
    (c) => c.id === req.params.id && (c.userId === req.user!.id || req.user!.is_admin)
  );
  if (!campaign) {
    res.status(404).json({ error: 'Campaign not found.' });
    return;
  }

  const body = req.body as Partial<PreflightCheckInput>;
  const result = runPreflightCheck(campaign, {
    draftCaption: body.draftCaption || '',
    bioUrl: body.bioUrl || '',
    clipDurationSeconds: Number(body.clipDurationSeconds || 0),
    usesOriginalFootageOnly: Boolean(body.usesOriginalFootageOnly),
  });

  res.json({ result });
});

// --- Gemini AI Copilot & Multimodal Doc/Video File Analyzer ---
copilotRouter.post('/chat', async (req: AuthedRequest, res) => {
  const { campaignId, message, history, highThinking } = req.body as {
    campaignId?: string;
    message?: string;
    history?: { role: 'user' | 'assistant'; text: string }[];
    highThinking?: boolean;
  };

  if (!message || !message.trim()) {
    res.status(400).json({ error: 'Prompt message cannot be empty.' });
    return;
  }

  const db = getDbSnapshot();
  const campaign = campaignId
    ? db.campaigns.find((c) => c.id === campaignId && c.userId === req.user!.id) || null
    : null;

  try {
    const out = await generateCopilotReply({
      campaign,
      message: message.trim(),
      history: Array.isArray(history) ? history : [],
      highThinking: Boolean(highThinking),
    });
    res.json(out);
  } catch (err) {
    res.status(502).json({
      error:
        err instanceof Error
          ? err.message
          : 'Gemini Copilot request failed. Verify GEMINI_API_KEY in Secrets or Admin Integrations.',
    });
  }
});

copilotRouter.post(
  '/analyze-file',
  uploadMemory.single('file'),
  async (req: AuthedRequest, res) => {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: 'Attach a PDF, Word, Excel, PowerPoint, or Video file.' });
      return;
    }

    const resolvedMime = resolveMimeType(file.originalname, file.mimetype);
    if (!resolvedMime) {
      res.status(400).json({
        error:
          'Unsupported file format. Supported formats: .pdf, .docx, .xlsx, .pptx, .txt, .mp4, .mov, .webm',
      });
      return;
    }

    const campaignId = req.body?.campaignId as string | undefined;
    const prompt = (req.body?.prompt as string | undefined) || '';

    const db = getDbSnapshot();
    const campaign = campaignId
      ? db.campaigns.find((c) => c.id === campaignId && c.userId === req.user!.id) || null
      : null;

    try {
      const result = await analyzeFileWithGemini({
        buffer: file.buffer,
        mimeType: resolvedMime,
        fileName: file.originalname,
        prompt,
        campaign,
      });

      await mutateDb((mDb) => {
        appendActivity(mDb, {
          userId: req.user!.id,
          type: 'gemini_analysis',
          title: `Gemini File Analysis: ${file.originalname}`,
          detail: `Analyzed ${resolvedMime} using ${result.modelUsed} with High Thinking.`,
          creditsDelta: 0,
        });
      });

      res.json(result);
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? err.message
            : 'Gemini multimodal analysis failed.',
      });
    }
  }
);

activitiesRouter.get('/', (req: AuthedRequest, res) => {
  const db = getDbSnapshot();
  const list = db.activities
    .filter((a) => a.userId === req.user!.id)
    .slice(0, 80);
  res.json({ activities: list });
});
