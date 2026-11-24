// Express application: security headers, CORS for the React client, JSON parsing,
// API routes and the central error handler. server.js starts it.
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import mongoose from 'mongoose';
import { config } from './config/env.js';
import authRoutes from './routes/auth.routes.js';
import publicRoutes from './routes/public.routes.js';
import customerRouter from './routes/customer.routes.js';
import adminRouter from './routes/admin.routes.js';
import { technicianRouter } from './routes/area.routes.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';

const app = express();

app.set('trust proxy', 1); // Render sits behind a proxy
app.use(helmet());
app.use(
  cors({
    origin(origin, callback) {
      // Allow tools without an Origin header (curl, n8n) and the configured client URLs.
      if (!origin || config.clientUrls.includes(origin)) return callback(null, true);
      return callback(null, false);
    },
    credentials: true,
  }),
);
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
if (!config.isProd) app.use(morgan('dev'));

app.get('/api/health', (req, res) => {
  res.json({
    success: true,
    status: 'ok',
    db: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected',
    time: new Date().toISOString(),
  });
});

app.use('/api/auth', authRoutes);
app.use('/api', publicRoutes);
app.use('/api/customer', customerRouter);
app.use('/api/technician', technicianRouter);
app.use('/api/admin', adminRouter);

app.use(notFound);
app.use(errorHandler);

export default app;
