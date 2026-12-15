// WhatsApp module controller. All WhatsApp is sent by n8n (shared "Send WhatsApp" sub-workflow);
// the backend only answers "may this number get a message?" (can-send) and keeps the log of
// every message in Notification (channel "whatsapp"), shown on the admin WhatsApp Outbox page.
// Incoming WhatsApp (n8n "WhatsApp Inbound"): the menu and step-by-step flows
// (services/whatsappFlows.js), the same Gemini bot as the web assistant, plus STOP / START,
// location pins for the technician, visit confirmation, ratings (reply 1 to 5) and escalation to a ticket.
// Admin: the WhatsApp Simulator sends WAHA-shaped messages through the same n8n path.
import crypto from 'node:crypto';
import Notification from '../models/Notification.js';
import Appointment from '../models/Appointment.js';
import User from '../models/User.js';
import Ticket, { OPEN_TICKET_STATUSES } from '../models/Ticket.js';
import ChatSession from '../models/ChatSession.js';
import Setting from '../models/Setting.js';
import { config } from '../config/env.js';
import { ApiError } from '../utils/ApiError.js';
import { normalizePkPhone, isValidPkMobile, pkDateString, escapeRegex, runInBackground } from '../utils/helpers.js';
import { generateAssistantReply, buildCustomerContext, MAX_CHAT_MESSAGES, HUMAN_PATTERN } from '../services/assistant.js';
import { mirrorWhatsAppExchange } from '../services/chatwootWhatsapp.js';
import { createTicketFromBot, CATEGORY_LABELS } from '../services/tickets.js';
import { routeFlow, pickLanguage, activeFlow, isFlowExpired, STEP_FLOWS } from '../services/whatsappFlows.js';
import { say } from '../services/whatsappMessages.js';
// Importing this file also registers the technician booking and rating flows.
import { parseStars, ratingAwaitingAnswer, answerRating } from '../services/whatsappServiceFlows.js';
import { pkWhen, emitBotEscalation } from '../services/events.js';
import { recordVisitResponse, visitAwaitsAnswer } from './tickets.controller.js';

const STATUSES = ['queued', 'sent', 'failed', 'skipped'];
const MODES = ['dry-run', 'live'];

// Demo / placeholder numbers that must never get a real message: 923000000xxx (seed accounts),
// one digit repeated, or 123456789-style sequences after the 923 prefix.
export function isPlaceholderNumber(phone) {
  return /^923(0{6}\d{3}|(\d)\2{8}|123456789|012345678)$/.test(phone);
}

// Phone numbers the seed scripts made up (923451140xxx). They are valid mobile numbers that may
// belong to strangers, so they work in dry-run but never get a real message.
export function isDemoNumber(phone) {
  return /^923451140\d{3}$/.test(phone);
}

