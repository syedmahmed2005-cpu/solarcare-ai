// Small shared helpers used across the API (all modules):
// Pakistani phone numbers, Pakistan-time dates, safe search text and background tasks.
import { z } from 'zod';

// ---------- Phone numbers ----------

// Turns "0300 1234567", "+92 300-1234567" or "3001234567" into "923001234567" (WhatsApp format).
export function normalizePkPhone(input) {
  if (!input) return '';
  let digits = String(input).replace(/\D/g, '');
  if (digits.startsWith('0092')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = `92${digits.slice(1)}`;
  if (digits.length === 10 && digits.startsWith('3')) digits = `92${digits}`;
  return digits;
}

// True for a normalised Pakistani mobile number (923XXXXXXXXX).
export function isValidPkMobile(normalized) {
  return /^923\d{9}$/.test(normalized);
}

// Zod field for a required Pakistani mobile number, stored normalised.
export function pkPhoneField() {
  return z
    .string({ error: 'Phone number is required' })
    .trim()
    .transform(normalizePkPhone)
    .refine(isValidPkMobile, { error: 'Enter a Pakistani mobile number like 0300 1234567' });
}

// Zod field for a new password: 8–72 characters with at least one letter and one number.
export function passwordField() {
  return z
    .string({ error: 'Password is required' })
    .min(8, { error: 'Password must be at least 8 characters' })
    .max(72, { error: 'Password must be at most 72 characters' })
    .regex(/[A-Za-z]/, { error: 'Password must contain a letter' })
    .regex(/\d/, { error: 'Password must contain a number' });
}

// ---------- Dates (Pakistan time, UTC+5, no daylight saving) ----------

const ymdFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit' });

// Returns today's date in Pakistan as "YYYY-MM-DD", optionally shifted by whole days.
export function pkDateString(offsetDays = 0) {
  return ymdFormatter.format(new Date(Date.now() + offsetDays * 86400000));
}

// Stores a calendar date as noon Pakistan time so it never shifts a day in other time zones.
export function pkDateFromString(value) {
  return new Date(`${value}T12:00:00+05:00`);
}

// "Now" for n8n due lists: the ?now= ISO time when a test webhook passes one, else the real time.
export function requestNow(req) {
  const now = req.query?.now ? new Date(req.query.now) : new Date();
  return Number.isNaN(now.getTime()) ? new Date() : now;
}

// n8n admin alerts (overdue tickets / visits) repeat an item at most once per this many hours.
export const ALERT_REPEAT_HOURS = 12;

// ---------- Misc ----------

// Escapes user text so it can be used safely inside a RegExp search.
export function escapeRegex(text) {
  return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// Runs a task without making the request wait for it (used for emails); errors are only logged.
export function runInBackground(promise, label) {
  promise.catch((err) => console.error(`[background] ${label}:`, err.message));
}

// "Thu, 17 Dec" in Pakistan time (WhatsApp messages).
export function pkShortDate(d) {
  if (!d) return '';
  const part = (options) => new Date(d).toLocaleDateString('en-GB', { ...options, timeZone: 'Asia/Karachi' });
  return `${part({ weekday: 'short' })}, ${part({ day: 'numeric' })} ${part({ month: 'short' })}`;
}

// "3:00 PM" in Pakistan time (WhatsApp messages).
export const pkClock = (d) =>
  d ? new Date(d).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Karachi' }).replace(/\s/g, ' ') : '';
