// Express application for the SolarCare API: security headers, CORS for the React client,
// JSON parsing, one router per module (all under /api) and the central error handler.
// server.js connects to MongoDB and starts this app.
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import mongoose from 'mongoose';
import { config } from './config/env.js';
import { notFound, errorHandler } from './middleware/errorHandler.js';
import authRoutes from './routes/auth.routes.js';
import packagesRoutes from './routes/packages.routes.js';
import settingsRoutes from './routes/settings.routes.js';
import quotesRoutes from './routes/quotes.routes.js';
import ordersRoutes from './routes/orders.routes.js';
import inventoryRoutes from './routes/inventory.routes.js';
import techniciansRoutes from './routes/technicians.routes.js';
import ticketsRoutes from './routes/tickets.routes.js';
import warrantiesRoutes from './routes/warranties.routes.js';
import reviewsRoutes from './routes/reviews.routes.js';
import customersRoutes from './routes/customers.routes.js';
import dashboardRoutes from './routes/dashboard.routes.js';
import knowledgeRoutes from './routes/knowledge.routes.js';
import assistantRoutes from './routes/assistant.routes.js';
import whatsappRoutes from './routes/whatsapp.routes.js';
import notificationsRoutes from './routes/notifications.routes.js';

const app = express();

app.set('trust proxy', 1); // Railway (and Vercel's browser traffic) reach the API through one proxy
app.use(helmet());
app.use(
  cors({
    // Allow tools without an Origin header (curl, n8n) and the configured client URLs.
    origin(origin, callback) {
      callback(null, !origin || config.clientUrls.includes(origin));
    },
    credentials: true,
  }),
);
app.use(express.json({
  limit: '1mb',
  // Chatwoot signs the exact request bytes. Keep them only for its webhook; all other
  // routes continue to receive the normal parsed JSON body without retaining a copy.
  verify(req, res, buffer) {
    if (req.originalUrl?.startsWith('/api/webhooks/chatwoot')) req.rawBody = Buffer.from(buffer);
  },
}));
app.use(express.urlencoded({ extended: true }));
if (!config.isProd) app.use(morgan('dev'));

// Health check used by hosting and the service check.
app.get('/api/health', (req, res) => {
  res.json({ success: true, status: 'ok', db: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected', time: new Date().toISOString() });
});

// Each module router defines its full paths (e.g. /customer/orders, /admin/orders).
app.use('/api', authRoutes);
app.use('/api', packagesRoutes);
app.use('/api', settingsRoutes);
app.use('/api', quotesRoutes);
app.use('/api', ordersRoutes);
app.use('/api', inventoryRoutes);
app.use('/api', techniciansRoutes);
app.use('/api', ticketsRoutes);
app.use('/api', warrantiesRoutes);
app.use('/api', reviewsRoutes);
app.use('/api', customersRoutes);
app.use('/api', dashboardRoutes);
app.use('/api', knowledgeRoutes);
app.use('/api', assistantRoutes);
app.use('/api', whatsappRoutes);
app.use('/api', notificationsRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;
