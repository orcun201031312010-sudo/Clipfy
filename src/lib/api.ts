import type {
  ActivityItem,
  AdminOverview,
  Campaign,
  PreflightCheckInput,
  PreflightResult,
  PublicUser,
  RemixDefaults,
  RemixJob,
} from '../../shared/types';

let inMemoryAuthToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryAuthToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (inMemoryAuthToken) {
    headers.set('Authorization', `Bearer ${inMemoryAuthToken}`);
  }
  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const resp = await fetch(path, {
    ...options,
    headers,
  });

  const data = (await resp.json().catch(() => ({}))) as T & { error?: string };
  if (!resp.ok) {
    throw new Error(data.error || `Request failed with HTTP ${resp.status}`);
  }
  return data;
}

export const api = {
  bootstrapStatus: () => apiRequest<{ hasUsers: boolean }>('/api/auth/bootstrap-status'),
  demoAdminLogin: () =>
    apiRequest<{ token: string; user: PublicUser }>('/api/auth/demo-admin', {
      method: 'POST',
    }),
  register: (payload: { name: string; email: string; password: string }) =>
    apiRequest<{ token: string; user: PublicUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  login: (payload: { email: string; password: string }) =>
    apiRequest<{ token: string; user: PublicUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  exchangeFirebaseToken: (idToken: string) =>
    apiRequest<{ token: string; user: PublicUser }>('/api/auth/firebase', {
      method: 'POST',
      body: JSON.stringify({ idToken }),
    }),
  me: () => apiRequest<{ user: PublicUser }>('/api/auth/me'),

  listCampaigns: () => apiRequest<{ campaigns: Campaign[] }>('/api/campaigns'),
  analyzeCampaign: (url: string) =>
    apiRequest<{ campaign: Campaign }>('/api/campaigns/analyze', {
      method: 'POST',
      body: JSON.stringify({ url }),
    }),
  rerunCampaign: (id: string) =>
    apiRequest<{ campaign: Campaign }>(`/api/campaigns/${id}/rerun`, {
      method: 'POST',
    }),
  reverifyCampaign: (id: string) =>
    apiRequest<{ campaign: Campaign }>(`/api/campaigns/${id}/reverify`, {
      method: 'POST',
    }),
  addManualVideo: (id: string, videoUrl: string) =>
    apiRequest<{ campaign: Campaign }>(`/api/campaigns/${id}/add-video`, {
      method: 'POST',
      body: JSON.stringify({ videoUrl }),
    }),
  preflightCheck: (id: string, input: PreflightCheckInput) =>
    apiRequest<{ result: PreflightResult }>(`/api/campaigns/${id}/preflight-check`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),

  resolveMp4: (sourceVideoUrl: string, directMp4Url?: string) =>
    apiRequest<{
      resolved: boolean;
      mp4Url?: string;
      stepUsed: string;
      reason?: string;
    }>('/api/remix/resolve-mp4', {
      method: 'POST',
      body: JSON.stringify({ sourceVideoUrl, directMp4Url }),
    }),

  uploadMp4: (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return apiRequest<{ mp4Url: string; fileName: string; sizeBytes: number }>(
      '/api/remix/upload-mp4',
      {
        method: 'POST',
        body: fd,
      }
    );
  },

  startRemix: (payload: {
    campaignId: string;
    sourceVideoUrl: string;
    directMp4Url?: string;
    customHook?: string;
    aspectRatio?: '9:16' | '1:1' | '16:9';
    captionStyle?: 'bold_hormozi' | 'clean_minimal' | 'neon_pop';
  }) =>
    apiRequest<{ job: RemixJob; user: PublicUser }>('/api/remix/start', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  listRemixJobs: () => apiRequest<{ jobs: RemixJob[] }>('/api/remix/jobs'),
  listActivities: () => apiRequest<{ activities: ActivityItem[] }>('/api/activities'),

  copilotChat: (payload: {
    campaignId?: string;
    message: string;
    history: { role: 'user' | 'assistant'; text: string }[];
    highThinking: boolean;
  }) =>
    apiRequest<{ reply: string; modelUsed: string }>('/api/copilot/chat', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  analyzeFile: (file: File, prompt: string, campaignId?: string) => {
    const fd = new FormData();
    fd.append('file', file);
    fd.append('prompt', prompt);
    if (campaignId) fd.append('campaignId', campaignId);
    return apiRequest<{ analysis: string; modelUsed: string }>(
      '/api/copilot/analyze-file',
      {
        method: 'POST',
        body: fd,
      }
    );
  },

  saveCrCookies: (rawCookies: string) =>
    apiRequest<{
      user: PublicUser;
      verificationStatus: string;
      message: string;
    }>('/api/settings/cr-cookies', {
      method: 'POST',
      body: JSON.stringify({ rawCookies }),
    }),
  clearCrCookies: () =>
    apiRequest<{ user: PublicUser }>('/api/settings/cr-cookies', {
      method: 'DELETE',
    }),
  saveCrayoKey: (payload: { apiKey?: string; baseUrl?: string } | string) =>
    apiRequest<{ user: PublicUser }>('/api/settings/crayo-key', {
      method: 'POST',
      body: JSON.stringify(typeof payload === 'string' ? { apiKey: payload } : payload),
    }),
  testCrayoKey: (payload?: { apiKey?: string; baseUrl?: string }) =>
    apiRequest<{
      ok: boolean;
      message: string;
      baseUrl?: string;
      account?: { id?: string; name?: string; email?: string; plan?: string };
      credits?: { export?: number; voiceover?: number; image?: number; video?: number };
    }>('/api/settings/crayo-test', {
      method: 'POST',
      body: JSON.stringify(payload || {}),
    }),
  saveRemixDefaults: (defaults: RemixDefaults) =>
    apiRequest<{ user: PublicUser }>('/api/settings/remix-defaults', {
      method: 'PUT',
      body: JSON.stringify(defaults),
    }),

  adminOverview: () => apiRequest<AdminOverview>('/api/admin/overview'),
  adminAdjustCredits: (userId: string, delta: number) =>
    apiRequest<{ user: PublicUser }>(`/api/admin/users/${userId}/credits`, {
      method: 'POST',
      body: JSON.stringify({ delta }),
    }),
  adminSaveIntegrations: (payload: {
    youtubeApiKey?: string;
    apifyApiToken?: string;
    geminiApiKey?: string;
    apifyMp4ActorId?: string;
  }) =>
    apiRequest<{ ok: boolean }>('/api/admin/integrations', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),
  adminSaveBotSession: (rawCookies: string) =>
    apiRequest<{
      botStatus: string;
      botCookieSummary: string;
      botStatusMessage: string;
    }>('/api/admin/bot-session', {
      method: 'POST',
      body: JSON.stringify({ rawCookies }),
    }),
  adminToggleAutoJoin: (enabled: boolean) =>
    apiRequest<{ auto_join_enabled: boolean }>('/api/admin/bot-session/toggle', {
      method: 'PUT',
      body: JSON.stringify({ enabled }),
    }),
};
