// MongoDB connection. applyDnsFallback() must run before mongoose.connect()
// so Atlas "mongodb+srv://" lookups work on machines where Node only sees loopback DNS.
import mongoose from 'mongoose';
import { config } from './env.js';
import { applyDnsFallback } from './dns.js';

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

export async function disconnectDB() {
  await mongoose.disconnect();
}
