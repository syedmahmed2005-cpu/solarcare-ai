// Entry point: connect to MongoDB, then start the HTTP server.
import { config } from './config/env.js';
import { connectDB } from './config/db.js';
import app from './app.js';

async function start() {
  try {
    await connectDB();
  } catch (err) {
    console.error('[db] could not connect to MongoDB:', err.message);
    console.error('Check MONGODB_URI in server/.env and the Atlas IP access list.');
    process.exit(1);
  }

  const server = app.listen(config.port, () => {
    console.log(`[api] SolarCare API listening on http://localhost:${config.port}/api (${config.nodeEnv})`);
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
