import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { getDatabaseSummary, getDb, pruneExpiredSessions } from './server/db.ts';
import { authRouter } from './server/routes/auth.ts';
import { inquiriesRouter } from './server/routes/inquiries.ts';
import { orgRouter } from './server/routes/org.ts';
import { ownerRouter } from './server/routes/owner.ts';
import { runsRouter } from './server/routes/runs.ts';

const PORT = Number(process.env.PORT ?? 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer(): Promise<void> {
  // Initialize SQLite relational schema and purge stale sessions on boot
  getDb();
  pruneExpiredSessions();
  setInterval(() => {
    try {
      pruneExpiredSessions();
    } catch {
      // Non-fatal periodic maintenance
    }
  }, 60 * 60 * 1000).unref();

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '1mb' }));

  // Health & schema readiness probe (non-sensitive summary only)
  app.get('/api/health', (_req, res) => {
    try {
      const summary = getDatabaseSummary();
      res.json({
        status: 'ok',
        tables: summary.tables.length,
      });
    } catch (error) {
      console.error('Health check failed:', error);
      res.status(500).json({ status: 'error' });
    }
  });

  // Modular API routes
  app.use('/api/auth', authRouter);
  app.use('/api/inquiries', inquiriesRouter);
  app.use('/api/runs', runsRouter);
  app.use('/api/owner', ownerRouter);
  app.use('/api/org', orgRouter);

  // Return JSON 404 for unknown /api/* paths rather than SPA HTML fallback
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        index: false,
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use(express.static(distDir, { index: false, maxAge: '1h' }));
    app.get('/{*splat}', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(indexFile);
      } else {
        res.status(503).send('Application build not found.');
      }
    });
  }

  // Centralized sanitized error handler
  app.use(
    (
      err: unknown,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      console.error('Unhandled server error:', err);
      if (res.headersSent) return;
      res.status(500).json({ error: 'An unexpected server error occurred.' });
    }
  );

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Cognitive Arena server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Cognitive Arena server:', err);
  process.exit(1);
});
