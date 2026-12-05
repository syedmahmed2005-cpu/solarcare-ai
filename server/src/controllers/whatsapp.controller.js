// WhatsApp module controller. All WhatsApp is sent by n8n (shared "Send WhatsApp" sub-workflow);
// the backend only answers "may this number get a message?" (can-send) and keeps the log of
// every message in Notification (channel "whatsapp"), shown on the admin WhatsApp Outbox page.
// It also tells the incoming WhatsApp workflow which visit a customer's location pin is for.
import Notification from '../models/Notification.js';
import Appointment from '../models/Appointment.js';
import User from '../models/User.js';
import { config } from '../config/env.js';
import { normalizePkPhone, isValidPkMobile, pkDateString, escapeRegex } from '../utils/helpers.js';

const STATUSES = ['queued', 'sent', 'failed', 'skipped'];
const MODES = ['dry-run', 'live'];

// Demo / placeholder numbers that must never get a real message: 923000000xxx (seed accounts),
// one digit repeated, or 123456789-style sequences after the 923 prefix.
export function isPlaceholderNumber(phone) {
  return /^923(0{6}\d{3}|(\d)\2{8}|123456789|012345678)$/.test(phone);
}

// "923001234567" -> "+92 300 ***4567" for lists (full numbers stay in the database).
const maskNumber = (phone) => (/^92\d{10}$/.test(phone || '') ? `+92 ${phone.slice(2, 5)} ***${phone.slice(-4)}` : phone || '—');

// WAHA chat id of a Pakistani mobile number.
const chatIdOf = (phone) => `${phone}@c.us`;

// Start of today in Pakistan time.
const startOfPkDay = () => new Date(`${pkDateString()}T00:00:00+05:00`);

// The user (if any) who owns this WhatsApp number.
const userByPhone = (phone) => User.findOne({ phone }, 'name role whatsappOptOut').lean();

// =====================================================================
// Internal (n8n)
// =====================================================================

// GET /api/internal/whatsapp/can-send?to=923XXXXXXXXX&mode=dry-run|live — may this number get a
// message? Checks the format, placeholder numbers, opt-out, the allowlist (live only) and the
// daily cap (per mode). An unknown mode is treated as live, the stricter case.
export async function canSend(req, res) {
  const mode = req.query.mode === 'dry-run' ? 'dry-run' : 'live';
  const to = normalizePkPhone(String(req.query.to || ''));
  const dailyCap = config.whatsapp.dailyCap;
  const sentToday = await Notification.countDocuments({ channel: 'whatsapp', mode, status: 'sent', createdAt: { $gte: startOfPkDay() } });
  const user = isValidPkMobile(to) ? await userByPhone(to) : null;

  // The first rule that fails decides the answer.
  let reason = null;
  if (!isValidPkMobile(to)) reason = 'invalid_number';
  else if (isPlaceholderNumber(to)) reason = 'placeholder_number';
  else if (user?.whatsappOptOut) reason = 'opted_out';
  else if (mode === 'live' && !config.whatsapp.allowlist.map(normalizePkPhone).includes(to)) reason = 'not_on_allowlist';
  else if (sentToday >= dailyCap) reason = 'daily_cap_reached';

  const messages = {
    invalid_number: 'Not a Pakistani mobile number (923XXXXXXXXX).',
    placeholder_number: 'This is a demo/placeholder number.',
    opted_out: 'The customer opted out of WhatsApp messages.',
    not_on_allowlist: 'Live mode only sends to numbers in WHATSAPP_ALLOWLIST.',
    daily_cap_reached: `The daily cap of ${dailyCap} ${mode} messages is reached.`,
  };
  res.json({
    success: true,
    allowed: !reason,
    reason,
    message: reason ? messages[reason] : 'OK to send.',
    to,
    chatId: isValidPkMobile(to) ? chatIdOf(to) : null,
    mode,
    recipient: user ? { name: user.name, role: user.role } : null,
    sentToday,
    dailyCap,
  });
}

// A location pin is forwarded only while the visit is open and the request is under 12 hours old.
const LOCATION_REQUEST_HOURS = 12;

