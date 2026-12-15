// WhatsApp service flows (tickets and reviews modules), run on the flow engine (whatsappFlows.js).
// Technician booking (menu option 2): fixed steps; nothing is saved until the customer replies
// "confirm", then the tickets service creates the ticket and the scheduling engine books a slot
// that is really free. Ratings: a reply of 1 to 5 to the rating request, then a short review.
import crypto from 'node:crypto';
import User from '../models/User.js';
import Order from '../models/Order.js';
import Appointment from '../models/Appointment.js';
import Review from '../models/Review.js';
import '../models/Package.js'; // registers the model used by populate('package')
import { pkDateString, pkDateFromString } from '../utils/helpers.js';
import { defineFlow, setFlow, parseChoice, normalizeInput, looksLikeQuestion } from './whatsappFlows.js';
import { saveReview, addReviewText, jobLabel, LOW_RATING_STARS } from './reviews.js';
import { say } from './whatsappMessages.js';
import { createTicket, checkWalletRule, bookServiceVisit, CATEGORY_LABELS, SAFETY_KEYWORDS, VISIT_SKILLS } from './tickets.js';
import { findFreeSlots, checkSlotFree, addDays, weekday, VISIT_WINDOWS, SERVICE_VISIT_HOURS } from './scheduling.js';
import { pkWhen } from './events.js';

// Menu order of the complaint categories a technician visit can be booked for.
const BOOKING_CATEGORIES = ['no_power', 'low_output', 'inverter_error', 'panel_damage', 'wiring', 'other'];
export const BOOKING_DAYS_AHEAD = 30; // visits are booked from tomorrow up to this many days ahead
const WINDOW_KEYS = ['morning', 'afternoon', 'evening', 'any'];
const ACTIVE_VISIT_STATUSES = ['scheduled', 'en_route', 'in_progress'];

// Words that tell the category when the customer describes the problem instead of picking a number.
const CATEGORY_WORDS = [
  ['wiring', /\b(wir(e|es|ing)|spark\w*|shock\w*|burn\w*|smoke|short[- ]circuit)\b/i],
  ['inverter_error', /\binverter\b/i],
  ['panel_damage', /\b(panels?|plates?)\b.*\b(broken|crack\w*|damag\w*|toot\w*)\b|\b(broken|crack\w*|damag\w*|toot\w*)\b.*\b(panels?|plates?)\b/i],
  ['low_output', /\b(low|less|kam|reduced)\b.*\b(output|units?|generation|production)\b|\b(output|units?|generation|production)\b.*\b(low|less|kam|reduced)\b/i],
  ['no_power', /\b(no power|no electricity|not working|band|bund|bijli nahi|nahi chal)\b/i],
];
const WINDOW_WORDS = [
  ['morning', /\b(morning|subah|subha)\b/i],
  ['afternoon', /\b(afternoon|noon|dopahar|dopehar)\b/i],
  ['evening', /\b(evening|shaam|sham)\b/i],
  ['any', /\b(any|anytime|koi bhi|kabhi bhi)\b/i],
];
const CONFIRM_WORDS = /^(confirm|confirmed|i confirm|yes|yes confirm|haan|han|ji|ji haan|ok|okay|book|book it|book karo|book kar dein)$/i;
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const WEEKDAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

// The category a free-text description is about ('other' when no word matches).
export const guessCategory = (text) => CATEGORY_WORDS.find(([, pattern]) => pattern.test(text))?.[0] || 'other';

// True when the booking is a safety case: it then gets the earliest visit, without asking a day.
// answers.safety = Gemini found a danger while checking the wallet rule.
const isUrgent = (answers) => Boolean(answers.safety) || answers.category === 'wiring' || SAFETY_KEYWORDS.test(answers.issue || '');

// "2026-12-09" -> "Wed 9 Dec".
const dayLabel = (ymd) => pkDateFromString(ymd).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Karachi' });

// A real calendar date as "YYYY-MM-DD", or null (for example 31 February).
function toYmd(year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return date.toISOString().slice(0, 10);
}

/**
 * Reads a visit date from the customer's words: "tomorrow", "kal", "parson", "friday", "15 Dec",
 * "Dec 15", "15/12" or "2026-12-15". Visits are booked from tomorrow up to 30 days ahead.
 * @returns {{ ymd: string } | { error: 'unknown' | 'early' | 'late' }}
 */
