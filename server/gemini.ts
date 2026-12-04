import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { Campaign, CampaignRules } from '../shared/types';
import { buildAppliesWhenKeywords } from '../shared/engine';
import { decryptSecret } from './vault';
import { getDbSnapshot } from './db';

export function getGeminiClient(): GoogleGenAI {
  const db = getDbSnapshot();
  const configuredKey = decryptSecret(db.systemConfig.geminiApiKeyEncrypted);
  const apiKey = configuredKey || process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured. Add it in Settings > Secrets or Admin Integrations.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

type ParsedPhrase = string | { text?: string; appliesWhenKeywords?: string[] };

function normalizeGeminiPhrases(
  phrases: ParsedPhrase[] | undefined,
  sourceLabel: string,
  docUrl?: string
): CampaignRules['requiredPhrases'] {
  const out: CampaignRules['requiredPhrases'] = [];
  for (const entry of phrases || []) {
    const text = (typeof entry === 'string' ? entry : entry?.text || '').trim();
    if (text.length < 3) continue;

    const rawKeywords =
      typeof entry === 'object' && entry && Array.isArray(entry.appliesWhenKeywords)
        ? entry.appliesWhenKeywords
        : [];
    // Normalize every keyword the same way the deterministic parser does ("Shark CryoGlow" -> sharkcryoglow, cryoglow)
    const keywords = Array.from(
      new Set(
        rawKeywords
          .filter((k): k is string => typeof k === 'string' && k.trim().length > 0)
          .flatMap((k) => buildAppliesWhenKeywords(k))
      )
    );

    out.push({
      text,
      source: sourceLabel,
      docUrl,
      ...(keywords.length > 0 ? { appliesWhenKeywords: keywords } : {}),
    });
  }
  return out;
}

export async function extractCampaignRulesWithGemini(
  briefText: string,
  campaignTitle: string,
  sourceLabel: string,
  docUrl?: string
): Promise<Partial<CampaignRules> | null> {
  try {
    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Analyze this contentrewards.com campaign brief for "${campaignTitle}" and extract structured compliance rules.\n\nBRIEF TEXT:\n${briefText.slice(0, 24000)}`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
        systemInstruction:
          'You are a strict campaign brief auditor for short-form video clippers. Extract only explicit rules present in the text. Never invent requirements. ' +
          'For requiredPhrases: return the exact phrase text WITHOUT surrounding quotes or guillemets and WITHOUT trailing wording such as "required in caption". ' +
          'If a required phrase applies ONLY to specific products/topics (for example a line like "Shark CryoGlow : « Certifié Dispositif Médical (CE) » obligatoire dans la légende" or "For ProductX, include ..."), ' +
          'list those product/topic names (or their hashtags) in appliesWhenKeywords. If the phrase applies to every video in the campaign, return an empty appliesWhenKeywords array. ' +
          'Never apply a product-specific phrase to sibling products listed elsewhere in the same brief.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            aiBanned: {
              type: Type.BOOLEAN,
              description: 'True if the brief explicitly bans AI video, generative AI, or requires original creator footage only.',
            },
            aiBanReasons: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            mandatoryHashtags: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            requiredPhrases: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  text: {
                    type: Type.STRING,
                    description: 'The exact required caption phrase, without quotes.',
                  },
                  appliesWhenKeywords: {
                    type: Type.ARRAY,
                    items: { type: Type.STRING },
                    description:
                      'Product/topic names or hashtags this phrase is restricted to. Empty array when it applies to all videos.',
                  },
                },
                required: ['text'],
              },
            },
            requiredBioUrls: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            contentRules: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            prohibitedContent: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            otherRequirements: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            minClipSeconds: { type: Type.INTEGER },
            maxClipSeconds: { type: Type.INTEGER },
            audienceGeoRequirement: { type: Type.STRING },
          },
          required: [
            'aiBanned',
            'aiBanReasons',
            'mandatoryHashtags',
            'requiredPhrases',
            'requiredBioUrls',
            'contentRules',
            'prohibitedContent',
          ],
        },
      },
    });

    const raw = (response.text ?? '{}').trim();
    const parsed = JSON.parse(raw) as {
      aiBanned?: boolean;
      aiBanReasons?: string[];
      mandatoryHashtags?: string[];
      requiredPhrases?: ParsedPhrase[];
      requiredBioUrls?: string[];
      contentRules?: string[];
      prohibitedContent?: string[];
      otherRequirements?: string[];
      minClipSeconds?: number;
      maxClipSeconds?: number;
      audienceGeoRequirement?: string;
    };

    return {
      aiBanned: Boolean(parsed.aiBanned),
      aiBanReasons: parsed.aiBanReasons || [],
      mandatoryHashtags: (parsed.mandatoryHashtags || []).map((t) =>
        t.startsWith('#') ? t : `#${t}`
      ),
      requiredPhrases: normalizeGeminiPhrases(parsed.requiredPhrases, sourceLabel, docUrl),
      requiredBioUrls: (parsed.requiredBioUrls || []).map((url) => ({
        url,
        source: sourceLabel,
        docUrl,
      })),
      contentRules: (parsed.contentRules || []).map((text) => ({
        text,
        source: sourceLabel,
        docUrl,
      })),
      prohibitedContent: (parsed.prohibitedContent || []).map((text) => ({
        text,
        source: sourceLabel,
        docUrl,
      })),
      otherRequirements: (parsed.otherRequirements || []).map((text) => ({
        text,
        source: sourceLabel,
        docUrl,
      })),
      minClipSeconds: parsed.minClipSeconds,
      maxClipSeconds: parsed.maxClipSeconds,
      audienceGeoRequirement: parsed.audienceGeoRequirement,
    };
  } catch (err) {
    console.warn('[Gemini brief extraction fallback]', err instanceof Error ? err.message : err);
    return null;
  }
}

