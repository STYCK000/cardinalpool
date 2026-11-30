import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { env } from './config/env';
import { MAPUA_INTRAMUROS_DESTINATION, MAPUA_DEPARTMENTS, MIN_ADVANCE_BOOKING_HOURS } from './config/constants';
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

export function createApp() {
  const app = express();

  app.use(helmet());
  app.use(
    cors({
      origin: env.frontendUrl,
      credentials: true,
    })
  );
  app.use(express.json({ limit: '3mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'CardiRide API',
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

  app.use(errorHandler);
  return app;
}