export function parseVisitDate(text, today = pkDateString(0)) {
  const input = normalizeInput(text).toLowerCase();
  const thisYear = Number(today.slice(0, 4));
  // A day and month without a year means the next time that date comes.
  const nextDate = (month, day) => {
    const ymd = toYmd(thisYear, month, day);
    return ymd && ymd < today ? toYmd(thisYear + 1, month, day) : ymd;
  };
  let ymd = null;
  if (/^(today|aaj|abhi|now)$/.test(input)) return { error: 'early' };
  if (/^(tomorrow|tmrw|kal|kal ko)$/.test(input)) ymd = addDays(today, 1);
  else if (/^(day after tomorrow|parson|parso|parsoon)$/.test(input)) ymd = addDays(today, 2);
  else {
    const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(input);
    const numeric = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}))?$/.exec(input);
    const dayMonth = /^(\d{1,2})(?:st|nd|rd|th)?\s+([a-z]{3,9})$/.exec(input);
    const monthDay = /^([a-z]{3,9})\s+(\d{1,2})(?:st|nd|rd|th)?$/.exec(input);
    const dayName = /^(?:next |on )?([a-z]{3,9})$/.exec(input);
    const monthOf = (word) => MONTHS.indexOf(word.slice(0, 3)) + 1;
    if (iso) ymd = toYmd(Number(iso[1]), Number(iso[2]), Number(iso[3]));
    else if (numeric) ymd = numeric[3] ? toYmd(Number(numeric[3]), Number(numeric[2]), Number(numeric[1])) : nextDate(Number(numeric[2]), Number(numeric[1]));
    else if (dayMonth && monthOf(dayMonth[2])) ymd = nextDate(monthOf(dayMonth[2]), Number(dayMonth[1]));
    else if (monthDay && monthOf(monthDay[1])) ymd = nextDate(monthOf(monthDay[1]), Number(monthDay[2]));
    else if (dayName && WEEKDAYS.includes(dayName[1].slice(0, 3))) {
      // The next time that weekday comes, starting tomorrow.
      const wanted = WEEKDAYS.indexOf(dayName[1].slice(0, 3));
      for (let i = 1; i <= 7 && !ymd; i += 1) if (weekday(addDays(today, i)) === wanted) ymd = addDays(today, i);
    }
  }
  if (!ymd) return { error: 'unknown' };
  if (ymd <= today) return { error: 'early' };
  if (ymd > addDays(today, BOOKING_DAYS_AHEAD)) return { error: 'late' };
  return { ymd };
}

// The customer's systems that are installed or being installed (a visit can be linked to one).
function installedOrders(user) {
  if (!user) return [];
  return Order.find({ customer: user._id, status: { $in: ['scheduled', 'in_progress', 'completed'] } })
    .sort({ createdAt: -1 })
    .limit(5)
    .select('orderId system.name package address')
    .populate('package', 'name')
    .lean();
}

// "SC-2026-0001 - Family 8 kW".
const orderLabel = (order) => `${order.orderId} - ${order.system?.name || order.package?.name || 'Solar system'}`;
const addressText = (a = {}) => [a.line1, a.area, a.city].filter(Boolean).join(', ');

// The customer's saved profile address, when it is complete enough for a visit.
const savedAddress = (user) => (user?.address?.line1 && user.address.area ? user.address : null);

// The order this booking is about (the customer's own), or null for another system.
function linkedOrder(ctx) {
  const id = ctx.answers.system;
  if (!ctx.user || !id || id === 'other') return null;
  return Order.findOne({ _id: id, customer: ctx.user._id }).select('orderId system.name package address').populate('package', 'name').lean();
}

// The preferred time in words: "Wed 9 Dec, morning".
const preferredText = (ctx) => `${dayLabel(ctx.answers.date)}, ${say(ctx.lang, 'windowName', ctx.answers.window)}`;

// A free slot as it is kept in the conversation state.
const slotAnswer = (slot) => ({ start: slot.start.toISOString(), technicianId: String(slot.technician._id) });

