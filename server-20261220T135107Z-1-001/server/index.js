import http from 'http';
import path from 'path';
import fs from 'fs';
import express from 'express';
import cors from 'cors';
import cron from 'node-cron';
import dotenv from 'dotenv';
import { Server as SocketIOServer } from 'socket.io';
import { fileURLToPath } from 'url';
import { DB_PATH, runCleanup } from './db.js';
import { isPinEnabled, isValidSessionToken } from './auth.js';
import { createApiRouter } from './routes.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function resolveDistDir(explicitDir) {
  if (explicitDir && fs.existsSync(explicitDir)) return explicitDir;
  const distWeb = path.join(ROOT_DIR, 'dist-web');
  if (fs.existsSync(distWeb)) return distWeb;
  const distLegacy = path.join(ROOT_DIR, 'dist');
  if (fs.existsSync(path.join(distLegacy, 'index.html'))) return distLegacy;
  return distWeb;
}

/**
 * Start the embedded Kiga Ice-cream POS Express + Socket.IO + SQLite server.
 * Can be called directly from Node (`npm start`) or embedded inside Electron's main process.
 */
export function startServer({
  port = parseInt(process.env.PORT || '3001', 10) || 3001,
  distDir,
  host = '0.0.0.0',
} = {}) {
  const DIST_DIR = resolveDistDir(distDir);
  const app = express();

  // Required for running cleanly behind Cloudflare Tunnel (cloudflared) / HTTPS reverse proxy
  app.set('trust proxy', 1);

  app.use(
    cors({
      origin: true,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '2mb' }));

  const server = http.createServer(app);

  const io = new SocketIOServer(server, {
    cors: {
      origin: true,
      methods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      credentials: true,
    },
    transports: ['websocket', 'polling'],
    allowEIO3: true,
  });

  io.on('connection', (socket) => {
    const token = socket.handshake?.auth?.token || '';
    if (!isPinEnabled() || isValidSessionToken(token)) {
      socket.join('staff');
    }
    socket.on('join_staff', (providedToken) => {
      if (!isPinEnabled() || isValidSessionToken(providedToken)) {
        socket.join('staff');
      }
    });
    socket.on('ping_pos', () => {
      socket.emit('pong_pos', { time: Date.now() });
    });
  });

  // API Routes
  app.use('/api', createApiRouter(io));

  // Serve built React frontend in production / Electron
  if (fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
    app.use(express.static(DIST_DIR));
    // SPA fallback for /order/:tableNumber and Staff POS routes
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
        return next();
      }
      res.sendFile(path.join(DIST_DIR, 'index.html'));
    });
  } else {
    app.get('/', (_req, res) => {
      res.send(
        '<h1>Kiga Ice-cream POS Server is running</h1><p>Run <code>npm run build</code> for production UI or <code>npm run dev</code> for development.</p>'
      );
    });
  }

  // Run automatic 40-day transactional cleanup on EVERY server startup
  const startupCleanup = runCleanup({ retentionDays: 40 });
  console.log(`[40-Day Cleanup] Startup check complete: ${startupCleanup.summary}`);

  // Schedule automatic 40-day cleanup every 24 hours (daily at 03:30 AM IST)
  const cronTask = cron.schedule(
    '30 3 * * *',
    () => {
      const res = runCleanup({ retentionDays: 40 });
      console.log(`[40-Day Cleanup] Scheduled daily run complete: ${res.summary}`);
      io.to('staff').emit('cleanup_completed', res);
    },
    { timezone: 'Asia/Kolkata' }
  );

  // Also safety-net setInterval every 24h from startup
  const intervalHandle = setInterval(
    () => {
      const res = runCleanup({ retentionDays: 40 });
      console.log(`[40-Day Cleanup] 24h interval run complete: ${res.summary}`);
      io.to('staff').emit('cleanup_completed', res);
    },
    24 * 60 * 60 * 1000
  );
  intervalHandle.unref?.();

  const stop = () =>
    new Promise((resolve) => {
      try {
        cronTask.stop();
      } catch {
        // ignore
      }
      clearInterval(intervalHandle);
      io.close(() => {
        server.close(() => resolve());
      });
    });

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      console.log('');
      console.log('========================================================');
      console.log('  Kiga Ice-cream — Local Café POS & Table QR Ordering');
      console.log('========================================================');
      console.log(`  Local URL   : http://localhost:${port}`);
      console.log(`  SQLite DB   : ${DB_PATH}`);
      console.log(`  UI Assets   : ${DIST_DIR}`);
      console.log(`  Retention   : 40 days auto-expiry + VACUUM`);
      console.log(`  Cloudflare  : trust proxy enabled (point tunnel to :${port})`);
      console.log('========================================================');
      console.log('');
      resolve({ server, io, port, dbPath: DB_PATH, stop });
    });
  });
}

// Auto-start only when executed directly (`node server/index.js` / `npm start`)
const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(__filename);
if (isDirectRun) {
  startServer().catch((err) => {
    console.error('[Server] Fatal startup error:', err);
    process.exit(1);
  });
}
