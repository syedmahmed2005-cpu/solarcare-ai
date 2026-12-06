// MongoDB connection for the API, the seed script and the service check.
// Also contains the DNS fallback: on some Windows networks Node only sees 127.0.0.1 as DNS
// server and Atlas "mongodb+srv://" lookups fail with "querySrv ECONNREFUSED".
import dns from 'node:dns';
import mongoose from 'mongoose';
import { config } from './env.js';

const PUBLIC_DNS = ['8.8.8.8', '1.1.1.1'];

// Switches Node to public DNS only when it has nothing but loopback DNS servers (no-op on Railway).
export function applyDnsFallback() {
  const current = dns.getServers();
  const onlyLoopback = current.every((server) => /^(127\.|::1$|\[::1\])/.test(server));
  if (current.length && !onlyLoopback) return null;
  dns.setServers(PUBLIC_DNS);
  return `Node DNS only had [${current.join(', ') || 'none'}], using ${PUBLIC_DNS.join(', ')} instead`;
}

// Connects to MongoDB Atlas (applying the DNS fallback first).
export async function connectDB() {
  const dnsNote = applyDnsFallback();
  if (dnsNote) console.log(`[db] ${dnsNote}`);

  mongoose.set('strictQuery', true);
  await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 15000 });
  console.log(`[db] connected to MongoDB database "${mongoose.connection.db.databaseName}"`);

  mongoose.connection.on('disconnected', () => console.warn('[db] disconnected'));
  mongoose.connection.on('reconnected', () => console.log('[db] reconnected'));
  return mongoose.connection;
}

// Closes the MongoDB connection (used by scripts).
export async function disconnectDB() {
  await mongoose.disconnect();
}
