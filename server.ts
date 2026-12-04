import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { authRouter, settingsRouter } from './server/routes/authAndSettings';
import {
  activitiesRouter,
  campaignsRouter,
  copilotRouter,
} from './server/routes/campaignsAndCopilot';
import {
  adminRouter,
  remixRouter,
  uploadsRouter,
} from './server/routes/remixAndAdmin';

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));

  // API routes
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'clipfy-creator-os' });
  });

  app.use('/api/auth', authRouter);
  app.use('/api/settings', settingsRouter);
  app.use('/api/campaigns', campaignsRouter);
  app.use('/api/copilot', copilotRouter);
  app.use('/api/activities', activitiesRouter);
  app.use('/api/remix', remixRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api/uploads', uploadsRouter);

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd || !fs.existsSync(distDir)) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Clipfy Creator OS listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
