import fs from 'fs';
import path from 'path';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env';
import {
  MAPUA_INTRAMUROS_DESTINATION,
  MAPUA_DEPARTMENTS,
  MIN_ADVANCE_BOOKING_HOURS,
} from './config/constants';
import { TICKET_TIERS } from './config/ticketTiers';
import { errorHandler } from './middleware/errorHandler';
import authRoutes from './routes/authRoutes';
import userRoutes from './routes/userRoutes';
import tripRoutes from './routes/tripRoutes';
import bookingRoutes from './routes/bookingRoutes';
import walletRoutes from './routes/walletRoutes';
import ratingRoutes from './routes/ratingRoutes';
import chatRoutes from './routes/chatRoutes';
import adminRoutes from './routes/adminRoutes';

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

  app.use(
    helmet({
      crossOriginEmbedderPolicy: false,
      contentSecurityPolicy: frontendDistDir
        ? {
            directives: {
              defaultSrc: ["'self'"],
              scriptSrc: ["'self'", "'unsafe-inline'"],
              styleSrc: ["'self'", "'unsafe-inline'", 'https://unpkg.com'],
              imgSrc: [
                "'self'",
                'data:',
                'blob:',
                'https://*.basemaps.cartocdn.com',
                'https://*.arcgisonline.com',
                'https://server.arcgisonline.com',
                'https://tile.openstreetmap.org',
                'https://unpkg.com',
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
              ],
              fontSrc: ["'self'", 'data:'],
              objectSrc: ["'none'"],
              baseUri: ["'self'"],
              frameAncestors: ["'self'"],
            },
          }
        : undefined,
    })
  );

  app.use(
    cors({
      origin(origin, callback) {
        if (!origin) return callback(null, true);
        if (env.frontendOrigins.includes(origin) || env.frontendOrigins.includes('*')) {
          return callback(null, true);
        }
        return callback(new Error(`CORS origin blocked: ${origin}`));
      },
      credentials: true,
    })
  );
  app.use(express.json({ limit: '3mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'CardiRide API',
      environment: env.nodeEnv,
      destination: MAPUA_INTRAMUROS_DESTINATION,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/meta', (_req, res) => {
    res.json({
      destination: MAPUA_INTRAMUROS_DESTINATION,
      departments: MAPUA_DEPARTMENTS,
      allowedDomains: ['mymail.mapua.edu.ph', 'mapua.edu.ph'],
      minAdvanceBookingHours: MIN_ADVANCE_BOOKING_HOURS,
      ticketTiers: TICKET_TIERS,
    });
  });

  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/trips', tripRoutes);
  app.use('/api/bookings', bookingRoutes);
  app.use('/api/wallet', walletRoutes);
  app.use('/api/ratings', ratingRoutes);
  app.use('/api/chat', chatRoutes);
  app.use('/api/admin', adminRoutes);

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
