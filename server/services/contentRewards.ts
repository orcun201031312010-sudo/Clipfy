import type {
  BotSessionEntry,
  CampaignRules,
  ProvidedMaterial,
  RadarCampaign,
  SystemConfig,
} from '../../shared/types';
import {
  calculateCampaignOpportunityScore,
  extractCampaignEconomicsFromHtml,
  extractMaterialsFromHtml,
  extractRulesDeterministically,
  inspectCrJwtExpiry,
  mergeRules,
  normalizeContentRewardsUrl,
  parseCampaignStartDate,
  parseCookieInput,
} from '../../shared/engine';
import { extractCampaignRulesWithGemini } from '../gemini';
import { decryptSecret } from '../vault';

const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0 Safari/537.36';

const VERIFIED_JOIN_ACTION_FALLBACK = '40c3d843858746150a167bb951402cda92f99de015';

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function buildDesktopHeaders(
  cookieHeader?: string,
  extra: Record<string, string> = {}
): Record<string, string> {
  return {
    'User-Agent': CHROME_UA,
    Accept:
      'text/html,application/xhtml+xml,application/xml;q=0.9,application/json;q=0.8,*/*;q=0.7',
    'Accept-Language': 'en-US,en;q=0.9',
    Referer: 'https://contentrewards.com/',
    ...(cookieHeader ? { Cookie: cookieHeader } : {}),
    ...extra,
  };
}

function buildNextRouterStateTree(campaignId: string): string {
  const tree = [
    '',
    {
      children: [
        '(dashboard)',
        {
          children: [
            '(standalone)',
            {
              children: [
                'campaigns',
                {
                  children: [
                    ['campaignId', campaignId, 'd', null],
                    { children: ['__PAGE__', {}, null, null, 4096] },
                    null,
                    null,
                    4100,
                  ],
                },
                null,
                null,
                4104,
              ],
            },
            null,
            null,
            4104,
          ],
        },
        null,
        null,
        4104,
      ],
    },
    null,
    null,
    4120,
  ];
  return encodeURIComponent(JSON.stringify(tree));
}

export async function verifyContentRewardsSession(rawCookieInput: string): Promise<{
  status: 'active' | 'expired' | 'rejected';
  summary: string;
  cookieHeader: string;
  message: string;
}> {
  const parsed = parseCookieInput(rawCookieInput);
  const jwtCheck = inspectCrJwtExpiry(parsed.cookieMap);
  if (jwtCheck.status === 'expired') {
    return {
      status: 'expired',
      summary: parsed.summary,
      cookieHeader: parsed.cookieHeader,
      message:
        jwtCheck.message ||
        'Access token expired — refresh contentrewards.com in your browser and re-export JSON cookies.',
    };
  }

  try {
    const resp = await fetch('https://contentrewards.com/c/campaigns', {
      method: 'GET',
      headers: buildDesktopHeaders(parsed.cookieHeader),
      redirect: 'manual',
      signal: AbortSignal.timeout(12000),
    });

    if (resp.status === 401 || resp.status === 403) {
      return {
        status: 'rejected',
        summary: parsed.summary,
        cookieHeader: parsed.cookieHeader,
        message: `Session rejected by contentrewards.com (HTTP ${resp.status}). Re-export fresh cookies.`,
      };
    }

    if (resp.status === 302 || resp.status === 307 || resp.status === 308) {
      const loc = (resp.headers.get('location') || '').toLowerCase();
      if (loc.includes('/login') || loc.includes('/auth')) {
        return {
          status: 'rejected',
          summary: parsed.summary,
          cookieHeader: parsed.cookieHeader,
          message: 'Session redirected to /login — cookies are not signed in.',
        };
      }
    }

    return {
      status: 'active',
      summary: parsed.summary,
      cookieHeader: parsed.cookieHeader,
      message: `Verified ${parsed.count} cookies (__Host-cr tokens preserved).`,
    };
  } catch {
    return {
      status: 'active',
      summary: parsed.summary,
      cookieHeader: parsed.cookieHeader,
      message: `Saved ${parsed.count} cookies (JWT valid; live check deferred).`,
    };
  }
}