// Why a message may not be sent (the first rule that fails), or null. An empty allowlist means no
// restriction; with numbers in it, live mode sends only to those.
export function sendBlockReason({ to, mode, event = '', optedOut = false, allowlist = [], sentToday = 0, dailyCap = Infinity }) {
  if (!isValidPkMobile(to)) return 'invalid_number';
  if (isPlaceholderNumber(to)) return 'placeholder_number';
  if (mode !== 'dry-run' && isDemoNumber(to)) return 'demo_number';
  if (event !== 'whatsapp_opt_out' && optedOut) return 'opted_out';
  if (mode !== 'dry-run' && allowlist.length && !allowlist.map(normalizePkPhone).includes(to)) return 'not_on_allowlist';
  if (sentToday >= dailyCap) return 'daily_cap_reached';
  return null;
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
// message? Checks the format, placeholder numbers, demo numbers (live only), opt-out, the allowlist
// (live only, when it is not empty) and the daily cap (per mode). An unknown mode is treated as live, the stricter case.
// The STOP confirmation (event whatsapp_opt_out) is the one message an opted-out number still gets.
export async function canSend(req, res) {
  const mode = req.query.mode === 'dry-run' ? 'dry-run' : 'live';
  const event = String(req.query.event || '');
  const to = normalizePkPhone(String(req.query.to || ''));
  const dailyCap = config.whatsapp.dailyCap;
  const sentToday = await Notification.countDocuments({ channel: 'whatsapp', mode, status: 'sent', createdAt: { $gte: startOfPkDay() } });
  const user = isValidPkMobile(to) ? await userByPhone(to) : null;

  const reason = sendBlockReason({ to, mode, event, optedOut: await isOptedOut(to, user), allowlist: config.whatsapp.allowlist, sentToday, dailyCap });

  const messages = {
    invalid_number: 'Not a Pakistani mobile number (923XXXXXXXXX).',
    placeholder_number: 'This is a demo/placeholder number.',
    demo_number: 'This number was made up for the demo data, so it never gets a real message.',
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

// =====================================================================
// Internal (n8n): incoming WhatsApp messages
// =====================================================================

// At most this many incoming messages per number per hour get an answer (stops reply loops).
const INBOUND_LIMIT_PER_HOUR = 20;

const STOP_PATTERN = /^(stop|unsubscribe|stop messages|band karo|bund karo|بند کریں|بند کرو)$/i;
const START_PATTERN = /^(start|subscribe|unstop|resume|shuru karo|شروع کریں|شروع کرو)$/i;
const CONFIRM_PATTERN = /^(1|confirm|confirmed|i confirm|confirm visit|confirm the visit|ok confirm|yes confirm|haan confirm|تصدیق|تصدیق کریں)$/i;
const CHANGE_PATTERN = /^(2|another time|other time|change|change time|change the time|reschedule|dusra time|doosra time|dusra waqt|time change|وقت تبدیل کریں|دوسرا وقت)\b/i;
const ACCOUNT_QUESTION_PATTERN = /\b(order|warranty|payment|paid|ticket|visit|installation|receipt|my system|mera|meri)\b/i;

// Fixed WhatsApp replies in English, Roman Urdu and Urdu (the Gemini answers follow the customer's language by themselves).
const REPLIES = {
  optOut: {
    en: 'You will no longer get SolarCare WhatsApp messages. Reply START at any time to turn them back on.',
    roman: 'Ab aap ko SolarCare ke WhatsApp messages nahi aayenge. Dobara shuru karne ke liye START likh kar bhejein.',
    ur: 'اب آپ کو سولر کیئر کے واٹس ایپ پیغامات نہیں آئیں گے۔ دوبارہ شروع کرنے کے لیے START بھیجیں۔',
  },
  optIn: {
    en: 'Welcome back! SolarCare WhatsApp messages are on again. Reply STOP at any time to turn them off.',
    roman: 'Khush aamdeed! SolarCare ke WhatsApp messages dobara shuru ho gaye hain. Band karne ke liye STOP bhejein.',
    ur: 'خوش آمدید! سولر کیئر کے واٹس ایپ پیغامات دوبارہ شروع ہو گئے ہیں۔ بند کرنے کے لیے STOP بھیجیں۔',
  },
  rateLimited: {
    en: (support) => `You have sent many messages in the last hour, so I will pause my replies for a while.${support ? ` For urgent help, contact SolarCare support at +${support}.` : ''}`,
    roman: (support) => `Aap ne pichle ek ghante mein bohat messages bheje hain, is liye main kuch dair jawab nahi dunga.${support ? ` Fori madad ke liye SolarCare support se +${support} par rabta karein.` : ''}`,
    ur: (support) => `آپ نے پچھلے ایک گھنٹے میں بہت پیغامات بھیجے ہیں، اس لیے میں کچھ دیر جواب نہیں دوں گا۔${support ? ` فوری مدد کے لیے سولر کیئر سپورٹ سے +${support} پر رابطہ کریں۔` : ''}`,
  },
  locationThanks: {
    en: (tech, ref) => `Thank you! We have sent your location to your technician ${tech} for ${ref}.`,
    roman: (tech, ref) => `Shukriya! Aap ki location aap ke technician ${tech} ko ${ref} ke liye bhej di gayi hai.`,
    ur: (tech, ref) => `شکریہ! آپ کی لوکیشن ${ref} کے لیے آپ کے ٹیکنیشن ${tech} کو بھیج دی گئی ہے۔`,
  },
  locationNotNeeded: {
    en: 'Thanks for sharing your location. No visit is waiting for it right now; we will ask for it shortly before your next visit.',
    roman: 'Location bhejne ka shukriya. Is waqt koi visit is ka intezar nahi kar rahi; agli visit se pehle hum dobara poochenge.',
    ur: 'لوکیشن بھیجنے کا شکریہ۔ اس وقت کوئی وزٹ اس کا منتظر نہیں؛ اگلے وزٹ سے پہلے ہم دوبارہ پوچھیں گے۔',
  },
  media: {
    en: (link) => `Thanks for the file. I can only read text, so please describe the problem in a few words. You can add photos to a support ticket in the portal: ${link}`,
    roman: (link) => `File ka shukriya. Main sirf text parh sakta hoon, is liye masla chand alfaaz mein likh dein. Photos portal mein ticket ke sath laga sakte hain: ${link}`,
    ur: (link) => `فائل کا شکریہ۔ میں صرف تحریر پڑھ سکتا ہوں، اس لیے مسئلہ چند الفاظ میں لکھ دیں۔ تصاویر پورٹل میں ٹکٹ کے ساتھ لگا سکتے ہیں: ${link}`,
  },
  visitConfirmed: {
    en: (ref, when, tech) => `Thank you, your visit for ${ref} on ${when} is confirmed. Technician: ${tech}.`,
    roman: (ref, when, tech) => `Shukriya, ${ref} ke liye ${when} ki visit confirm ho gayi hai. Technician: ${tech}.`,
    ur: (ref, when, tech) => `شکریہ، ${ref} کے لیے ${when} کا وزٹ کنفرم ہو گیا ہے۔ ٹیکنیشن: ${tech}۔`,
  },
  visitChange: {
    en: (ref) => `We have asked our team to find another time for your visit for ${ref}. They will send you the new time. You can reply with the days and times that suit you.`,
    roman: (ref) => `Humne team ko ${ref} ki visit ke liye naya waqt dhoondne ka keh diya hai. Naya waqt aap ko bhej diya jayega. Aap apna munasib din aur waqt likh kar bhej sakte hain.`,
    ur: (ref) => `ہم نے ٹیم کو ${ref} کے وزٹ کے لیے نیا وقت تلاش کرنے کا کہہ دیا ہے۔ نیا وقت آپ کو بھیج دیا جائے گا۔ آپ اپنا مناسب دن اور وقت لکھ کر بھیج سکتے ہیں۔`,
  },
  otherVisits: {
    en: (refs, n) => `You also have ${n > 1 ? `${n} visits` : 'a visit'} waiting for your answer: ${refs}. Reply 1 to confirm the next one or 2 for another time.`,
    roman: (refs, n) => `Aap ki ${n > 1 ? `${n} aur visits` : 'ek aur visit'} jawab ka intezar kar rahi ${n > 1 ? 'hain' : 'hai'}: ${refs}. Agli visit confirm karne ke liye 1, doosre waqt ke liye 2 bhejein.`,
    ur: (refs, n) => `آپ ${n > 1 ? `کے ${n} اور وزٹ` : 'کا ایک اور وزٹ'} جواب کے منتظر ہیں: ${refs}۔ اگلا وزٹ کنفرم کرنے کے لیے 1، دوسرے وقت کے لیے 2 بھیجیں۔`,
  },
  ticketCreated: {
    en: (id, order) => `I have passed this to our support team: ticket ${id}${order ? ` for order ${order}` : ''}.`,
    roman: (id, order) => `Main ne yeh hamari support team ko bhej diya hai: ticket ${id}${order ? ` (order ${order})` : ''}.`,
    ur: (id, order) => `میں نے یہ ہماری سپورٹ ٹیم کو بھیج دیا ہے: ٹکٹ ${id}${order ? ` (آرڈر ${order})` : ''}۔`,
  },
  ticketExisting: {
    en: (id) => `This is already with our support team in ticket ${id}; we have alerted them again.`,
    roman: (id) => `Yeh pehle se ticket ${id} mein hamari support team ke paas hai; humne unhein dobara alert kar diya hai.`,
    ur: (id) => `یہ پہلے سے ٹکٹ ${id} میں ہماری سپورٹ ٹیم کے پاس ہے؛ ہم نے انہیں دوبارہ آگاہ کر دیا ہے۔`,
  },
  visitBooked: {
    en: (when, tech) => `A technician visit is booked for ${when} with ${tech}. Reply 1 to confirm this time or 2 for another time.`,
    roman: (when, tech) => `Technician visit ${when} ko ${tech} ke sath book ho gayi hai. Yeh waqt confirm karne ke liye 1, doosre waqt ke liye 2 bhejein.`,
    ur: (when, tech) => `ٹیکنیشن وزٹ ${when} کو ${tech} کے ساتھ بک ہو گیا ہے۔ یہ وقت کنفرم کرنے کے لیے 1، دوسرے وقت کے لیے 2 بھیجیں۔`,
  },
  nextSteps: {
    en: (safety, link) => `${safety ? 'Until a technician has checked it, keep the system switched off and do not touch it. ' : ''}Our team will contact you soon. Follow the ticket here: ${link}`,
    roman: (safety, link) => `${safety ? 'Jab tak technician check na kar le, system band rakhein aur usay haath na lagayein. ' : ''}Hamari team jald aap se rabta karegi. Ticket yahan dekhein: ${link}`,
    ur: (safety, link) => `${safety ? 'جب تک ٹیکنیشن چیک نہ کر لے، سسٹم بند رکھیں اور اسے ہاتھ نہ لگائیں۔ ' : ''}ہماری ٹیم جلد آپ سے رابطہ کرے گی۔ ٹکٹ یہاں دیکھیں: ${link}`,
  },
  noOrderForTicket: {
    en: (support) => `I could not find an order to open a support ticket for.${support ? ` Please contact SolarCare support at +${support}.` : ''}`,
    roman: (support) => `Mujhe ticket kholne ke liye koi order nahi mila.${support ? ` Meharbani kar ke SolarCare support se +${support} par rabta karein.` : ''}`,
    ur: (support) => `مجھے ٹکٹ کھولنے کے لیے کوئی آرڈر نہیں ملا۔${support ? ` براہ کرم سولر کیئر سپورٹ سے +${support} پر رابطہ کریں۔` : ''}`,
  },
  handoff: {
    en: 'Sure, I am passing you to our support team.',
    roman: 'Theek hai, main aap ko hamari support team ke hawale kar raha hoon.',
    ur: 'ٹھیک ہے، میں آپ کو ہماری سپورٹ ٹیم کے حوالے کر رہا ہوں۔',
  },
  guestSupport: {
    en: (support) => (support ? `For urgent help, please contact SolarCare support at +${support}.` : ''),
    roman: (support) => (support ? `Fori madad ke liye SolarCare support se +${support} par rabta karein.` : ''),
    ur: (support) => (support ? `فوری مدد کے لیے سولر کیئر سپورٹ سے +${support} پر رابطہ کریں۔` : ''),
  },
  guestInvite: {
    en: (link) => `To check your own orders, payments and warranty here on WhatsApp, register at ${link} with this WhatsApp number.`,
    roman: (link) => `Apne orders, payment aur warranty yahan WhatsApp par dekhne ke liye isi WhatsApp number se ${link} par register karein.`,
    ur: (link) => `اپنے آرڈر، ادائیگی اور وارنٹی یہاں واٹس ایپ پر دیکھنے کے لیے اسی واٹس ایپ نمبر سے ${link} پر رجسٹر کریں۔`,
  },
};

// True when this number said STOP (customer account flag, or the WhatsApp session of a number without an account).
async function isOptedOut(phone, user) {
  if (user?.whatsappOptOut) return true;
  return Boolean(await ChatSession.exists({ channel: 'whatsapp', phone, whatsappOptOut: true }));
}

const clientLink = (path) => `${config.clientUrl}${path}`;

// Google Maps link for a location pin.
const mapsLink = (lat, lng) => `https://www.google.com/maps?q=${lat},${lng}`;

// Message text for "Reply 1 / 2": the customer's lower-case words without the ticket id and end punctuation.
const answerWords = (text) => text.replace(/\bTK-\d{4}-\d{4}\b/gi, ' ').replace(/[.!?،۔]+$/g, '').replace(/\s+/g, ' ').trim().toLowerCase();

// True when the message reads like an answer to a booked visit ("1", "confirm", "2", "another time").
const isVisitAnswer = (text) => CONFIRM_PATTERN.test(answerWords(text)) || CHANGE_PATTERN.test(answerWords(text));

// Booked visits of this customer that wait for a confirmation, soonest first.
async function visitsAwaitingAnswer(customerId) {
  const tickets = await Ticket.find({ customer: customerId, status: 'visit_scheduled', 'visitConfirmation.status': 'pending' })
    .populate({ path: 'appointment', select: 'status scheduledAt technician', populate: { path: 'technician', select: 'name' } });
  return tickets
    .filter((t) => visitAwaitsAnswer(t, t.appointment))
    .sort((a, b) => a.appointment.scheduledAt - b.appointment.scheduledAt);
}

// Location pin: forward it to the technician of the visit we asked about (ETA message), thank the customer.
async function handleLocation({ user, phone, location, lang, replies }) {
  const pending = user?.awaitingLocationFor;
  const fresh = pending?.appointment && pending.requestedAt > new Date(Date.now() - LOCATION_REQUEST_HOURS * 3600000);
  const job = fresh
    ? await Appointment.findOne({ _id: pending.appointment, status: { $in: ['scheduled', 'en_route', 'in_progress'] } })
        .populate('technician', 'name phone')
        .populate('order', 'orderId')
        .populate('ticket', 'ticketId')
    : null;
  if (!job) {
    replies.push({ to: phone, text: REPLIES.locationNotNeeded[lang], event: 'location_received' });
    return 'location_not_needed';
  }
  const link = mapsLink(location.latitude, location.longitude);
  const reference = job.ticket?.ticketId || job.order?.orderId || '';
  const what = job.type === 'service' ? 'service visit' : 'installation';
  replies.push({
    to: job.technician?.phone || '',
    role: 'technician',
    event: 'location_forwarded',
    text: [
      `Location pin from ${user.name} (+${phone}) for the ${what} ${reference}:`,
      link,
      ...(location.address || location.name ? [`Place: ${[location.name, location.address].filter(Boolean).join(', ')}`] : []),
      ...(job.location?.address ? [`Address on file: ${job.location.address}`] : []),
    ].join('\n'),
  });
  replies.push({ to: phone, text: REPLIES.locationThanks[lang](job.technician?.name || 'your technician', reference), event: 'location_received' });
  job.location = { ...(job.location?.toObject?.() || job.location || {}), lat: location.latitude, lng: location.longitude, mapUrl: link };
  await job.save();
  await User.updateOne({ _id: user._id }, { $unset: { awaitingLocationFor: 1 } });
  return 'location_forwarded';
}

// "1" / "confirm" or "2" / "another time" while a booked visit waits for an answer (same rules as the portal).
async function handleVisitAnswer({ user, phone, text, lang, replies }) {
  const words = answerWords(text);
  const response = CONFIRM_PATTERN.test(words) ? 'confirm' : CHANGE_PATTERN.test(words) ? 'change' : null;
  if (!response) return null;
  const waiting = await visitsAwaitingAnswer(user._id);
  if (!waiting.length) return null;
  const named = text.match(/\bTK-\d{4}-\d{4}\b/i)?.[0]?.toUpperCase();
  const ticket = waiting.find((t) => t.ticketId === named) || waiting[0];
  const visit = ticket.appointment;
  const note = response === 'change'
    ? (text.replace(CHANGE_PATTERN, '').replace(/\bTK-\d{4}-\d{4}\b/gi, '').trim() || 'Asked on WhatsApp for another time.')
    : '';
  await recordVisitResponse({ ticket, visit, customer: user, response, note, channel: 'whatsapp' });

  const lines = [response === 'confirm'
    ? REPLIES.visitConfirmed[lang](ticket.ticketId, pkWhen(visit.scheduledAt), visit.technician?.name || 'SolarCare technician')
    : REPLIES.visitChange[lang](ticket.ticketId)];
  const others = waiting.filter((t) => t.ticketId !== ticket.ticketId);
  if (others.length) lines.push('', REPLIES.otherVisits[lang](others.map((t) => `${t.ticketId} (${pkWhen(t.appointment.scheduledAt)})`).join(', '), others.length));
  replies.push({ to: phone, text: lines.join('\n'), event: response === 'confirm' ? 'visit_confirmed' : 'visit_change_requested' });
  return response === 'confirm' ? 'visit_confirmed' : 'visit_change_requested';
}

// Escalation from WhatsApp: a ticket through createTicketFromBot (channel whatsapp), which sends the
// bot_escalation support alert and books a visit for safety cases. Returns the lines for the customer.
async function escalateFromWhatsapp({ user, session, answer, text, orders, knownOrder, wantsHuman, lang, support }) {
  // The order the bot named, else the newest installed system (a fault needs one), else the newest order.
  const order = knownOrder
    || orders.find((o) => o.status === 'completed')
    || orders.find((o) => ['in_progress', 'scheduled'].includes(o.status))
    || orders[0];
  if (!order) return { lines: [REPLIES.noOrderForTicket[lang](support)] };

  const category = CATEGORY_LABELS[answer.category] ? answer.category : answer.safetyRelated ? 'wiring' : 'other';

  // The same problem again while this chat's ticket is open does not open a second ticket; asking for
  // a person alerts support again. A different problem, or a safety report, goes through createTicketFromBot.
  if (session.ticket && !answer.safetyRelated) {
    const open = await Ticket.findOne({ _id: session.ticket, status: { $in: OPEN_TICKET_STATUSES } });
    if (open && (open.category === category || category === 'other')) {
      if (wantsHuman) emitBotEscalation({ ticket: open, customer: user, categoryLabel: CATEGORY_LABELS[open.category], channel: 'whatsapp' });
      return { lines: [REPLIES.ticketExisting[lang](open.ticketId)], ticketId: open.ticketId, existing: true };
    }
  }
  // An overdue payment refuses a normal ticket: the customer is told why (never a silent failure).
  // "agent" / asking for a person and safety reports are always allowed.
  const created = await createTicketFromBot({
    customerId: user._id,
    orderId: order.id,
    category,
    description: answer.escalationDescription || text,
    attemptedSteps: answer.attemptedSteps || [],
    escalationReason: answer.escalationReason || (wantsHuman ? 'The customer asked on WhatsApp to talk to a person.' : 'Escalated by the WhatsApp assistant.'),
    channel: 'whatsapp',
    needsTechnician: Boolean(answer.needsTechnician || answer.safetyRelated),
    safetyReported: Boolean(answer.safetyRelated),
    handoff: Boolean(wantsHuman),
  }).catch((err) => {
    if (!err.walletBalance) throw err;
    return { walletBalance: err.walletBalance };
  });
  if (created.walletBalance) return { lines: [say(lang, 'walletBlocked', created.walletBalance, clientLink('/customer/wallet'))], walletBlocked: true };
  const { ticket, duplicate } = created;
  session.ticket = ticket._id;
  session.escalated = true;
  session.escalationReason = answer.escalationReason || 'Customer asked for a person on WhatsApp.';

  const fresh = await Ticket.findById(ticket._id, 'ticketId safetyRelated appointment visitConfirmation')
    .populate({ path: 'appointment', select: 'scheduledAt status technician', populate: { path: 'technician', select: 'name' } });
  const lines = [duplicate ? REPLIES.ticketExisting[lang](ticket.ticketId) : REPLIES.ticketCreated[lang](ticket.ticketId, order.orderCode)];
  if (fresh.appointment?.status === 'scheduled' && fresh.visitConfirmation?.status === 'pending') {
    lines.push(REPLIES.visitBooked[lang](pkWhen(fresh.appointment.scheduledAt), fresh.appointment.technician?.name || 'a SolarCare technician'));
  }
  lines.push(REPLIES.nextSteps[lang](Boolean(fresh.safetyRelated || answer.safetyRelated), clientLink(`/customer/tickets/${ticket.ticketId}`)));
  return { lines, ticketId: ticket.ticketId, duplicate, visitBooked: Boolean(fresh.appointment) };
}

// POST /api/internal/whatsapp/inbound — one incoming WhatsApp message, already filtered by n8n (no own
// messages, groups or status broadcasts). Returns the replies for n8n to send through "Send WhatsApp".
export async function handleInbound(req, res) {
  const { messageId, from, type, text: rawText = '', location, media } = req.body;
  const text = String(rawText || '').trim();
  const phone = normalizePkPhone(String(from).replace(/@.*$/, ''));
  if (!isValidPkMobile(phone)) return res.json({ success: true, handled: 'unknown_number', replies: [] });

  // One WhatsApp conversation per number; the message id is stored once (duplicates are ignored).
  await ChatSession.updateOne({ channel: 'whatsapp', phone }, { $setOnInsert: { messages: [] } }, { upsert: true });
  const now = new Date();
  const session = await ChatSession.findOneAndUpdate(
    { channel: 'whatsapp', phone, 'recentInbound.id': { $ne: messageId } },
    { $push: { recentInbound: { $each: [{ id: messageId, at: now }], $slice: -100 } } },
    { returnDocument: 'after' },
  );
  if (!session) return res.json({ success: true, handled: 'duplicate', replies: [] });

  const user = await User.findOne({ phone, role: 'customer', isActive: true });
  if (user && !session.customer) session.customer = user._id;
  const lang = pickLanguage(text, session.language);
  session.language = lang;
  const isNewChat = !session.messages.some((m) => m.role === 'bot');
  const { supportWhatsapp } = await Setting.getMany(['supportWhatsapp']);
  const support = normalizePkPhone(String(supportWhatsapp || '')) || '';
  const replies = [];
  const shown = type === 'location' ? `[Location pin ${location?.latitude}, ${location?.longitude}]` : text || `[${type || 'media'}]`;
  session.messages.push({ role: 'user', text: shown.slice(0, 2000), at: now });

  // Saves the conversation and answers n8n with the replies to send.
  const finish = async (handled, extra = {}) => {
    replies.filter((r) => r.to === phone).forEach((r) => session.messages.push({ role: 'bot', text: r.text }));
    replies.filter((r) => r.role === 'technician').forEach((r) => session.messages.push({ role: 'system', text: 'Location pin forwarded to the technician.' }));
    session.lastMessageAt = new Date();
    const received = session.recentInbound.find((m) => m.id === messageId);
    if (received) received.handled = handled; // shown by the admin WhatsApp Simulator
    if (session.messages.length > MAX_CHAT_MESSAGES) session.messages = session.messages.slice(-MAX_CHAT_MESSAGES);
    await session.save();
    runInBackground(mirrorWhatsAppExchange({
      sessionId: session._id,
      messageId,
      incomingText: shown.slice(0, 4096),
      replyTexts: replies.filter((r) => r.to === phone).map((r) => r.text),
      user: user ? { name: user.name, email: user.email } : null,
    }), 'Chatwoot WhatsApp mirror');
    res.json({
      success: true,
      handled,
      language: lang,
      customer: user ? { name: user.name } : null,
      replies: replies.map(({ role, ...r }) => ({ ...r, mediaUrl: '', sourceWorkflow: 'WhatsApp Inbound' })),
      ...extra,
    });
  };

  // 1. Rate limit: after 20 messages in an hour, one notice, then silence until the hour has passed.
  const inLastHour = session.recentInbound.filter((m) => m.at >= new Date(now - 3600000)).length;
  if (inLastHour > INBOUND_LIMIT_PER_HOUR) {
    if (inLastHour === INBOUND_LIMIT_PER_HOUR + 1) replies.push({ to: phone, text: REPLIES.rateLimited[lang](support), event: 'rate_limited' });
    return finish('rate_limited');
  }

  // 2. STOP / START (the STOP confirmation is the one message an opted-out number still gets).
  const command = text.replace(/[.!]+$/, '').trim();
  if (STOP_PATTERN.test(command)) {
    session.whatsappOptOut = true;
    if (user) await User.updateOne({ _id: user._id }, { $set: { whatsappOptOut: true } });
    replies.push({ to: phone, text: REPLIES.optOut[lang], event: 'whatsapp_opt_out' });
    return finish('opt_out');
  }
  if (START_PATTERN.test(command)) {
    session.whatsappOptOut = false;
    if (user) await User.updateOne({ _id: user._id }, { $set: { whatsappOptOut: false } });
    replies.push({ to: phone, text: REPLIES.optIn[lang], event: 'whatsapp_opt_in' });
    return finish('opt_in');
  }
  if (user?.whatsappOptOut || session.whatsappOptOut) return finish('opted_out');

  // 3. Location pin -> the technician of the visit we asked about.
  if (type === 'location' && location) {
    if (!user) {
      replies.push({ to: phone, text: REPLIES.locationNotNeeded[lang], event: 'location_received' });
      return finish('location_not_needed');
    }
    return finish(await handleLocation({ user, phone, location, lang, replies }));
  }

  // 4. Menu, global commands (menu / back / cancel / restart / agent) and the step-by-step flows.
  // Outside a step flow a short answer belongs to the newest prompt: the menu, a booked visit
  // waiting for "1" / "2", or a rating request waiting for 1 to 5.
  let otherPromptAt = null;
  let ratingJob = null;
  const stars = parseStars(text);
  const inStepFlow = STEP_FLOWS.includes(session.flow?.name) && !isFlowExpired(session.flow, now);
  if (user && !inStepFlow && (stars !== null || isVisitAnswer(text))) {
    const waiting = await visitsAwaitingAnswer(user._id);
    const visitAskedAt = waiting.reduce((latest, t) => (t.visitConfirmation?.at > latest ? t.visitConfirmation.at : latest), null);
    const job = stars === null ? null : await ratingAwaitingAnswer(user._id, now);
    // The rating request wins when it is the newer prompt, or when the number cannot be a visit answer.
    if (job && (!visitAskedAt || job.ratingRequestSentAt > visitAskedAt || stars === 0 || stars > 2)) ratingJob = job;
    otherPromptAt = job && (!visitAskedAt || job.ratingRequestSentAt > visitAskedAt) ? job.ratingRequestSentAt : visitAskedAt;
  }
  const routed = await routeFlow({ session, user, phone, lang, text, image: type === 'image' ? media : null, now, link: clientLink, isNewChat, otherPromptAt });
  if (routed?.texts) {
    replies.push({ to: phone, text: routed.texts.filter(Boolean).join('\n\n'), event: 'flow_reply' });
    return finish(routed.handled, { flow: activeFlow(session) ? { name: session.flow.name, step: session.flow.step } : null });
  }

  // 5. A photo / voice note / file without a caption: the bot reads text only.
  if (!text) {
    replies.push({ to: phone, text: REPLIES.media[lang](clientLink(user ? '/customer/tickets/new' : '/register')), event: 'bot_reply' });
    return finish('media');
  }

  // 6. Reply to a prompt: a rating request (1 to 5), or a booked visit (confirm / another time).
  if (ratingJob) {
    const rated = await answerRating({ session, user, lang, now }, ratingJob, stars);
    replies.push({ to: phone, text: rated.texts.join('\n\n'), event: 'rating_reply' });
    return finish(rated.handled, { flow: activeFlow(session) ? { name: session.flow.name, step: session.flow.step } : null });
  }
  if (user) {
    const handled = await handleVisitAnswer({ user, phone, text, lang, replies });
    if (handled) return finish(handled);
  }

  // 7. "agent" as the whole message: a direct handoff to the support team. It does not wait for
  // Gemini, so it also works when Gemini is slow or down.
  if (routed?.wantsHuman) {
    const lines = [];
    let result = {};
    if (user) {
      const { orders } = await buildCustomerContext(user);
      result = await escalateFromWhatsapp({ user, session, answer: {}, text: 'The customer asked on WhatsApp to talk to a person.', orders, wantsHuman: true, lang, support });
      lines.push(...(result.ticketId ? [REPLIES.handoff[lang]] : []), ...result.lines);
    } else {
      lines.push(...[REPLIES.guestSupport[lang](support), REPLIES.guestInvite[lang](clientLink('/register'))].filter(Boolean));
    }
    if (routed.resumeText) lines.push('', routed.resumeText);
    replies.push({ to: phone, text: lines.join('\n').trim(), event: result.ticketId ? 'bot_escalation_reply' : 'bot_reply' });
    return finish(result.ticketId ? 'escalated' : user ? 'bot' : 'guest_bot', {
      ticketId: result.ticketId || null,
      duplicateTicket: Boolean(result.duplicate || result.existing),
      visitBooked: Boolean(result.visitBooked),
      bot: { wantsHuman: true },
    });
  }

  // 8. The Gemini bot (RAG over the knowledge base; customer data only for a known customer).
  const history = session.messages.slice(-11, -1).map((m) => ({ role: m.role, text: m.text }));
  const { answer, orders, knownOrder, storedQuestion } = await generateAssistantReply({ user, question: text, history });
  session.messages[session.messages.length - 1].text = storedQuestion.slice(0, 2000);
  const wantsHuman = HUMAN_PATTERN.test(text);
  const escalate = !answer.outOfScope && (answer.escalationNeeded || answer.safetyRelated || wantsHuman);
  let extra = {};
  let walletBlocked = false;
  const lines = [answer.answer];

  if (user && escalate) {
    // WhatsApp opens the ticket at once, so drop a closing "Would you like me to create a ticket?" question.
    lines[0] = answer.answer.replace(/\n*[^\n]*\b(would you like|shall i|should i|do you want|kya main|kya aap chahte)\b[^\n]*\?\s*$/i, '').trim() || answer.answer;
    const result = await escalateFromWhatsapp({ user, session, answer, text, orders, knownOrder, wantsHuman, lang, support });
    lines.push('', ...result.lines);
    walletBlocked = Boolean(result.walletBlocked);
    extra = { ticketId: result.ticketId || null, duplicateTicket: Boolean(result.duplicate || result.existing), visitBooked: Boolean(result.visitBooked) };
  } else if (!user) {
    if (escalate) lines.push('', REPLIES.guestSupport[lang](support));
    const firstReply = !session.messages.some((m) => m.role === 'bot');
    if (firstReply || ACCOUNT_QUESTION_PATTERN.test(text)) lines.push('', REPLIES.guestInvite[lang](clientLink('/register')));
  }
  // After a question in the middle of a flow, the open step is asked again; a new chat learns about the menu.
  if (routed?.resumeText) lines.push('', routed.resumeText);
  else if (isNewChat) lines.push('', say(lang, 'menuHint'));
  replies.push({ to: phone, text: lines.join('\n').replace(/\n{3,}/g, '\n\n').trim(), event: walletBlocked ? 'wallet_blocked' : escalate && user ? 'bot_escalation_reply' : 'bot_reply' });
  return finish(walletBlocked ? 'wallet_blocked' : user ? (escalate ? 'escalated' : 'bot') : 'guest_bot', {
    ...extra,
    bot: { safetyRelated: Boolean(answer.safetyRelated), escalationNeeded: Boolean(answer.escalationNeeded), outOfScope: Boolean(answer.outOfScope), category: answer.category, wantsHuman },
  });
}

// =====================================================================
// Admin interface: WhatsApp Simulator (tests the real inbound path without a phone)
// =====================================================================

// Simulated WAHA message ids look like real ones: false_923XXXXXXXXX@c.us_SIM<hex>, or
// false_<digits>@lid_SIM<hex> for a sender WhatsApp shows by a private id instead of the number.
const SIMULATED_ID_PATTERN = /^false_\d{8,20}@(?:c\.us|lid)_SIM[0-9A-F]{16}$/;

// Masks an email address for lists ("syed...@gmail.com" -> "sye***@gmail.com").
const maskEmail = (email = '') => email.replace(/^(.{3}).*(@.*)$/, '$1***$2');

// GET /api/admin/whatsapp/simulator — customers with a WhatsApp number to pick as the sender.
export async function simulatorOptions(req, res) {
  const customers = await User.find({ role: 'customer', isActive: true, phone: { $exists: true, $ne: '' } }, 'name phone whatsappOptOut')
    .sort({ name: 1 })
    .lean();
  res.json({
    success: true,
    n8nConfigured: Boolean(config.n8nWebhookBase),
    customers: customers.map((c) => ({ id: c._id, name: c.name, phone: maskNumber(c.phone), optedOut: Boolean(c.whatsappOptOut) })),
  });
}

// POST /api/admin/whatsapp/simulate { customerId | phone | lid, type: text|location, text, latitude, longitude, name, address }
// Posts a WAHA-shaped "message" event to the n8n "WhatsApp Inbound" webhook, so the whole real
// path runs: n8n filters -> backend bot -> Send WhatsApp (dry-run outbox). With `lid` (a WhatsApp
// private id, 123456789@lid) n8n first looks up the phone number in WAHA, like for a real message.
export async function simulateInbound(req, res) {
  const { customerId, type, text, latitude, longitude, name, address } = req.body;
  const lid = String(req.body.lid || '').replace(/@lid$/i, '');
  let phone = normalizePkPhone(String(req.body.phone || ''));
  if (customerId) {
    const customer = await User.findOne({ _id: customerId, role: 'customer' }, 'phone').lean();
    if (!customer?.phone) throw ApiError.badRequest('This customer has no WhatsApp number', [{ field: 'customerId', message: 'No WhatsApp number' }]);
    phone = customer.phone;
  }
  if (!lid && !isValidPkMobile(phone)) throw ApiError.badRequest('Enter a Pakistani mobile number (03XXXXXXXXX)', [{ field: 'phone', message: 'Not a valid mobile number' }]);
  if (!config.n8nWebhookBase) throw new ApiError(503, 'N8N_WEBHOOK_BASE is not set, so the simulator cannot reach n8n');

  const sender = lid ? `${lid}@lid` : `${phone}@c.us`;
  const messageId = `false_${sender}_SIM${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
  const event = {
    id: `evt_sim_${crypto.randomBytes(6).toString('hex')}`,
    timestamp: Date.now(),
    event: 'message',
    session: 'default',
    engine: 'WEBJS',
    payload: {
      id: messageId,
      timestamp: Math.floor(Date.now() / 1000),
      from: sender,
      fromMe: false,
      to: 'solarcare@c.us',
      body: type === 'location' ? '' : text,
      hasMedia: false,
      ...(type === 'location' ? { location: { latitude, longitude, description: [name, address].filter(Boolean).join('\n') } } : {}),
    },
  };
  const sentAt = new Date();
  let response;
  try {
    response = await fetch(`${config.n8nWebhookBase.replace(/\/$/, '')}/waha-inbound`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Internal-Key': config.internalApiKey || '' },
      body: JSON.stringify(event),
      signal: AbortSignal.timeout(10000),
    });
  } catch {
    throw new ApiError(502, 'n8n is not reachable. Start it with docker compose (automation/docker-compose.yml).');
  }
  if (!response.ok) {
    throw new ApiError(502, response.status === 404
      ? 'The n8n "WhatsApp Inbound" workflow is not active (webhook /webhook/waha-inbound not found).'
      : `n8n answered HTTP ${response.status}`);
  }
  res.status(201).json({ success: true, messageId, sentAt, to: lid ? `${lid}@lid` : maskNumber(phone), payload: event });
}

// GET /api/admin/whatsapp/simulate/:messageId?since=ISO — what happened to a simulated message: did
// the backend receive it (and how it was handled), the conversation since then, and every WhatsApp
// outbox entry and email logged since it was sent (bot replies, technician forward, support alerts).
export async function simulateResult(req, res) {
  const messageId = String(req.params.messageId);
  if (!SIMULATED_ID_PATTERN.test(messageId)) throw ApiError.notFound('Simulated message not found');
  const since = new Date(String(req.query.since || ''));
  const from = Number.isNaN(since.getTime()) ? new Date(Date.now() - 120000) : since;

  const [session, outbox, emails] = await Promise.all([
    ChatSession.findOne({ channel: 'whatsapp', 'recentInbound.id': messageId }, 'phone recentInbound messages ticket flow language').populate('ticket', 'ticketId').lean(),
    Notification.find({ channel: 'whatsapp', createdAt: { $gte: from } }).sort({ createdAt: 1 }).populate('user', 'name role').lean(),
    Notification.find({ channel: 'email', createdAt: { $gte: from } }).sort({ createdAt: 1 }).lean(),
  ]);
  const inbound = session?.recentInbound?.find((m) => m.id === messageId);
  res.json({
    success: true,
    received: Boolean(inbound),
    handled: inbound?.handled || null,
    ticketId: session?.ticket?.ticketId || null,
    // Where the conversation is now (menu or a step flow), for the state panel.
    state: {
      language: session?.language || null,
      flow: session?.flow?.name
        ? { name: session.flow.name, step: session.flow.step, expects: session.flow.expects, answers: session.flow.answers || {}, updatedAt: session.flow.updatedAt }
        : null,
    },
    conversation: (session?.messages || []).filter((m) => m.at >= from).map((m) => ({ role: m.role, text: m.text, at: m.at })),
    outbox: outbox.map((m) => ({
      _id: m._id,
      createdAt: m.createdAt,
      event: m.type,
      to: maskNumber(m.to),
      toSender: Boolean(session) && m.to === session.phone,
      recipientName: m.user?.name || null,
      recipientRole: m.user?.role || null,
      text: m.text || '',
      mode: m.mode,
      status: m.status,
      error: m.error || null,
      sourceWorkflow: m.sourceWorkflow || null,
    })),
    emails: emails.map((m) => ({ _id: m._id, createdAt: m.createdAt, type: m.type, to: maskEmail(m.to || ''), status: m.status })),
  });
}
