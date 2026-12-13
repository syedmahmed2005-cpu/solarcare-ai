// API entry point (npm run dev / npm start): connects to MongoDB, then starts the
// Express app from app.js on PORT.
import { config } from './config/env.js';
import { connectDB } from './config/db.js';
import app from './app.js';
import { reconcileQuotePaymentStatuses } from './services/quoteStatus.js';

// Connects to MongoDB, then listens on PORT.
async function start() {
  try {
    await connectDB();
  } catch (err) {
    console.error('[db] could not connect to MongoDB:', err.message);
    console.error('Check MONGODB_URI in server/.env and the Atlas IP access list.');
    process.exit(1);
  }

  try {
    const quotes = await reconcileQuotePaymentStatuses();
    if (quotes.ordered || quotes.paymentPending) {
      console.log(`[db] corrected quote payment states: ${quotes.paymentPending} awaiting advance, ${quotes.ordered} ordered`);
    }
  } catch (err) {
    console.warn(`[db] could not reconcile quote payment states: ${err.message}`);
  }

  const server = app.listen(config.port, () => {
    console.log(`[api] SolarCare API listening on port ${config.port}, routes under /api (${config.nodeEnv})`);
  });

  server.on('error', (err) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`[api] port ${config.port} is already in use. Stop the other process or change PORT in server/.env.`);
    } else {
      console.error('[api] server error:', err);
    }
    process.exit(1);
  });
}

start();
