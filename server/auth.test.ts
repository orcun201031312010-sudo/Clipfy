import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';

test('auth endpoints always return { user, token } with valid user.id and structured JSON errors on failure', async () => {
  const originalCwd = process.cwd();
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'clipfy-auth-test-'));

  try {
    process.chdir(tmpDir);

    const { authRouter } = await import('./routes/authAndSettings');
    const { toPublicUser } = await import('./db');

    const app = express();
    app.use(express.json({ limit: '1mb' }));
    app.use('/api/auth', authRouter);
    app.use('/api', (_req, res) => {
      res.status(404).json({ error: 'API endpoint not found.' });
    });
    app.use(
      '/api',
      (
        err: unknown,
        _req: express.Request,
        res: express.Response,
        next: express.NextFunction
      ) => {
        if (res.headersSent) return next(err);
        const status =
          typeof (err as { status?: number })?.status === 'number'
            ? (err as { status: number }).status
            : 500;
        const message = err instanceof Error ? err.message : 'Internal server error.';
        res.status(status).json({ error: message });
      }
    );

    const server = await new Promise<import('node:http').Server>((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });

    try {
      const { port } = server.address() as AddressInfo;
      const base = `http://127.0.0.1:${port}`;

      // 1. Register returns 201 { token, user: { id, ... } }
      const regRes = await fetch(`${base}/api/auth/register`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Test Creator',
          email: 'creator@test.local',
          password: 'password123',
        }),
      });
      assert.equal(regRes.status, 201);
      const regJson = (await regRes.json()) as { token?: string; user?: { id?: string; email?: string } };
      assert.ok(regJson.token && regJson.token.length > 10);
      assert.ok(regJson.user?.id);
      assert.equal(regJson.user?.email, 'creator@test.local');

      // 2. Login returns 200 { token, user: { id, ... } }
      const loginRes = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'creator@test.local',
          password: 'password123',
        }),
      });
      assert.equal(loginRes.status, 200);
      const loginJson = (await loginRes.json()) as { token?: string; user?: { id?: string } };
      assert.ok(loginJson.token);
      assert.equal(loginJson.user?.id, regJson.user?.id);

      // 3. Invalid login returns 401 JSON { error }
      const badLoginRes = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: 'creator@test.local',
          password: 'wrong-password',
        }),
      });
      assert.equal(badLoginRes.status, 401);
      const badLoginJson = (await badLoginRes.json()) as { error?: string; user?: unknown };
      assert.ok(badLoginJson.error);
      assert.equal(badLoginJson.user, undefined);

      // 4. Malformed JSON body returns structured JSON error instead of HTML
      const badJsonRes = await fetch(`${base}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{not-valid-json',
      });
      assert.equal(badJsonRes.status, 400);
      const badJsonPayload = (await badJsonRes.json()) as { error?: string };
      assert.ok(badJsonPayload.error);

      // 5. /api/auth/google and /api/auth/firebase return 400/401 JSON on missing or invalid token
      const missingGoogleRes = await fetch(`${base}/api/auth/google`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      assert.equal(missingGoogleRes.status, 400);
      const missingGoogleJson = (await missingGoogleRes.json()) as { error?: string };
      assert.ok(missingGoogleJson.error);

      const invalidGoogleRes = await fetch(`${base}/api/auth/google`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken: 'not-a-valid-firebase-token' }),
      });
      assert.equal(invalidGoogleRes.status, 401);
      const invalidGoogleJson = (await invalidGoogleRes.json()) as { error?: string };
      assert.ok(invalidGoogleJson.error);

      // 6. GET /api/auth/me validates Bearer token and returns { user: { id, ... } }
      const unauthMe = await fetch(`${base}/api/auth/me`);
      assert.equal(unauthMe.status, 401);
      const unauthMeJson = (await unauthMe.json()) as { error?: string };
      assert.ok(unauthMeJson.error);

      const meRes = await fetch(`${base}/api/auth/me`, {
        headers: { Authorization: `Bearer ${loginJson.token}` },
      });
      assert.equal(meRes.status, 200);
      const meJson = (await meRes.json()) as { user?: { id?: string } };
      assert.equal(meJson.user?.id, regJson.user?.id);

      // 7. Unknown /api endpoint returns 404 JSON { error }, never HTML
      const unknownApiRes = await fetch(`${base}/api/auth/does-not-exist`, {
        method: 'POST',
      });
      assert.equal(unknownApiRes.status, 404);
      const unknownApiJson = (await unknownApiRes.json()) as { error?: string };
      assert.ok(unknownApiJson.error);

      // 8. toPublicUser normalizes missing remixDefaults and rejects missing id
      assert.throws(() => toPublicUser({} as never));
      const normalized = toPublicUser({
        id: 'u_norm',
        email: 'a@b.com',
        name: 'Norm',
        passwordHash: 'secret',
        is_admin: false,
        credits: 5,
        personalCrStatus: 'not_connected',
        createdAt: new Date().toISOString(),
      } as never);
      assert.equal(normalized.id, 'u_norm');
      assert.equal(normalized.remixDefaults.aspectRatio, '9:16');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  } finally {
    process.chdir(originalCwd);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