// An account for a WhatsApp number that has none: the name from the chat and a placeholder email
// (emails to .test addresses are never sent). The customer cannot log in with it yet.
async function ensureWhatsAppCustomer(phone, name, address) {
  const email = `wa-${phone}@whatsapp.solarcare.test`;
  const existing = await User.findOne({ email });
  if (existing) return existing;
  const user = new User({ name, email, phone, role: 'customer', source: 'whatsapp', address });
  await user.setPassword(crypto.randomBytes(24).toString('hex'));
  return user.save();
}

// End of a booking that is refused because of an overdue payment: the reason, how to pay and how to get help.
const walletEnd = (ctx, balance) => ({ end: [say(ctx.lang, 'walletBlocked', balance, ctx.link('/customer/wallet'))], handled: 'wallet_blocked' });

// The wallet rule as soon as the problem is known, so nobody answers every question only to be refused
// at the end. Returns the step result, marked urgent when it is a safety report, or the refusal.
async function withWalletRule(ctx, category, issue, result) {
  delete ctx.answers.safety;
  if (!ctx.user) return result;
  const { blockedBalance, safetyRelated } = await checkWalletRule({ customerId: ctx.user._id, category, description: issue });
  if (blockedBalance) return walletEnd(ctx, blockedBalance);
  if (!safetyRelated) return result;
  ctx.answers.safety = true;
  return { ...result, note: say(ctx.lang, 'bookUrgent') };
}

// "confirm" (or a chosen slot): finds the visit time, then creates the ticket and books the visit.
// Returns the engine result: the list of other free times, or the end of the flow.
async function completeBooking(ctx, chosen = null, noVisit = false) {
  const a = ctx.answers;
  const order = await linkedOrder(ctx);
  const address = order?.address || { line1: a.address, area: a.area, city: 'Lahore' };
  const urgent = isUrgent(a);
  const search = { skills: VISIT_SKILLS[a.category], address };
  const offerOthers = async (note) => {
    const others = await findFreeSlots({ ...search, fromYmd: a.date, limit: 3 });
    a.slots = others.map(slotAnswer);
    return others.length ? { value: true, goto: 'slot', note } : null;
  };

  // 1. The visit time: the preferred day and part of the day when free, otherwise the customer picks from the next free times.
  let slot = chosen;
  if (!urgent && !slot && !noVisit) {
    const [preferred] = await findFreeSlots({ ...search, fromYmd: a.date, days: 1, window: VISIT_WINDOWS[a.window] || null, limit: 1 });
    slot = preferred ? slotAnswer(preferred) : null;
    if (!slot) {
      const offer = await offerOthers();
      if (offer) return offer;
    }
  }
  if (slot && (await checkSlotFree(slot.technicianId, new Date(slot.start), SERVICE_VISIT_HOURS))) {
    const offer = await offerOthers(say(ctx.lang, 'bookSlotTaken'));
    if (offer) return offer;
    slot = null;
  }

  // 2. From here the booking is saved: the account (new numbers), the ticket and the visit.
  const customer = ctx.user || (await ensureWhatsAppCustomer(ctx.phone, a.name, address));
  ctx.session.customer = customer._id;
  const created = await createTicket({
    customerId: customer._id,
    orderId: order?._id,
    address: order ? null : address,
    category: a.category,
    description: a.issue,
    source: 'whatsapp',
    escalationReason: 'The customer booked a technician visit on WhatsApp.',
    needsTechnician: true,
    autoBook: urgent, // a safety case gets the earliest visit; otherwise the time the customer chose is booked below
    safetyReported: urgent,
  }).catch((err) => {
    if (!err.walletBalance) throw err;
    return { walletBalance: err.walletBalance };
  });
  if (created.walletBalance) return walletEnd(ctx, created.walletBalance);
  const { ticket, duplicate } = created;
  ctx.session.ticket = ticket._id;

  // A visit the ticket already has: booked at once for a safety case, or from an earlier report of the same problem.
  let visit = ticket.appointment
    ? await Appointment.findOne({ _id: ticket.appointment, status: { $in: ACTIVE_VISIT_STATUSES } }).populate('technician', 'name phone')
    : null;
  const hadVisit = Boolean(visit) && duplicate;
  if (!visit && slot) {
    try {
      const technician = await User.findById(slot.technicianId);
      const note = `Booked by the customer on WhatsApp (asked for ${preferredText(ctx)}).`;
      visit = await bookServiceVisit({ ticket, technician, start: new Date(slot.start), notes: note, confirmedByCustomer: true });
      visit.technician = technician;
    } catch (err) {
      console.warn(`[whatsapp] visit booking for ${ticket.ticketId} failed:`, err.message);
    }
  }

  // 3. The confirmation.
  const texts = [];
  if (duplicate) texts.push(say(ctx.lang, 'bookExisting', ticket.ticketId));
  const upcoming = visit && visit.scheduledAt > ctx.now;
  if (upcoming) {
    const technician = `${visit.technician?.name || 'SolarCare technician'}${visit.technician?.phone ? ` (+${visit.technician.phone})` : ''}`;
    texts.push(say(ctx.lang, hadVisit ? 'bookExistingVisit' : 'bookDone', ticket.ticketId, pkWhen(visit.scheduledAt), technician));
    if (ticket.visitConfirmation?.status === 'pending') texts.push(say(ctx.lang, 'bookAnswerVisit'));
  } else {
    texts.push(say(ctx.lang, 'bookNoVisit', ticket.ticketId));
  }
  if (!order) texts.push(say(ctx.lang, 'bookInspection'));
  if (ticket.safetyRelated) texts.push(say(ctx.lang, 'bookSafetyAdvice'));
  if (customer.source !== 'whatsapp') texts.push(say(ctx.lang, 'bookTrack', ctx.link(`/customer/tickets/${ticket.ticketId}`)));
  return { end: texts };
}