async function callWithRetry<T>(
  fn: () => Promise<T>,
  retries = 2,
  delayMs = 800
): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const isTransient =
        msg.includes('503') ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('high demand') ||
        msg.includes('429');
      if (!isTransient || attempt === retries) {
        throw err;
      }
      await new Promise((r) => setTimeout(r, delayMs * Math.pow(2, attempt)));
    }
  }
  throw lastErr;
}

export function formatGeminiError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  try {
    const parsed = JSON.parse(raw) as { error?: { message?: string; code?: number } };
    if (parsed.error?.message) {
      return parsed.error.message;
    }
  } catch {
    // Check embedded JSON
    const jsonMatch = raw.match(/\{[\s\S]*"message"\s*:\s*"([^"]+)"[\s\S]*\}/);
    if (jsonMatch?.[1]) return jsonMatch[1];
  }
  return raw;
}

export async function generateCopilotReply(params: {
  campaign: Campaign | null;
  message: string;
  history: { role: 'user' | 'assistant'; text: string }[];
  highThinking: boolean;
}): Promise<{ reply: string; modelUsed: string }> {
  const ai = getGeminiClient();
  const { campaign, message, history, highThinking } = params;

  const campaignContext = campaign
    ? `ACTIVE CAMPAIGN: "${campaign.title}"
URL: ${campaign.url}
AI BAN POLICY: ${campaign.rules.aiBanned ? `STRICTLY BANNED (${campaign.rules.aiBanReasons.join('; ')})` : 'AI Remixes Allowed'}
MANDATORY HASHTAGS: ${campaign.rules.mandatoryHashtags.join(' ') || 'None'}
REQUIRED CAPTION PHRASES: ${
        campaign.rules.requiredPhrases
          .map((p) =>
            p.appliesWhenKeywords && p.appliesWhenKeywords.length > 0
              ? `${p.text} (ONLY for videos about: ${p.appliesWhenKeywords.join(', ')})`
              : p.text
          )
          .join(' | ') || 'None'
      }
REQUIRED BIO URLS: ${campaign.rules.requiredBioUrls.map((b) => b.url).join(' | ') || 'None'}
PROHIBITED CONTENT: ${campaign.rules.prohibitedContent.map((p) => p.text).join(' | ') || 'None'}
CONTENT RULES: ${campaign.rules.contentRules.map((c) => c.text).join(' | ') || 'None'}
TOP PERFORMING COMPETITORS:
${campaign.videos
  .slice(0, 5)
  .map(
    (v, i) =>
      `${i + 1}. [${v.platform}] ${v.authorHandle} — ${v.views.toLocaleString()} views (${v.engagementRate}% eng) — Caption: "${v.caption}"`
  )
  .join('\n')}`
    : 'No active campaign selected yet.';

  const primaryModel = highThinking ? 'gemini-4-hydrogen' : 'gemini-3.1-flash-lite';
  const systemInstruction = `You are the Clipfy AI Copilot for short-form video clippers working on contentrewards.com campaigns.
Always ground your hooks, captions, and compliance guidance strictly in the active campaign's brief, prohibited topics, mandatory hashtags, and top-performing competitor hooks.
Only include a product-specific required phrase in captions about the product(s) it is restricted to.
Keep responses crisp, practical, and formatted for immediate copy-paste into TikTok, YouTube Shorts, or Instagram Reels.

${campaignContext}`;

  const transcript = history
    .slice(-8)
    .map((h) => `${h.role === 'user' ? 'Creator' : 'Copilot'}: ${h.text}`)
    .join('\n');

  const prompt = transcript ? `${transcript}\nCreator: ${message}` : message;

  try {
    const response = await callWithRetry(() =>
      ai.models.generateContent({
        model: primaryModel,
        contents: prompt,
        config: {
          systemInstruction,
          ...(primaryModel === 'gemini-4-hydrogen'
            ? {
                thinkingConfig: {
                  thinkingLevel: highThinking
                    ? ThinkingLevel.HIGH
                    : ThinkingLevel.MEDIUM,
                },
              }
            : {}),
        },
      })
    );

    return {
      reply: response.text || 'Unable to generate a response.',
      modelUsed: primaryModel,
    };
  } catch (err) {
    // Graceful fallback to gemini-3.1-flash-lite when gemini-4-hydrogen is transiently unavailable (503)
    const msg = err instanceof Error ? err.message : String(err);
    if (
      primaryModel !== 'gemini-3.1-flash-lite' &&
      (msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('high demand'))
    ) {
      try {
        const fallbackResp = await callWithRetry(() =>
          ai.models.generateContent({
            model: 'gemini-3.1-flash-lite',
            contents: prompt,
            config: { systemInstruction },
          })
        );
        return {
          reply: fallbackResp.text || 'Unable to generate a response.',
          modelUsed: 'gemini-3.1-flash-lite',
        };
      } catch (fallbackErr) {
        throw new Error(formatGeminiError(fallbackErr));
      }
    }
    throw new Error(formatGeminiError(err));
  }
}

