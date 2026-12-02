import fs from 'fs';
import path from 'path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env';
import { query } from './config/db';
import {
  MAPUA_INTRAMUROS_DESTINATION,
  MAPUA_DEPARTMENTS,
  MIN_ADVANCE_BOOKING_HOURS,
} from './config/constants';
import { TICKET_TIERS } from './config/ticketTiers';
import { AppError, errorHandler } from './middleware/errorHandler';
import { apiLimiter } from './middleware/rateLimit';
import authRoutes from './routes/authRoutes';
import userRoutes from './routes/userRoutes';
import tripRoutes from './routes/tripRoutes';
import bookingRoutes from './routes/bookingRoutes';
import walletRoutes from './routes/walletRoutes';
import ratingRoutes from './routes/ratingRoutes';
import chatRoutes from './routes/chatRoutes';
import adminRoutes from './routes/adminRoutes';
import supportRoutes from './routes/supportRoutes';

function resolveFrontendDistDir(): string | null {
  const candidates = [
    path.resolve(__dirname, '../../frontend/dist'),
    path.resolve(__dirname, '../../../frontend/dist'),
    path.resolve(process.cwd(), 'frontend/dist'),
    path.resolve(process.cwd(), '../frontend/dist'),
  ];
  for (const dir of candidates) {
    if (fs.existsSync(path.join(dir, 'index.html'))) {
      return dir;
    }
  }
  return null;
}

export function createApp() {
  const app = express();

  // Trust first reverse proxy (Render, Railway, Fly.io, Nginx, Cloudflare)
  app.set('trust proxy', 1);

  const frontendDistDir =
    env.serveFrontend || env.isProduction ? resolveFrontendDistDir() : null;

  const isHttpsFrontend = env.isProduction && env.frontendUrl.startsWith('https://');

  app.use(
    helmet({
      crossOriginEmbedderPolicy: false,
      contentSecurityPolicy: frontendDistDir
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'"],
              styleSrc: ["'self'", "'unsafe-inline'"],
              imgSrc: [
                "'self'",
                'data:',
                'blob:',
                'https://*.basemaps.cartocdn.com',
                'https://*.arcgisonline.com',
                'https://server.arcgisonline.com',
                'https://tile.openstreetmap.org',
                'https://*.tile.openstreetmap.org',
              ],
              connectSrc: [
                "'self'",
                'ws:',
                'wss:',
                'https://router.project-osrm.org',
                'https://photon.komoot.io',
                'https://nominatim.openstreetmap.org',
                'https://*.basemaps.cartocdn.com',
                'https://*.arcgisonline.com',
                ...env.frontendOrigins.filter((o) => o.startsWith('http')),
              ],
              fontSrc: ["'self'", 'data:'],
              objectSrc: ["'none'"],
              baseUri: ["'self'"],
              frameAncestors: ["'self'"],
              upgradeInsecureRequests: isHttpsFrontend ? [] : null,
            },
          }
        : undefined,
    })
  );

  // Per-request CORS middleware supporting same-origin Host in single-container deployments
  app.use((req, res, next) => {
    const corsMiddleware = cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        const normalized = origin.trim().replace(/\/+$/, '');
        if (env.frontendOrigins.includes(normalized) || env.frontendOrigins.includes('*')) {
          return callback(null, true);
        }
        // Automatically allow same-origin requests when serving frontend & API from one host
        const reqHost = req.get('host');
        if (frontendDistDir && reqHost) {
          try {
            const parsedOrigin = new URL(normalized);
            if (parsedOrigin.host === reqHost) {
              return callback(null, true);
            }
          } catch {
            // fall through to reject
          }
        }
        return callback(new AppError(403, 'CORS_ORIGIN_BLOCKED', `Origin not allowed: ${origin}`));
      },
      credentials: true,
    });
    corsMiddleware(req, res, next);
  });

  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', async (_req, res) => {
    try {
      await query('SELECT 1');
      res.json({
        status: 'ok',
        database: 'connected',
        service: 'CardiRide API',
        environment: env.nodeEnv,
        destination: MAPUA_INTRAMUROS_DESTINATION,
        timestamp: new Date().toISOString(),
      });
    } catch (err) {
      console.error('[Health] PostgreSQL ping failed:', (err as Error).message);
      res.status(503).json({
        status: 'degraded',
        database: 'disconnected',
        service: 'CardiRide API',
        timestamp: new Date().toISOString(),
      });
    }
  });

  app.get('/api/meta', (_req, res) => {
    res.json({
      destination: MAPUA_INTRAMUROS_DESTINATION,
      departments: MAPUA_DEPARTMENTS,
      allowedDomains: ['mymail.mapua.edu.ph', 'mapua.edu.ph'],
      minAdvanceBookingHours: MIN_ADVANCE_BOOKING_HOURS,
      requireVerifiedDriverToPost: env.requireVerifiedDriverToPost,
      ticketTiers: TICKET_TIERS,
    });
  });

  app.use('/api', apiLimiter);
  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/trips', tripRoutes);
  app.use('/api/bookings', bookingRoutes);
  app.use('/api/wallet', walletRoutes);
  app.use('/api/ratings', ratingRoutes);
  app.use('/api/chat', chatRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/support', supportRoutes);

  // Serve built SPA bundle in single-service production deployments (SERVE_FRONTEND=true)
  if (frontendDistDir) {
    const assetsDir = path.join(frontendDistDir, 'assets');
    if (fs.existsSync(assetsDir)) {
      app.use(
        '/assets',
        express.static(assetsDir, {
          maxAge: '1y',
          immutable: true,
        })
      );
    }
    app.use(
      express.static(frontendDistDir, {
        index: false,
        maxAge: '1h',
      })
    );
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
        return next();
      }
      res.setHeader('Cache-Control', 'no-cache');
      return res.sendFile(path.join(frontendDistDir, 'index.html'));
    });
  }

  app.use(errorHandler);
  return app;
}