defineFlow('booking', {
  steps: [
    {
      // 1. Kind of problem (a number), or the problem in the customer's own words.
      key: 'category',
      expects: 'choice',
      handlesSafety: true,
      ask: (ctx) => say(ctx.lang, 'bookCategory'),
      read: (ctx, input) => {
        const n = parseChoice(input, BOOKING_CATEGORIES.length);
        if (n) {
          const value = BOOKING_CATEGORIES[n - 1];
          return ctx.answers.issue ? withWalletRule(ctx, value, ctx.answers.issue, { value }) : { value };
        }
        const described = SAFETY_KEYWORDS.test(input) || (input.split(/\s+/).length >= 4 && !looksLikeQuestion(input));
        if (!described) return { error: say(ctx.lang, 'bookCategoryHint') };
        ctx.answers.issue = input.slice(0, 1000);
        const category = guessCategory(input);
        return withWalletRule(ctx, category, ctx.answers.issue, { value: category, note: isUrgent({ category, issue: input }) ? say(ctx.lang, 'bookUrgent') : undefined });
      },
    },
    {
      // 2. What happens (skipped when the customer already described it).
      key: 'issue',
      expects: 'text',
      acceptsAnyText: true,
      skip: (ctx) => Boolean(ctx.answers.issue),
      ask: (ctx) => say(ctx.lang, 'bookIssue'),
      read: (ctx, input) => {
        if (input.length < 10) return { error: say(ctx.lang, 'bookIssueHint') };
        const issue = input.slice(0, 1000);
        return withWalletRule(ctx, ctx.answers.category, issue, { value: issue, note: isUrgent({ ...ctx.answers, safety: false, issue }) ? say(ctx.lang, 'bookUrgent') : undefined });
      },
    },
    {
      // 3. Which of the customer's systems (only for customers with an installed system).
      key: 'system',
      expects: 'choice',
      skip: async (ctx) => !(await installedOrders(ctx.user)).length,
      ask: async (ctx) => say(ctx.lang, 'bookSystem', (await installedOrders(ctx.user)).map(orderLabel)),
      read: async (ctx, input) => {
        const orders = await installedOrders(ctx.user);
        const n = parseChoice(input, orders.length + 1);
        if (!n) return { error: say(ctx.lang, 'bookChoiceHint', orders.length + 1) };
        return { value: n <= orders.length ? String(orders[n - 1]._id) : 'other' };
      },
    },
    {
      // 4. Name (only for a number without an account).
      key: 'name',
      expects: 'text',
      skip: (ctx) => Boolean(ctx.user),
      ask: (ctx) => say(ctx.lang, 'bookName'),
      read: (ctx, input) => {
        const name = normalizeInput(input);
        if (name.length < 2 || name.length > 60 || !/[a-z؀-ۿ]{2,}/i.test(name) || /\d/.test(name)) return { error: say(ctx.lang, 'bookNameHint') };
        return { value: name };
      },
    },
    {
      // 5. Address (not asked when the visit is for one of the customer's orders).
      key: 'address',
      expects: 'text',
      skip: (ctx) => Boolean(ctx.answers.system && ctx.answers.system !== 'other'),
      ask: (ctx) => say(ctx.lang, 'bookAddress', savedAddress(ctx.user) ? addressText(savedAddress(ctx.user)) : ''),
      read: (ctx, input) => {
        const saved = savedAddress(ctx.user);
        if (saved && parseChoice(input, 1)) {
          ctx.answers.area = saved.area;
          return { value: saved.line1 };
        }
        if (input.length < 8 || !/[a-z؀-ۿ]/i.test(input)) return { error: say(ctx.lang, 'bookAddressHint') };
        delete ctx.answers.area;
        return { value: input.slice(0, 160) };
      },
    },
    {
      // 6. Area of Lahore (used to match the technician's service area).
      key: 'area',
      expects: 'text',
      skip: (ctx) => Boolean((ctx.answers.system && ctx.answers.system !== 'other') || ctx.answers.area),
      ask: (ctx) => say(ctx.lang, 'bookArea'),
      read: (ctx, input) => {
        const area = normalizeInput(input);
        if (area.length < 2 || area.length > 60) return { error: say(ctx.lang, 'bookAreaHint') };
        return { value: area };
      },
    },
    {
      // 7. Preferred day (a safety case gets the earliest visit instead).
      key: 'date',
      expects: 'date',
      skip: (ctx) => isUrgent(ctx.answers),
      ask: (ctx) => say(ctx.lang, 'bookDate', [1, 2, 3].map((n) => dayLabel(pkDateString(n)))),
      read: (ctx, input) => {
        const n = parseChoice(input, 3);
        const result = n ? { ymd: pkDateString(n) } : parseVisitDate(input);
        if (result.error) return { error: say(ctx.lang, 'bookDateHint', result.error, dayLabel(pkDateString(BOOKING_DAYS_AHEAD))) };
        return { value: result.ymd };
      },
    },
    {
      // 8. Preferred part of the day.
      key: 'window',
      expects: 'choice',
      skip: (ctx) => isUrgent(ctx.answers),
      ask: (ctx) => say(ctx.lang, 'bookWindow'),
      read: (ctx, input) => {
        const n = parseChoice(input, WINDOW_KEYS.length);
        const key = n ? WINDOW_KEYS[n - 1] : WINDOW_WORDS.find(([, pattern]) => pattern.test(input))?.[0];
        return key ? { value: key } : { error: say(ctx.lang, 'bookChoiceHint', WINDOW_KEYS.length) };
      },
    },
    {
      // 9. Summary; the booking is made only after "confirm".
      key: 'confirm',
      expects: 'confirm',
      ask: async (ctx) => {
        const order = await linkedOrder(ctx);
        return say(ctx.lang, 'bookSummary', {
          category: CATEGORY_LABELS[ctx.answers.category],
          issue: ctx.answers.issue.length > 200 ? `${ctx.answers.issue.slice(0, 197)}...` : ctx.answers.issue,
          system: order ? orderLabel(order) : say(ctx.lang, 'bookOtherSystem'),
          address: addressText(order?.address || { line1: ctx.answers.address, area: ctx.answers.area, city: 'Lahore' }),
          when: isUrgent(ctx.answers) ? say(ctx.lang, 'bookEarliest') : preferredText(ctx),
          inspection: order ? '' : say(ctx.lang, 'bookInspection'),
        });
      },
      read: (ctx, input) => (CONFIRM_WORDS.test(normalizeInput(input)) ? completeBooking(ctx) : { error: say(ctx.lang, 'bookConfirmHint') }),
    },
    {
      // 10. Only when the preferred time is taken: the customer picks one of the next free times.
      key: 'slot',
      expects: 'choice',
      skip: () => true,
      ask: (ctx) => say(ctx.lang, 'bookSlots', preferredText(ctx), (ctx.answers.slots || []).map((s) => pkWhen(s.start))),
      read: (ctx, input) => {
        const slots = ctx.answers.slots || [];
        const n = parseChoice(input, slots.length + 1);
        if (!n) return { error: say(ctx.lang, 'bookChoiceHint', slots.length + 1) };
        return n <= slots.length ? completeBooking(ctx, slots[n - 1]) : completeBooking(ctx, null, true);
      },
    },
  ],
});