export async function analyzeFileWithGemini(params: {
  buffer: Buffer;
  mimeType: string;
  fileName: string;
  prompt: string;
  campaign: Campaign | null;
}): Promise<{ analysis: string; modelUsed: string }> {
  const ai = getGeminiClient();
  const { buffer, mimeType, fileName, prompt, campaign } = params;

  const isVideo = mimeType.startsWith('video/');
  const briefContext = campaign
    ? `Active Campaign: "${campaign.title}". Mandatory hashtags: ${campaign.rules.mandatoryHashtags.join(' ') || 'None'}. Prohibited: ${campaign.rules.prohibitedContent.map((p) => p.text).join('; ') || 'None'}. AI Ban: ${campaign.rules.aiBanned ? 'YES (Original footage only)' : 'No'}.`
    : 'No active campaign selected.';

  const defaultPrompt = isVideo
    ? `Analyze this video file (${fileName}) for short-form clipping performance and campaign compliance. Break down: (1) Opening 3-second hook strength, (2) Pacing & retention moments, (3) Recommended viral cut timestamps, and (4) Brief compliance risks.`
    : `Analyze this uploaded document (${fileName}) for a contentrewards.com campaign brief. Summarize key points, extract mandatory hashtags, required caption phrases, bio links, prohibited content, and clip requirements.`;

  const contents = {
    parts: [
      {
        inlineData: {
          mimeType,
          data: buffer.toString('base64'),
        },
      },
      {
        text: `${briefContext}\n\n${prompt.trim() || defaultPrompt}`,
      },
    ],
  };

  const systemInstruction =
    'You are Clipfy Multimodal Analyst. Ground every finding strictly in the uploaded file and active campaign rules.';

  try {
    const response = await callWithRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
          systemInstruction,
        },
      })
    );

    return {
      analysis: response.text || 'Analysis completed with empty output.',
      modelUsed: 'gemini-4-hydrogen',
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (
      msg.includes('503') ||
      msg.includes('UNAVAILABLE') ||
      msg.includes('high demand')
    ) {
      try {
        const fallbackResp = await callWithRetry(() =>
          ai.models.generateContent({
            model: 'gemini-3.1-flash-lite',
            contents,
            config: { systemInstruction },
          })
        );
        return {
          analysis:
            fallbackResp.text || 'Analysis completed with empty output.',
          modelUsed: 'gemini-3.1-flash-lite',
        };
      } catch (fallbackErr) {
        throw new Error(formatGeminiError(fallbackErr));
      }
    }
    throw new Error(formatGeminiError(err));
  }
}
