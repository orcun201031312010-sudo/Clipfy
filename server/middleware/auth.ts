import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import type { User } from '../../shared/types';
import {
  appendActivity,
  getDbSnapshot,
  mutateDb,
  seedStarterWorkspaceForUser,
} from '../db';
import { verifySessionToken } from '../vault';

// Load projectId from firebase-applet-config.json for verifyIdToken() (no IAM needed)
let firebaseProjectId: string | undefined;
try {
  const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(configPath)) {
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as {
      projectId?: string;
    };
    if (parsed.projectId && parsed.projectId !== 'remixed-project-id') {
      firebaseProjectId = parsed.projectId;
    }
  }
} catch {
  firebaseProjectId = undefined;
}

if (firebaseProjectId && getApps().length === 0) {
  initializeApp({ projectId: firebaseProjectId });
}

export interface AuthedRequest extends Request {
  user?: User;
}

export async function verifyFirebaseBearerToken(idToken: string): Promise<User | null> {
  if (!firebaseProjectId) return null;
  try {
    const adminApp = getApp();
    const decoded = await getAuth(adminApp).verifyIdToken(idToken);
    const uid = decoded.uid;
    const email = (decoded.email || `${uid}@firebase.user`).toLowerCase();
    const name = decoded.name || email.split('@')[0] || 'Creator';

    const dbSnap = getDbSnapshot();
    const existing = dbSnap.users.find((u) => u.id === uid || u.email === email);
    if (existing) return existing;

    // Create user record atomically on first verified Firebase sign-in
    const created = await mutateDb((db) => {
      const again = db.users.find((u) => u.id === uid || u.email === email);
      if (again) return again;

      const isFirstOrOwner =
        db.users.length === 0 || email === 'marioalexx2010@gmail.com';
      const newUser: User = {
        id: uid,
        email,
        name,
        passwordHash: '',
        is_admin: isFirstOrOwner,
        credits: isFirstOrOwner ? 100 : 10,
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
        title: isFirstOrOwner
          ? 'Admin Workspace Activated via Google Sign-In'
          : 'Creator Account Created via Google Sign-In',
        detail: `Provisioned ${newUser.credits} starting credits for ${email}.`,
        creditsDelta: newUser.credits,
      });
      return newUser;
    });

    return created;
  } catch {
    return null;
  }
}

export async function requireAuth(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization || '';
  const bearer = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

  if (!bearer) {
    res.status(401).json({ error: 'Authentication required. Missing Bearer token.' });
    return;
  }

  // 1. Try Clipfy signed HMAC session token
  const sessionPayload = verifySessionToken(bearer);
  if (sessionPayload) {
    const db = getDbSnapshot();
    const user = db.users.find((u) => u.id === sessionPayload.userId);
    if (!user) {
      res.status(401).json({ error: 'Session user not found.' });
      return;
    }
    req.user = user;
    next();
    return;
  }

  // 2. Try Firebase Auth ID token
  const firebaseUser = await verifyFirebaseBearerToken(bearer);
  if (firebaseUser) {
    req.user = firebaseUser;
    next();
    return;
  }

  res.status(401).json({ error: 'Invalid or expired authentication token.' });
}

export function requireAdmin(
  req: AuthedRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (!req.user.is_admin) {
    res.status(403).json({ error: 'Admin privileges required for this action.' });
    return;
  }
  next();
}