// =====================================================================
// Ratings in the chat
// =====================================================================
// The n8n "Rating Requests" workflow asks for a reply of 1 to 5. The WhatsApp controller sends
// that reply to answerRating(); the words that follow are the one step of the `rating` flow.

const RATING_REPLY_DAYS = 14; // a rating request can be answered in the chat for this long
const SKIP_WORDS = /^(skip|no|no thanks|nahi|nahin|nothing|kuch nahi)$/i;

/**
 * Reads a rating from a short reply: "4", "4 stars", "4/5" or star emojis.
 * @returns 1 to 5, 0 for a number outside 1 to 5, or null when the message is not a rating
 */
export function parseStars(text) {
  const input = normalizeInput(text);
  const emojis = input.replace(/[\s\uFE0F]/g, '');
  if (/^[⭐★🌟]+$/u.test(emojis)) return [...emojis].length <= 5 ? [...emojis].length : 0;
  const match = /^(\d{1,2})(?:\s*(?:stars?|sitare|\/\s*5|out of 5))?$/i.exec(input);
  if (!match) return null;
  const n = Number(match[1]);
  return n >= 1 && n <= 5 ? n : 0;
}

// The customer's newest completed job that got a rating request and has no review yet, or null.
export async function ratingAwaitingAnswer(customerId, now = new Date()) {
  const jobs = await Appointment.find({
    customer: customerId,
    status: 'completed',
    ratingRequestSentAt: { $gte: new Date(now - RATING_REPLY_DAYS * 86400000) },
  })
    .sort({ ratingRequestSentAt: -1 })
    .populate('order', 'orderId')
    .populate('ticket', 'ticketId category')
    .lean();
  if (!jobs.length) return null;
  const reviews = await Review.find({ appointment: { $in: jobs.map((j) => j._id) } }, 'appointment').lean();
  const reviewed = new Set(reviews.map((r) => String(r.appointment)));
  return jobs.find((j) => !reviewed.has(String(j._id))) || null;
}

