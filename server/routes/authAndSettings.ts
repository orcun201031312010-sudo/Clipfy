import { Router } from 'express';
import type { RemixDefaults, User } from '../../shared/types';
import { normalizeCrayoBaseUrl } from '../../shared/engine';
import {
  appendActivity,
  getDbSnapshot,
  mutateDb,
  seedStarterWorkspaceForUser,
  toPublicUser,
} from '../db';
import {
  decryptSecret,
  encryptSecret,
  hashPassword,
  maskSecret,
  signSessionToken,
  verifyPassword,
} from '../vault';
import { verifyContentRewardsSession } from '../services/contentRewards';
import { testCrayoConnection } from '../services/crayo';
import {
  type AuthedRequest,
  requireAuth,
  verifyFirebaseBearerToken,
} from '../middleware/auth';

export const authRouter = Router();
export const settingsRouter = Router();

authRouter.get('/bootstrap-status', (_req, res) => {
  const db = getDbSnapshot();
  res.json({ hasUsers: db.users.length > 0 });
});

authRouter.post('/register', async (req, res) => {
  const { email, password, name } = req.body as {
    email?: string;
    password?: string;
    name?: string;
  };

  if (!email || !password || !name) {
    res.status(400).json({ error: 'Name, email, and password are required.' });
    return;
  }
  const cleanEmail = email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (password.length < 6) {
    res.status(400).json({ error: 'Password must be at least 6 characters.' });
    return;
  }

  try {
    const result = await mutateDb((db) => {
      if (db.users.some((u) => u.email === cleanEmail)) {
        throw new Error('An account with this email already exists.');
      }
      const isFirst = db.users.length === 0;
      const newUser: User = {
        id: `usr_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
        email: cleanEmail,
        name: name.trim().slice(0, 80),
        passwordHash: hashPassword(password),
        is_admin: isFirst,
        credits: isFirst ? 100 : 10,
        personalCrStatus: 'not_connected',
        remixDefaults: {
          aspectRatio: '9:16',
          captionStyle: 'bold_hormozi',
          autoIncludeMandatoryHashtags: true,
          autoIncludeRequiredCaption: true,
        },
        createdAt: new Date().toISOString(),
      };
      db.users.push(newUser);
      seedStarterWorkspaceForUser(db, newUser.id);
      appendActivity(db, {
        userId: newUser.id,
        type: 'admin_adjustment',
        title: isFirst ? 'First Admin Account Registered' : 'Creator Account Registered',
        detail: `Granted ${newUser.credits} initial credits.`,
        creditsDelta: newUser.credits,
      });
      return newUser;
    });

    const token = signSessionToken({
      userId: result.id,
      email: result.email,
      is_admin: result.is_admin,
    });
    res.status(201).json({ token, user: toPublicUser(result) });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Registration failed.' });
  }
});

authRouter.post('/login', (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string };
  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const db = getDbSnapshot();
  const user = db.users.find((u) => u.email === email.trim().toLowerCase());
  if (!user || !user.passwordHash || !verifyPassword(password, user.passwordHash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const token = signSessionToken({
    userId: user.id,
    email: user.email,
    is_admin: user.is_admin,
  });
  res.json({ token, user: toPublicUser(user) });
});

authRouter.post('/demo-admin', async (_req, res) => {
  const result = await mutateDb((db) => {
    if (db.users.length === 0) {
      const demoAdmin: User = {
        id: 'usr_demo_admin',
        email: 'admin@clipfy.studio',
        name: 'Clipfy Admin',
        passwordHash: '',
        is_admin: true,
        credits: 100,
        personalCrStatus: 'not_connected',
        remixDefaults: {
          aspectRatio: '9:16',
          captionStyle: 'bold_hormozi',
          autoIncludeMandatoryHashtags: true,
          autoIncludeRequiredCaption: true,
        },
        createdAt: new Date().toISOString(),
      };
      db.users.push(demoAdmin);
      seedStarterWorkspaceForUser(db, demoAdmin.id);
      appendActivity(db, {
        userId: demoAdmin.id,
        type: 'admin_adjustment',
        title: 'Instant Admin Demo Activated',
        detail: 'Auto-assigned Admin privileges and 100 starting credits.',
        creditsDelta: 100,
      });
      return { user: demoAdmin };
    }

    const existingDemo = db.users.find((u) => u.id === 'usr_demo_admin');
    if (existingDemo) {
      return { user: existingDemo };
    }
    return { user: null };
  });

  if (!result.user) {
    res.status(403).json({
      error: 'Instant Demo Admin is only available on a fresh workspace. Please sign in with your account.',
    });
    return;
  }

  const token = signSessionToken({
    userId: result.user.id,
    email: result.user.email,
    is_admin: result.user.is_admin,
  });
  res.json({ token, user: toPublicUser(result.user) });
});

authRouter.post('/firebase', async (req, res) => {
  const authHeader = req.headers.authorization || '';
  const bearer = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : (req.body?.idToken as string) || '';

  if (!bearer) {
    res.status(400).json({ error: 'Firebase ID token is required.' });
    return;
  }

  const user = await verifyFirebaseBearerToken(bearer);
  if (!user) {
    res.status(401).json({ error: 'Invalid Firebase ID token.' });
    return;
  }

  res.json({ token: bearer, user: toPublicUser(user) });
});

authRouter.get('/me', requireAuth, (req: AuthedRequest, res) => {
  res.json({ user: toPublicUser(req.user!) });
});

// --- User Settings ---
settingsRouter.use(requireAuth);

settingsRouter.post('/cr-cookies', async (req: AuthedRequest, res) => {
  const { rawCookies } = req.body as { rawCookies?: string };
  if (!rawCookies || !rawCookies.trim()) {
    res.status(400).json({ error: 'Paste Cookie-Editor JSON array or Cookie header string.' });
    return;
  }

  try {
    const verified = await verifyContentRewardsSession(rawCookies);
    const statusMap: Record<typeof verified.status, User['personalCrStatus']> = {
      active: 'connected',
      expired: 'expired',
      rejected: 'expired',
    };
    const nextStatus = statusMap[verified.status];

    const updated = await mutateDb((db) => {
      const u = db.users.find((item) => item.id === req.user!.id);
      if (!u) throw new Error('User not found.');
      u.personalCrCookiesEncrypted = encryptSecret(verified.cookieHeader);
      u.personalCrCookieSummary = verified.summary;
      u.personalCrStatus = nextStatus;
      return u;
    });

    res.json({
      user: toPublicUser(updated),
      verificationStatus: verified.status,
      message: verified.message,
    });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Invalid cookies.' });
  }
});

settingsRouter.delete('/cr-cookies', async (req: AuthedRequest, res) => {
  const updated = await mutateDb((db) => {
    const u = db.users.find((item) => item.id === req.user!.id);
    if (!u) throw new Error('User not found.');
    delete u.personalCrCookiesEncrypted;
    delete u.personalCrCookieSummary;
    u.personalCrStatus = 'not_connected';
    return u;
  });
  res.json({ user: toPublicUser(updated) });
});

settingsRouter.post('/crayo-key', async (req: AuthedRequest, res) => {
  const { apiKey, baseUrl } = req.body as { apiKey?: string; baseUrl?: string };
  const hasNewKey = Boolean(apiKey && apiKey.trim().length > 0);
  const hasBaseUrlField = typeof baseUrl === 'string';

  if (!hasNewKey && !hasBaseUrlField) {
    res.status(400).json({ error: 'Provide a Crayo AI API key or Base URL to save.' });
    return;
  }

  if (hasNewKey && apiKey!.trim().length < 6) {
    res.status(400).json({ error: 'Enter a valid Crayo AI API key.' });
    return;
  }

  let normalizedBaseUrl: string | undefined;
  if (hasBaseUrlField) {
    try {
      normalizedBaseUrl = normalizeCrayoBaseUrl(baseUrl);
    } catch (err) {
      res.status(400).json({
        error: err instanceof Error ? err.message : 'Invalid Crayo API Base URL.',
      });
      return;
    }
  }

  const updated = await mutateDb((db) => {
    const u = db.users.find((item) => item.id === req.user!.id);
    if (!u) throw new Error('User not found.');
    if (hasNewKey) {
      const cleanKey = apiKey!.trim();
      u.crayoApiKeyEncrypted = encryptSecret(cleanKey);
      u.crayoKeyMasked = maskSecret(cleanKey);
    }
    if (normalizedBaseUrl) {
      u.crayoBaseUrl = normalizedBaseUrl;
    }
    return u;
  });
  res.json({ user: toPublicUser(updated) });
});

settingsRouter.post('/crayo-test', async (req: AuthedRequest, res) => {
  const { apiKey, baseUrl } = (req.body || {}) as {
    apiKey?: string;
    baseUrl?: string;
  };
  const effectiveKey =
    (apiKey && apiKey.trim()) ||
    decryptSecret(req.user!.crayoApiKeyEncrypted) ||
    process.env.CRAYO_API_KEY;

  if (!effectiveKey) {
    res.status(400).json({
      ok: false,
      message: 'No Crayo AI API key saved or entered yet.',
    });
    return;
  }

  const effectiveBaseUrl =
    typeof baseUrl === 'string' && baseUrl.trim()
      ? baseUrl.trim()
      : req.user!.crayoBaseUrl;

  const result = await testCrayoConnection(effectiveKey, effectiveBaseUrl);
  res.json(result);
});

settingsRouter.put('/remix-defaults', async (req: AuthedRequest, res) => {
  const body = req.body as Partial<RemixDefaults>;
  const updated = await mutateDb((db) => {
    const u = db.users.find((item) => item.id === req.user!.id);
    if (!u) throw new Error('User not found.');
    u.remixDefaults = {
      aspectRatio: body.aspectRatio || u.remixDefaults.aspectRatio,
      captionStyle: body.captionStyle || u.remixDefaults.captionStyle,
      autoIncludeMandatoryHashtags:
        typeof body.autoIncludeMandatoryHashtags === 'boolean'
          ? body.autoIncludeMandatoryHashtags
          : u.remixDefaults.autoIncludeMandatoryHashtags,
      autoIncludeRequiredCaption:
        typeof body.autoIncludeRequiredCaption === 'boolean'
          ? body.autoIncludeRequiredCaption
          : u.remixDefaults.autoIncludeRequiredCaption,
    };
    return u;
  });
  res.json({ user: toPublicUser(updated) });
});