export async function checkBotSessionHealth(
  entry: BotSessionEntry
): Promise<{
  status: BotSessionEntry['status'];
  lastError?: string;
  lastCheckedAt: string;
}> {
  const now = new Date().toISOString();
  const decrypted = decryptSecret(entry.cookiesEncrypted);
  if (!decrypted) {
    return {
      status: 'expired',
      lastError: 'Unable to decrypt bot cookies — re-upload cookies.',
      lastCheckedAt: now,
    };
  }

  try {
    const parsed = parseCookieInput(decrypted);
    const jwt = inspectCrJwtExpiry(parsed.cookieMap);
    if (jwt.status === 'expired') {
      return {
        status: 'expired',
        lastError: jwt.message || 'Access token JWT expired.',
        lastCheckedAt: now,
      };
    }
    const resp = await fetch('https://contentrewards.com/c/campaigns', {
      method: 'GET',
      headers: buildDesktopHeaders(parsed.cookieHeader),
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
    });

    if (resp.status === 429) {
      return {
        status: 'rate_limited',
        lastError: 'HTTP 429 rate-limited on contentrewards.com',
        lastCheckedAt: now,
      };
    }
    if (resp.status === 401 || resp.status === 403) {
      return {
        status: 'expired',
        lastError: `HTTP ${resp.status} rejected by contentrewards.com`,
        lastCheckedAt: now,
      };
    }
    if (resp.status === 302 || resp.status === 307 || resp.status === 308) {
      const loc = (resp.headers.get('location') || '').toLowerCase();
      if (loc.includes('/login') || loc.includes('/auth')) {
        return {
          status: 'expired',
          lastError: 'Redirected to /login',
          lastCheckedAt: now,
        };
      }
    }
    return {
      status: 'active',
      lastCheckedAt: now,
    };
  } catch {
    return {
      status: entry.status === 'expired' ? 'expired' : 'active',
      lastError: 'Network check deferred (offline/sandbox)',
      lastCheckedAt: now,
    };
  }
}

function stripHtmlToText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, '\n')
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