/**
 * A reply to the rating request. The stars are saved at once (so the rating is kept even when the
 * customer never writes a review); then the chat asks for a short review or "skip".
 * ctx: { session, user, lang, now }. Returns { handled, texts }.
 */
export async function answerRating(ctx, job, stars) {
  if (!stars) return { handled: 'rating_invalid', texts: [say(ctx.lang, 'rateHint')] };
  try {
    await saveReview({ customerId: ctx.user._id, appointmentId: job._id, stars, source: 'whatsapp' });
  } catch (err) {
    if (err.status !== 409) throw err;
    return { handled: 'rating_done', texts: [say(ctx.lang, 'rateAlready')] };
  }
  setFlow(ctx.session, 'rating', 'review', { answers: { stars }, refs: { appointment: job._id } }, ctx.now);
  const low = stars <= LOW_RATING_STARS;
  return {
    handled: 'rating_saved',
    texts: [say(ctx.lang, low ? 'rateSorry' : 'rateSaved', stars, jobLabel(job)), say(ctx.lang, low ? 'rateReviewAskLow' : 'rateReviewAsk')],
  };
}

defineFlow('rating', {
  // The stars are already saved, so "cancel" says that instead of "Nothing was saved".
  cancelText: (ctx) => say(ctx.lang, 'rateSkipped'),
  steps: [
    {
      // The customer's words about the job, or "skip".
      key: 'review',
      expects: 'text',
      acceptsAnyText: true,
      ask: (ctx) => say(ctx.lang, ctx.answers.stars <= LOW_RATING_STARS ? 'rateReviewAskLow' : 'rateReviewAsk'),
      read: async (ctx, input) => {
        if (SKIP_WORDS.test(normalizeInput(input))) return { end: [say(ctx.lang, 'rateSkipped')] };
        await addReviewText({ customerId: ctx.user?._id, appointmentId: ctx.flow.appointment, text: input });
        return { end: [say(ctx.lang, 'rateDone'), ...(SAFETY_KEYWORDS.test(input) ? [say(ctx.lang, 'rateSafety')] : [])] };
      },
    },
  ],
});