// GET /api/internal/whatsapp/awaiting-location?phone=923XXXXXXXXX — is this customer's location pin
// expected for a visit (asked in the ETA message)? Returns the visit and the technician to forward it to.
export async function awaitingLocation(req, res) {
  const phone = normalizePkPhone(String(req.query.phone || ''));
  const user = isValidPkMobile(phone) ? await User.findOne({ phone }, 'name phone awaitingLocationFor').lean() : null;
  const pending = user?.awaitingLocationFor;
  const fresh = pending?.appointment && pending.requestedAt > new Date(Date.now() - LOCATION_REQUEST_HOURS * 3600000);
  const job = fresh
    ? await Appointment.findOne({ _id: pending.appointment, status: { $in: ['scheduled', 'en_route', 'in_progress'] } })
        .populate('technician', 'name phone')
        .populate('order', 'orderId')
        .populate('ticket', 'ticketId')
        .lean()
    : null;
  if (!job) return res.json({ success: true, waiting: false });
  res.json({
    success: true,
    waiting: true,
    appointmentId: job._id,
    reference: job.ticket?.ticketId || job.order?.orderId || '',
    type: job.type === 'service' ? 'Service visit' : 'Installation',
    requestedAt: pending.requestedAt,
    customer: { name: user.name, phone: user.phone },
    technician: { name: job.technician?.name || '', phone: job.technician?.phone || null },
  });
}

// POST /api/internal/whatsapp/outbox — n8n logs one message: a dry-run message, a skipped one
// (with the can-send reason) or the result of a live send.
export async function logOutboxMessage(req, res) {
  const { to: rawTo, chatId, text, mediaUrl, event, mode, status, error, sourceWorkflow, providerId } = req.body;
  const to = normalizePkPhone(rawTo) || rawTo;
  const user = isValidPkMobile(to) ? await userByPhone(to) : null;
  const message = await Notification.create({
    user: user?._id,
    channel: 'whatsapp',
    type: event,
    to,
    chatId: chatId || (isValidPkMobile(to) ? chatIdOf(to) : undefined),
    text,
    mediaUrl,
    mode,
    status,
    error,
    sourceWorkflow,
    providerId,
  });
  res.status(201).json({ success: true, id: message._id, status: message.status, mode: message.mode });
}

// =====================================================================
// Admin interface
// =====================================================================

// GET /api/admin/whatsapp/outbox?event=&status=&mode=&q= — the latest 200 WhatsApp messages,
// with counts per status and mode and the list of events for the filters.
export async function listOutbox(req, res) {
  const { event, status, mode, q } = req.query;
  const filter = { channel: 'whatsapp' };
  if (event) filter.type = String(event);
  if (STATUSES.includes(status)) filter.status = status;
  if (MODES.includes(mode)) filter.mode = mode;
  if (q && String(q).trim()) {
    const search = new RegExp(escapeRegex(String(q).trim()), 'i');
    const users = await User.find({ $or: [{ name: search }, { phone: search }] }, '_id').lean();
    filter.$or = [{ to: search }, { text: search }, { user: { $in: users.map((u) => u._id) } }];
  }

  const [messages, byStatus, byMode, events] = await Promise.all([
    Notification.find(filter).sort({ createdAt: -1 }).limit(200).populate('user', 'name role').lean(),
    Notification.aggregate([{ $match: { channel: 'whatsapp' } }, { $group: { _id: '$status', n: { $sum: 1 } } }]),
    Notification.aggregate([{ $match: { channel: 'whatsapp' } }, { $group: { _id: '$mode', n: { $sum: 1 } } }]),
    Notification.distinct('type', { channel: 'whatsapp' }),
  ]);

  res.json({
    success: true,
    messages: messages.map((m) => ({
      _id: m._id,
      createdAt: m.createdAt,
      event: m.type,
      to: maskNumber(m.to),
      recipientName: m.user?.name || null,
      recipientRole: m.user?.role || null,
      text: m.text || '',
      mediaUrl: m.mediaUrl || null,
      mode: m.mode,
      status: m.status,
      error: m.error || null,
      sourceWorkflow: m.sourceWorkflow || null,
      providerId: m.providerId || null,
    })),
    counts: {
      status: Object.fromEntries(byStatus.map((c) => [c._id, c.n])),
      mode: Object.fromEntries(byMode.map((c) => [c._id, c.n])),
    },
    events: events.sort(),
    dailyCap: config.whatsapp.dailyCap,
    allowlistSize: config.whatsapp.allowlist.length,
  });
}