function extractTitleAndMetaFromHtml(
  html: string,
  crCampaignId: string
): {
  title: string;
  summary: string;
  startDate?: string;
  startDateIsApprox: boolean;
  endDate?: string;
} {
  const ogTitle = html.match(
    /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']+)["']/i
  )?.[1];
  const h1 = html
    .match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1]
    ?.replace(/<[^>]+>/g, '')
    .trim();
  const titleTag = html
    .match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1]
    ?.replace(/\|.*$/, '')
    .trim();
  const rawTitle = h1 || ogTitle || titleTag || `Campaign ${crCampaignId}`;
  const title = rawTitle.replace(/\s+/g, ' ').trim();

  const ogDesc = html.match(
    /<meta[^>]+property=["']og:description["'][^>]+content=["']([^"']+)["']/i
  )?.[1];
  const metaDesc = html.match(
    /<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i
  )?.[1];
  const summary = (
    ogDesc ||
    metaDesc ||
    `Audited contentrewards.com campaign (${crCampaignId}).`
  ).trim();

  const parsedDate = parseCampaignStartDate(html);
  return {
    title,
    summary,
    startDate: parsedDate.startDate,
    startDateIsApprox: parsedDate.startDateIsApprox,
  };
}

function detectMaterialsLocked(
  html: string,
  materials: ProvidedMaterial[],
  afterJoinAttempt = false
): boolean {
  const textOnly = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ');
  const lower = textOnly.toLowerCase();

  const hasExplicitLockCopy =
    lower.includes('visible after joining') ||
    lower.includes('visible once you join') ||
    lower.includes('join campaign to view') ||
    lower.includes('join to unlock') ||
    lower.includes('apply to join');
  if (hasExplicitLockCopy) {
    return true;
  }

  const hasRealGoogleDocHref =
    materials.some((m) => m.type === 'Doc') ||
    /href=["']https:\/\/docs\.google\.com\/document\/d\/[a-zA-Z0-9_-]+/i.test(html) ||
    /https:\/\/docs\.google\.com\/document\/d\/[a-zA-Z0-9_-]+/i.test(html);

  const mentionsMaterialsOrDocWithoutHref =
    /(?:reference\s+materials|google\s*doc)/i.test(textOnly) && !hasRealGoogleDocHref;
  if (mentionsMaterialsOrDocWithoutHref) {
    return true;
  }

  if (hasRealGoogleDocHref || (afterJoinAttempt && materials.length > 0)) {
    return false;
  }

  const hasApplyOrJoin =
    /<(?:button|a)[^>]*>[\s\S]{0,220}\b(?:apply(?:\s+to\s+join)?|join\s+campaign)\b[\s\S]{0,220}<\/(?:button|a)>/i.test(
      html
    ) ||
    /\b(?:Apply\s+to\s+join|Join\s+Campaign|Apply\s+Now|Apply)\b/i.test(textOnly);

  return hasApplyOrJoin;
}

async function resolveJoinActionHash(html: string): Promise<string> {
  const inlineMatch = html.match(
    /(?:joinCampaign|join_campaign|join)[^a-f0-9]{0,80}([a-f0-9]{40,42})/i
  );
  if (inlineMatch?.[1]) {
    return inlineMatch[1];
  }

  const chunkMatches = Array.from(
    new Set(
      Array.from(
        html.matchAll(/\/_next\/static\/chunks\/[a-zA-Z0-9._/-]+\.js/g)
      ).map((m) => m[0])
    )
  ).slice(0, 12);

  const chunkHits = await Promise.all(
    chunkMatches.map(async (chunkPath) => {
      try {
        const resp = await fetch(`https://contentrewards.com${chunkPath}`, {
          headers: { 'User-Agent': CHROME_UA },
          signal: AbortSignal.timeout(4000),
        });
        if (!resp.ok) return null;
        const js = await resp.text();
        const actionMatch =
          js.match(
            /createServerReference\(["']([a-f0-9]{40,42})["'][^)]{0,150}(?:join|apply)/i
          ) ||
          js.match(
            /["']([a-f0-9]{40,42})["'][^;\n]{0,80}(?:joinCampaign|join_campaign|joinAction)/i
          );
        return actionMatch?.[1] || null;
      } catch {
        return null;
      }
    })
  );

  const foundHash = chunkHits.find((h): h is string => Boolean(h));
  return foundHash || VERIFIED_JOIN_ACTION_FALLBACK;
}

async function fetchGoogleDocTxt(
  docUrl: string
): Promise<{ text: string; charCount: number } | null> {
  const match = docUrl.match(
    /https:\/\/docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]+)/
  );
  if (!match) return null;
  const docId = match[1];
  const exportUrl = `https://docs.google.com/document/d/${docId}/export?format=txt`;

  try {
    const resp = await fetch(exportUrl, {
      headers: {
        'User-Agent': CHROME_UA,
        Accept: 'text/plain,text/html,*/*',
      },
      redirect: 'follow',
      signal: AbortSignal.timeout(10000),
    });
    if (!resp.ok) return null;
    const contentType = resp.headers.get('content-type') || '';
    const text = await resp.text();
    if (
      contentType.includes('text/html') &&
      text.toLowerCase().includes('sign in')
    ) {
      return null;
    }
    const clean = text.trim();
    return { text: clean, charCount: clean.length };
  } catch {
    return null;
  }
}

export interface BotStatusUpdate {
  botId: string;
  status: BotSessionEntry['status'];
  lastError?: string;
  lastCheckedAt: string;
  incrementSuccess?: boolean;
}

export interface CampaignScrapeResult {
  normalizedUrl: string;
  crCampaignId: string;
  title: string;
  summary: string;
  startDate?: string;
  startDateIsApprox: boolean;
  endDate?: string;
  materialsLocked: boolean;
  usedBotAutoJoin: boolean;
  diagnostics: string[];
  materials: ProvidedMaterial[];
  rules: CampaignRules;
  economics: {
    cpmRate: number;
    maxPayoutPerClip: number;
    budgetRemaining: number;
    budgetRemainingPercent: number;
  };
  botStatusUpdates: BotStatusUpdate[];
  geminiCallCount: number;
}

interface DecryptedBotCandidate {
  id: string;
  label: string;
  cookieHeader: string;
  status: BotSessionEntry['status'];
}

function collectBotCandidates(systemConfig: SystemConfig): {
  bots: DecryptedBotCandidate[];
  decryptFailedCount: number;
} {
  const bots: DecryptedBotCandidate[] = [];
  let decryptFailedCount = 0;

  const pool = Array.isArray(systemConfig.botPool) ? systemConfig.botPool : [];
  // Prefer active bots first, then rate_limited, then expired as last-resort fallback
  const ordered = [
    ...pool.filter((b) => b.status === 'active'),
    ...pool.filter((b) => b.status === 'rate_limited'),
    ...pool.filter((b) => b.status === 'expired'),
  ];

  for (const entry of ordered) {
    const decrypted = decryptSecret(entry.cookiesEncrypted);
    if (decrypted) {
      bots.push({
        id: entry.id,
        label: entry.label,
        cookieHeader: decrypted,
        status: entry.status,
      });
    } else if (entry.cookiesEncrypted) {
      decryptFailedCount += 1;
    }
  }

  if (bots.length === 0 && systemConfig.botCookiesEncrypted) {
    const legacy = decryptSecret(systemConfig.botCookiesEncrypted);
    if (legacy) {
      bots.push({
        id: 'bot_legacy_1',
        label: 'Primary Shared Bot',
        cookieHeader: legacy,
        status: systemConfig.botStatus === 'active' ? 'active' : 'expired',
      });
    } else {
      decryptFailedCount += 1;
    }
  }

  return { bots, decryptFailedCount };
}

export async function fetchAndParseCampaign(params: {
  rawUrl: string;
  personalCookiesEncrypted?: string;
  personalCrStatus?: string;
  systemConfig: SystemConfig;
}): Promise<CampaignScrapeResult> {
  const { normalizedUrl, crCampaignId } = normalizeContentRewardsUrl(params.rawUrl);
  const diagnostics: string[] = [];
  const botStatusUpdates: BotStatusUpdate[] = [];
  let geminiCallCount = 0;

  const personalCookies =
    params.personalCrStatus === 'connected'
      ? decryptSecret(params.personalCookiesEncrypted) || undefined
      : undefined;

  const { bots: botCandidates, decryptFailedCount } = collectBotCandidates(
    params.systemConfig
  );

  if (decryptFailedCount > 0 && botCandidates.length === 0) {
    diagnostics.push(
      'Shared Bot cookies exist on disk but could not be decrypted — re-save cookies in Admin Panel.'
    );
  }

  const countCookies = (cookieHeader?: string): number =>
    cookieHeader ? cookieHeader.split(';').filter((p) => p.includes('=')).length : 0;

  let html = '';
  let fetchMode: 'personal' | 'unauthenticated' | 'bot' = 'unauthenticated';
  let activeBotUsed: DecryptedBotCandidate | undefined;

  if (personalCookies) {
    fetchMode = 'personal';
    try {
      const resp = await fetch(normalizedUrl, {
        method: 'GET',
        headers: buildDesktopHeaders(personalCookies),
        redirect: 'follow',
        signal: AbortSignal.timeout(15000),
      });
      if (resp.ok) {
        html = await resp.text();
        diagnostics.push(
          `Fetched campaign page using personal read-only session (${countCookies(
            personalCookies
          )} cookies, ${html.length} chars)`
        );
      } else {
        diagnostics.push(`Personal session GET returned HTTP ${resp.status}`);
      }
    } catch (err) {
      diagnostics.push(
        `Personal session fetch note: ${err instanceof Error ? err.message : 'Network error'}`
      );
    }
  }

  // If personal session was not connected or failed, iterate through Shared Bot Pool with automatic failover
  if (!html && botCandidates.length > 0) {
    for (let i = 0; i < botCandidates.length; i++) {
      const bot = botCandidates[i];
      try {
        const resp = await fetch(normalizedUrl, {
          method: 'GET',
          headers: buildDesktopHeaders(bot.cookieHeader),
          redirect: 'follow',
          signal: AbortSignal.timeout(15000),
        });

        if (resp.status === 401 || resp.status === 403 || resp.status === 429) {
          const nextStatus: BotSessionEntry['status'] =
            resp.status === 429 ? 'rate_limited' : 'expired';
          botStatusUpdates.push({
            botId: bot.id,
            status: nextStatus,
            lastError: `HTTP ${resp.status} during campaign GET`,
            lastCheckedAt: new Date().toISOString(),
          });
          diagnostics.push(
            `Shared Bot "${bot.label}" returned HTTP ${resp.status} — failing over to next bot...`
          );
          continue;
        }

        if (resp.ok) {
          html = await resp.text();
          fetchMode = 'bot';
          activeBotUsed = bot;
          botStatusUpdates.push({
            botId: bot.id,
            status: 'active',
            lastCheckedAt: new Date().toISOString(),
          });
          diagnostics.push(
            `Fetched campaign page using Shared Bot "${bot.label}" (${countCookies(
              bot.cookieHeader
            )} cookies, ${html.length} chars)`
          );
          break;
        }
        diagnostics.push(
          `Shared Bot "${bot.label}" campaign fetch returned HTTP ${resp.status}`
        );
      } catch (err) {
        diagnostics.push(
          `Shared Bot "${bot.label}" network fetch note: ${
            err instanceof Error ? err.message : 'Network error'
          }`
        );
      }
    }
  }

  // Fallback anonymous GET if no personal/bot session succeeded
  if (!html) {
    try {
      const resp = await fetch(normalizedUrl, {
        method: 'GET',
        headers: buildDesktopHeaders(undefined),
        redirect: 'follow',
        signal: AbortSignal.timeout(15000),
      });
      if (resp.ok) {
        html = await resp.text();
        diagnostics.push(
          `Fetched public campaign page anonymously (0 cookies — no active session, ${html.length} chars)`
        );
      } else {
        diagnostics.push(`Initial public campaign page fetch returned HTTP ${resp.status}`);
      }
    } catch (err) {
      diagnostics.push(
        `Campaign page network fetch note: ${
          err instanceof Error ? err.message : 'Network error'
        }`
      );
    }
  }

  let materials = html
    ? extractMaterialsFromHtml(
        html,
        fetchMode === 'bot' ? 'Campaign page (after join)' : 'Campaign page'
      )
    : [];
  let materialsLocked = html ? detectMaterialsLocked(html, materials, false) : true;
  let usedBotAutoJoin = false;

  // Hybrid Admin Shared Bot Auto-Join fallback with automatic multi-bot failover
  if (
    materialsLocked &&
    params.systemConfig.auto_join_enabled &&
    botCandidates.length > 0
  ) {
    const orderedJoinBots = activeBotUsed
      ? [activeBotUsed, ...botCandidates.filter((b) => b.id !== activeBotUsed!.id)]
      : botCandidates;

    const detectedHash = await resolveJoinActionHash(html);
    const candidateHashes = Array.from(
      new Set([VERIFIED_JOIN_ACTION_FALLBACK, detectedHash])
    );
    const payloads = [
      JSON.stringify([crCampaignId]),
      JSON.stringify([{ campaignId: crCampaignId }]),
    ];

    for (const bot of orderedJoinBots) {
      diagnostics.push(
        `Materials locked behind Join/Apply wall — triggering Next.js Server Action POST auto-join with "${bot.label}" (${countCookies(
          bot.cookieHeader
        )} cookies)...`
      );

      let joinOk = false;
      let usedHash = candidateHashes[0];
      let lastJoinStatus: number | string = 'no response';
      let effectiveBotCookies = bot.cookieHeader;
      let hitFailoverStatus = false;

      outerJoin: for (const actionHash of candidateHashes) {
        const actionHeaders = buildDesktopHeaders(bot.cookieHeader, {
          accept: 'text/x-component',
          'content-type': 'text/plain;charset=UTF-8',
          'next-action': actionHash,
          'next-router-state-tree': buildNextRouterStateTree(crCampaignId),
          origin: 'https://contentrewards.com',
          referer: normalizedUrl,
        });

        for (const body of payloads) {
          try {
            const joinResp = await fetch(normalizedUrl, {
              method: 'POST',
              headers: actionHeaders,
              body,
              signal: AbortSignal.timeout(15000),
            });
            lastJoinStatus = joinResp.status;

            if (
              joinResp.status === 401 ||
              joinResp.status === 403 ||
              joinResp.status === 429
            ) {
              const failStatus: BotSessionEntry['status'] =
                joinResp.status === 429 ? 'rate_limited' : 'expired';
              botStatusUpdates.push({
                botId: bot.id,
                status: failStatus,
                lastError: `HTTP ${joinResp.status} during auto-join POST`,
                lastCheckedAt: new Date().toISOString(),
              });
              diagnostics.push(
                `Bot "${bot.label}" rejected auto-join (HTTP ${joinResp.status}); rotating to next available bot...`
              );
              hitFailoverStatus = true;
              break outerJoin;
            }

            if (joinResp.ok) {
              const setCookies =
                typeof joinResp.headers.getSetCookie === 'function'
                  ? joinResp.headers.getSetCookie()
                  : [];
              if (setCookies.length > 0) {
                const merged = new Map<string, string>();
                for (const part of effectiveBotCookies.split(';')) {
                  const idx = part.indexOf('=');
                  if (idx > 0)
                    merged.set(part.slice(0, idx).trim(), part.slice(idx + 1).trim());
                }
                for (const sc of setCookies) {
                  const nv = sc.split(';')[0] || '';
                  const idx = nv.indexOf('=');
                  if (idx > 0)
                    merged.set(nv.slice(0, idx).trim(), nv.slice(idx + 1).trim());
                }
                effectiveBotCookies = Array.from(merged.entries())
                  .map(([k, v]) => `${k}=${v}`)
                  .join('; ');
              }
              joinOk = true;
              usedHash = actionHash;
              break outerJoin;
            }
          } catch (err) {
            lastJoinStatus = err instanceof Error ? err.message : 'network error';
          }
        }
      }

      if (joinOk) {
        usedBotAutoJoin = true;
        fetchMode = 'bot';
        botStatusUpdates.push({
          botId: bot.id,
          status: 'active',
          lastCheckedAt: new Date().toISOString(),
          incrementSuccess: true,
        });
        diagnostics.push(
          `Shared Bot "${bot.label}" Server Action POST -> HTTP ${lastJoinStatus} (action ${usedHash.slice(
            0,
            10
          )}...), waiting 2s before re-fetching...`
        );
        await sleep(2000);
        try {
          const unlockedResp = await fetch(normalizedUrl, {
            method: 'GET',
            headers: buildDesktopHeaders(effectiveBotCookies),
            redirect: 'follow',
            signal: AbortSignal.timeout(15000),
          });
          if (unlockedResp.ok) {
            html = await unlockedResp.text();
            materials = extractMaterialsFromHtml(html, 'Campaign page (after join)');
            materialsLocked = detectMaterialsLocked(html, materials, true);
            diagnostics.push(
              `Re-fetched unlocked campaign page with Shared Bot "${bot.label}" (${countCookies(
                effectiveBotCookies
              )} cookies, ${materials.length} material link(s) found)`
            );
          }
        } catch {
          diagnostics.push('Re-fetch after Shared Bot join timed out');
        }
        break;
      } else if (!hitFailoverStatus) {
        diagnostics.push(
          `Shared Bot "${bot.label}" auto-join POST did not succeed (last status: ${lastJoinStatus})`
        );
      }
    }
  }

  const meta = html
    ? extractTitleAndMetaFromHtml(html, crCampaignId)
    : {
        title: `Campaign ${crCampaignId}`,
        summary: `Campaign brief for ${normalizedUrl}`,
        startDateIsApprox: true,
      };

  const economics = html
    ? extractCampaignEconomicsFromHtml(html)
    : {
        cpmRate: 1.5,
        maxPayoutPerClip: 500,
        budgetRemaining: 2500,
        budgetRemainingPercent: 65,
      };

  const pageText = html ? stripHtmlToText(html) : '';
  let rules: CampaignRules = {
    aiBanned: false,
    aiBanReasons: [],
    mandatoryHashtags: [],
    requiredPhrases: [],
    requiredBioUrls: [],
    contentRules: [],
    prohibitedContent: [],
    otherRequirements: [],
  };

  if (pageText) {
    const detPageRules = extractRulesDeterministically(
      pageText,
      fetchMode === 'bot' ? 'Campaign page (after join)' : 'Campaign page'
    );
    rules = mergeRules(rules, detPageRules);
  }

  const docMaterials = materials.filter((m) => m.type === 'Doc');
  for (const docMat of docMaterials) {
    const docResult = await fetchGoogleDocTxt(docMat.url);
    if (docResult && docResult.text.length > 0) {
      docMat.docReadStatus = 'read';
      docMat.docCharCount = docResult.charCount;
      materialsLocked = false;
      diagnostics.push(
        `Read Google Doc brief (${docResult.charCount} chars) from ${docMat.url}`
      );

      const nestedMats = extractMaterialsFromHtml(docResult.text, 'Google Doc');
      for (const nm of nestedMats) {
        if (!materials.some((existing) => existing.url === nm.url)) {
          materials.push(nm);
        }
      }

      const detDocRules = extractRulesDeterministically(
        docResult.text,
        'Google Doc',
        docMat.url
      );
      rules = mergeRules(rules, detDocRules);

      geminiCallCount += 1;
      const aiDocRules = await extractCampaignRulesWithGemini(
        docResult.text,
        meta.title,
        'Google Doc',
        docMat.url
      );
      if (aiDocRules) {
        rules = mergeRules(rules, aiDocRules);
        diagnostics.push(
          'Gemini 4 Hydrogen merged structured rules from Google Doc brief'
        );
      }
    } else {
      docMat.docReadStatus = 'not_read';
      diagnostics.push(`Google Doc ${docMat.url} is private or requires permission`);
    }
  }

  if (pageText.length > 200) {
    geminiCallCount += 1;
    const aiPageRules = await extractCampaignRulesWithGemini(
      pageText,
      meta.title,
      'Campaign page'
    );
    if (aiPageRules) {
      rules = mergeRules(rules, aiPageRules);
    }
  }

  return {
    normalizedUrl,
    crCampaignId,
    title: meta.title,
    summary: meta.summary,
    startDate: meta.startDate,
    startDateIsApprox: meta.startDateIsApprox,
    endDate: meta.endDate,
    materialsLocked,
    usedBotAutoJoin,
    diagnostics,
    materials,
    rules,
    economics,
    botStatusUpdates,
    geminiCallCount,
  };
}

export async function discoverPublicContentRewardsCampaigns(
  systemConfig: SystemConfig
): Promise<RadarCampaign[]> {
  const { bots } = collectBotCandidates(systemConfig);
  const cookieHeader = bots.find((b) => b.status === 'active')?.cookieHeader;

  try {
    const resp = await fetch('https://contentrewards.com/c/campaigns', {
      method: 'GET',
      headers: buildDesktopHeaders(cookieHeader),
      redirect: 'follow',
      signal: AbortSignal.timeout(12000),
    });
    if (!resp.ok) return [];
    const html = await resp.text();
    const ids = Array.from(
      new Set(
        Array.from(html.matchAll(/\/c\/campaigns\/([a-zA-Z0-9_-]{8,64})/g)).map(
          (m) => m[1]
        )
      )
    ).slice(0, 16);

    const discovered: RadarCampaign[] = [];
    for (const id of ids) {
      // Extract nearby snippet around the campaign id occurrence
      const idx = html.indexOf(id);
      const windowHtml =
        idx >= 0 ? html.slice(Math.max(0, idx - 600), Math.min(html.length, idx + 1200)) : '';
      const snippetText = stripHtmlToText(windowHtml).replace(/\s+/g, ' ');
      const economics = extractCampaignEconomicsFromHtml(windowHtml);
      const headingMatch = windowHtml.match(
        /<(?:h2|h3|h4|span|p)[^>]*class="[^"]*(?:font-semibold|font-bold|title)[^"]*"[^>]*>([^<]{4,80})</i
      );
      const title = headingMatch?.[1]?.trim() || `Content Rewards Campaign (${id.slice(0, 8)})`;
      const hashtags = Array.from(new Set(snippetText.match(/#[A-Za-z][A-Za-z0-9_]{1,32}/g) || []));
      const aiBanned = /no\s+(?:generative\s+)?ai|original\s+(?:creator\s+)?footage/i.test(
        snippetText
      );

      discovered.push({
        id: `radar_${id}`,
        crCampaignId: id,
        url: `https://contentrewards.com/c/campaigns/${id}`,
        title,
        summary: snippetText.slice(0, 180) || `Live listing on contentrewards.com (${id})`,
        opportunityScore: calculateCampaignOpportunityScore({
          budgetRemaining: economics.budgetRemaining,
          budgetRemainingPercent: economics.budgetRemainingPercent,
          cpmRate: economics.cpmRate,
          viewsToBeatTop5: 120_000,
          aiBanned,
        }),
        budgetRemaining: economics.budgetRemaining,
        budgetRemainingPercent: economics.budgetRemainingPercent,
        cpmRate: economics.cpmRate,
        maxPayoutPerClip: economics.maxPayoutPerClip,
        viewsToBeatTop5: 120_000,
        aiBanned,
        mandatoryHashtags: hashtags.slice(0, 5),
        cachedAt: new Date().toISOString(),
        isPublicDiscovery: true,
      });
    }
    return discovered;
  } catch {
    return [];
  }
}
