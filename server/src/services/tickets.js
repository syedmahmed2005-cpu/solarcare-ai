// Tickets service (tickets module): creates complaint tickets for the website and, later, the
// chatbot (createTicketFromBot). Steps: duplicate check (same order + category within 7 days,
// or Gemini says it is the same problem), Gemini classification (category check, safety,
// summary) with a keyword fallback for safety, warranty check, the "ticket created" emails, and
// for safety tickets (or bot escalations needing a technician) an automatic visit booking.
// bookServiceVisit is also used by the admin to book or move a visit. A ticket from the WhatsApp
// booking may have no order (a system SolarCare did not install); it then carries its own address.
import Ticket, { OPEN_TICKET_STATUSES } from '../models/Ticket.js';
import Order from '../models/Order.js';
import '../models/Package.js'; // registers the model used by populate('package')
import User from '../models/User.js';
import Warranty from '../models/Warranty.js';
import Appointment from '../models/Appointment.js';
import TechnicianProfile from '../models/TechnicianProfile.js';
import { ApiError } from '../utils/ApiError.js';
import { pkDateString, runInBackground } from '../utils/helpers.js';
import { classifyComplaint } from './ai.js';
import { suggestTechnicians, findFreeSlots, checkSlotFree, VISIT_WINDOWS, SERVICE_VISIT_HOURS } from './scheduling.js';
import { notifyTicketCreated, notifyVisitScheduled } from './notify.js';
import { emitTicketCreated, emitBotEscalation, emitVisitScheduled, emitVisitAutoBooked } from './events.js';
import { createInAppNotification } from './inAppNotifications.js';
import { walletSummary } from './wallet.js';

export const CATEGORY_LABELS = {
  no_power: 'No power',
  low_output: 'Low output',
  inverter_error: 'Inverter error',
  panel_damage: 'Panel damage',
  wiring: 'Wiring / electrical',
  billing: 'Billing',
  other: 'Other',
};

// Words that make a complaint safety-related, in the three chat languages. They also work when
// Gemini is down, so a danger is never missed or refused because of an overdue payment.
const SAFETY_WORDS = [
  /\b(sparks?|sparking|burn(ing|t)?|smell of burning|smoke|smoking|fire|flames?|shocks?|shocked|electrocut\w*|melt(ed|ing)?|short[- ]circuit)\b/, // English
  /\b(ch[ie]ngar(i|ee|iyan|iya|ian)|dhu+w?a+n?|aag|jal(ne|nay) ki (boo?|bu|badbu|badboo|smell)|jal (raha|rahi|gaya|gayi|gai)|(current|karant|karent|bijli ka jhatka) (lag|laga|lagi|lagta|lagti|lagna|lag raha|maar|mar)\w*|jhatk[ae]|pighal\w*)\b/, // Roman Urdu
  /(?<![\u0600-\u06FF])(چنگاری|چنگاریاں|دھواں|دھوئیں|آگ|شعلے|جلنے کی (بو|بدبو)|جل (رہا|رہی|گیا|گئی)|کرنٹ (لگ|لگا|لگتا|لگنا|مار)|جھٹکا|جھٹکے|پگھل)(?![\u0600-\u06FF])/, // Urdu
];
export const SAFETY_KEYWORDS = new RegExp(SAFETY_WORDS.map((part) => part.source).join('|'), 'i');

// What the customer must do at once when a complaint is safety-related.
export const SAFETY_ADVICE = [
  'Switch off the solar isolator (DC switch) and the solar AC breaker, if you can reach them safely.',
  'Do not touch the panels, inverter, battery or any wires.',
  'Keep children and pets away. If there is smoke or fire, leave the area and call Rescue 1122.',
  'A technician will contact you to arrange a visit — please do not switch the system back on until then.',
];

// Technician skills a service visit needs, per complaint category.
export const VISIT_SKILLS = {
  no_power: { required: ['maintenance'], preferred: ['inverter', 'wiring', 'battery'] },
  low_output: { required: ['maintenance'], preferred: ['inverter', 'installation'] },
  inverter_error: { required: ['inverter'], preferred: ['maintenance', 'wiring'] },
  panel_damage: { required: ['installation'], preferred: ['maintenance'] },
  wiring: { required: ['wiring'], preferred: ['maintenance', 'inverter'] },
  billing: { required: ['net-metering'], preferred: ['maintenance'] },
  other: { required: ['maintenance'], preferred: ['inverter', 'wiring'] },
};
const ACTIVE_VISIT_STATUSES = ['scheduled', 'en_route', 'in_progress'];

const DUPLICATE_WINDOW_DAYS = 7;
const DAY_MS = 86400000;

// Warranty part a complaint category is about (null = the whole system).
const CATEGORY_PART = {
  inverter_error: { label: 'Inverter', match: /inverter/i },
  no_power: { label: 'Inverter', match: /inverter/i },
  panel_damage: { label: 'Solar panels', match: /panel/i },
  low_output: { label: 'Solar panels', match: /panel/i },
  wiring: { label: 'Installation workmanship', match: /installation/i },
};

// Day, month and year in Pakistan time.
const formatDay = (d) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Karachi' });

// Is the system (or the part the complaint is about) under warranty right now?
export async function warrantyCheck(order, category) {
  if (!order) return { underWarranty: false, part: 'System', note: 'Not installed by SolarCare, so there is no SolarCare warranty.' };
  const warranty = await Warranty.findOne({ order: order._id }).lean();
  if (!warranty) {
    return {
      underWarranty: false,
      part: 'System',
      note: order.status === 'completed' ? 'No warranty record was found for this order.' : 'The warranty starts when the installation is completed.',
    };
  }
  const now = new Date();
  const partRule = CATEGORY_PART[category];
  const line = partRule && warranty.equipment.find((e) => partRule.match.test(e.item));
  const endDate = line ? line.endDate : warranty.endDate;
  const label = line ? line.item : 'System';
  const underWarranty = warranty.status === 'active' && new Date(endDate) > now;
  return {
    underWarranty,
    part: label,
    endDate,
    note: underWarranty ? `${label} warranty is valid until ${formatDay(endDate)}.` : `${label} warranty ended on ${formatDay(endDate)}.`,
  };
}

// Gemini classification, or the keyword rule when Gemini cannot be reached.
async function classify({ category, description, openTickets }) {
  try {
    const categories = Object.entries(CATEGORY_LABELS).map(([key, label]) => ({ key, label }));
    const ai = await classifyComplaint({ category, description, categories, openTickets });
    return { ...ai, classifiedBy: 'gemini' };
  } catch (err) {
    console.warn('[tickets] Gemini classification failed, using the keyword rule:', err.message);
    const keywordSafety = SAFETY_KEYWORDS.test(description);
    return {
      suggestedCategory: category,
      categoryMatches: true,
      safetyRelated: keywordSafety,
      safetyReason: keywordSafety ? 'The description mentions a fire, smoke, sparks, burning or shock risk.' : '',
      summary: description.length > 160 ? `${description.slice(0, 157)}…` : description,
      duplicateOf: '',
      classifiedBy: 'keywords',
    };
  }
}

// What the customer still owes on orders whose payment due date has passed (0 = nothing is overdue).
async function overdueBalance(customerId) {
  const orders = await Order.find({ customer: customerId, status: { $ne: 'cancelled' } }, 'orderId status totalAmount advanceAmount payment paymentDueDate').lean();
  return walletSummary(orders).overdueAmount;
}

// Refusal of a normal ticket for an overdue payment. `walletBalance` lets the WhatsApp bot explain it in the chat's language.
function walletError(balance) {
  const error = ApiError.forbidden(`Please pay your overdue balance of PKR ${Math.round(balance).toLocaleString('en-PK')} before submitting a complaint. Safety problems (sparks, smoke, burning smell, electric shock) can always be reported.`);
  error.walletBalance = balance;
  return error;
}

/**
 * Wallet rule, checked before the customer answers more questions (WhatsApp booking): an overdue
 * payment blocks a normal ticket, never a safety report. A balance that is not due yet blocks nothing.
 * Gemini is asked only when a payment is overdue.
 * @returns {Promise<{ blockedBalance: number, safetyRelated: boolean }>}
 */
export async function checkWalletRule({ customerId, category, description }) {
  const balance = await overdueBalance(customerId);
  if (!balance) return { blockedBalance: 0, safetyRelated: false };
  const safetyRelated = category === 'wiring' || SAFETY_KEYWORDS.test(description)
    || (await classify({ category, description, openTickets: [] })).safetyRelated;
  return { blockedBalance: safetyRelated ? 0 : balance, safetyRelated };
}

/**
 * Creates a ticket, or links the report to an existing open ticket when it is a duplicate.
 * @returns {Promise<{ ticket, duplicate: boolean, reason?: string }>}
 */
// `address` (instead of orderId) is for a system SolarCare did not install; autoBook = false leaves
// the visit to the caller (the WhatsApp booking books the time the customer chose).
// Wallet rule: an overdue payment refuses a normal ticket. Safety reports (safetyReported = the bot or
// the booking already found a danger) and a handoff to a person (handoff) are always allowed.
// uploadPhotos() is called only for an accepted report, so a refused one leaves no files behind.
export async function createTicket({ customerId, orderId, address = null, category, description, photos = [], uploadPhotos = null, source = 'web', attemptedSteps = [], escalationReason = '', needsTechnician = false, autoBook = true, safetyReported = false, handoff = false }) {
  const order = orderId ? await Order.findOne({ _id: orderId, customer: customerId }) : null;
  if (!order && (orderId || !address?.line1)) throw ApiError.badRequest('Choose one of your orders', [{ field: 'orderId', message: 'Choose one of your orders' }]);

  // Open tickets for the same order (or, without an order, the same customer) in the last 7 days (for both duplicate checks).
  const since = new Date(Date.now() - DUPLICATE_WINDOW_DAYS * DAY_MS);
  const recentOpen = await Ticket.find({ customer: customerId, order: order?._id || null, status: { $in: OPEN_TICKET_STATUSES }, createdAt: { $gte: since } }).sort({ createdAt: -1 });
  const sameCategory = recentOpen.find((t) => t.category === category);

  const result = await classify({
    category,
    description,
    openTickets: recentOpen.map((t) => ({ ticketId: t.ticketId, category: t.category, summary: t.aiSummary || t.description.slice(0, 160) })),
  });
  // Wiring / electrical complaints are always safety-related (category rule).
  const safetyRelated = result.safetyRelated || category === 'wiring' || safetyReported;
  const safetyReason = result.safetyReason
    || (category === 'wiring' ? 'Wiring / electrical faults can cause shocks or fire.' : safetyReported ? 'The customer reported a possible danger in the chat.' : '');

  if (!safetyRelated) {
    const balance = await overdueBalance(customerId);
    if (balance && !handoff) throw walletError(balance);
    // A handoff with an overdue payment reaches the team, but does not book a technician by itself.
    if (balance) needsTechnician = false;
  }
  if (uploadPhotos) photos = await uploadPhotos();

  // 1. Duplicate: link the report to the existing ticket instead of creating a new one.
  const duplicate = sameCategory || recentOpen.find((t) => t.ticketId === result.duplicateOf);
  if (duplicate) {
    const reason = sameCategory
      ? `Same order and category as ${duplicate.ticketId}, reported in the last ${DUPLICATE_WINDOW_DAYS} days`
      : `Gemini found it describes the same problem as ${duplicate.ticketId}`;
    duplicate.linkedReports.push({ description, photos, source, reason });
    duplicate.photos.push(...photos);
    duplicate.messages.push({ from: 'customer', by: customerId, text: `(Reported again) ${description}` });
    if (safetyRelated && !duplicate.safetyRelated) {
      duplicate.set({ safetyRelated: true, safetyReason, priority: 'high', requiresVisit: true });
      duplicate.messages.push({ from: 'system', text: `Marked safety-related after a new report. Safety advice: ${SAFETY_ADVICE.join(' ')}` });
      duplicate.history.push({ status: duplicate.status, note: 'Marked safety-related after a new report' });
    }
    // A bot escalation that needs a technician also needs one on the existing ticket.
    if (needsTechnician && !duplicate.requiresVisit) {
      duplicate.requiresVisit = true;
      duplicate.history.push({ status: duplicate.status, note: `Escalated by the ${source === 'whatsapp' ? 'WhatsApp' : 'chat'} bot: technician visit needed` });
    }
    if (escalationReason && !duplicate.escalationReason) duplicate.escalationReason = escalationReason;
    await duplicate.save();
    // A report that turned the ticket into a safety case (or needs a technician) gets a visit at once.
    if (source === 'bot' || source === 'whatsapp') {
      const reporter = await User.findById(customerId, 'name email phone');
      emitBotEscalation({ ticket: duplicate, customer: reporter, categoryLabel: CATEGORY_LABELS[duplicate.category], channel: source });
    }
    if (autoBook && duplicate.requiresVisit && !duplicate.appointment) await autoBookVisit(duplicate);
    return { ticket: duplicate, duplicate: true, reason };
  }

  // 2. New ticket.
  const ticket = await Ticket.create({
    customer: customerId,
    order: order?._id,
    address: order ? undefined : address,
    category,
    description,
    photos,
    source,
    priority: safetyRelated ? 'high' : 'normal',
    safetyRelated,
    safetyReason: safetyRelated ? safetyReason : undefined,
    requiresVisit: safetyRelated || needsTechnician,
    classifiedBy: result.classifiedBy,
    aiSummary: result.summary,
    aiSuggestedCategory: result.suggestedCategory,
    attemptedSteps,
    escalationReason: escalationReason || undefined,
    warranty: await warrantyCheck(order, category),
    messages: [
      { from: 'customer', by: customerId, text: description },
      ...(safetyRelated ? [{ from: 'system', text: `Safety advice: ${SAFETY_ADVICE.join(' ')}` }] : []),
    ],
  });

  const customer = await User.findById(customerId, 'name email phone');
  runInBackground(notifyTicketCreated({ ticket, customer, order, categoryLabel: CATEGORY_LABELS[category] }), 'ticket_created emails');
  emitTicketCreated({ ticket, customer, categoryLabel: CATEGORY_LABELS[category] });
  if (source === 'bot' || source === 'whatsapp') emitBotEscalation({ ticket, customer, categoryLabel: CATEGORY_LABELS[category] });

  // Safety tickets and bot escalations that need a technician: book the visit automatically.
  if (autoBook && ticket.requiresVisit) await autoBookVisit(ticket);
  return { ticket, duplicate: false };
}

// Day and time in Pakistan time, e.g. "Thu, 26 Nov, 09:00".
const formatWhen = (d) =>
  new Date(d).toLocaleString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Karachi' });

/**
 * Books a service visit for a ticket, or moves the existing one (new time and/or technician).
 * Sets the ticket to "visit scheduled", asks the customer to confirm in the portal, and emails
 * the customer and the technician (and the admin when it was booked automatically).
 * confirmedByCustomer = the customer chose this time, so no confirmation is asked.
 */
export async function bookServiceVisit({
  ticket,
  technician,
  start,
  notes,
  byUserId = null,
  auto = false,
  confirmedByCustomer = false,
  notifyCustomerOnSelection = false,
}) {
  const existing = ticket.appointment ? await Appointment.findById(ticket.appointment) : null;
  const moving = existing && ACTIVE_VISIT_STATUSES.includes(existing.status);
  const previousTechnicianId = moving ? existing.technician : null;
  if (moving && existing.status !== 'scheduled') throw ApiError.conflict('The technician has already started this visit, so it cannot be moved');
  if (start <= new Date()) throw ApiError.badRequest('The visit time must be in the future', [{ field: 'scheduledAt', message: 'Choose a future date and time' }]);
  const slotProblem = await checkSlotFree(technician._id, start, SERVICE_VISIT_HOURS, moving ? existing._id : null);
  if (slotProblem) throw ApiError.conflict(slotProblem, [{ field: 'scheduledAt', message: slotProblem }]);

  const order = ticket.order ? await Order.findById(ticket.order).populate('package', 'name') : null;
  const address = order?.address || ticket.address || {};
  const customer = await User.findById(ticket.customer, 'name email phone');
  let appointment;
  if (moving) {
    // Move the visit; the workload moves with it when the technician changes.
    if (String(existing.technician) !== String(technician._id)) {
      await TechnicianProfile.updateOne({ user: existing.technician, activeJobs: { $gt: 0 } }, { $inc: { activeJobs: -1 } });
      await TechnicianProfile.updateOne({ user: technician._id }, { $inc: { activeJobs: 1 } });
    }
    existing.set({ technician: technician._id, scheduledAt: start, reminderSent: false, etaSent: false, ...(notes ? { notes } : {}) });
    existing.statusHistory.push({ status: 'scheduled', by: byUserId });
    appointment = await existing.save();
  } else {
    const addressText = [address.line1, address.area, address.city].filter(Boolean).join(', ');
    appointment = await Appointment.create({
      type: 'service',
      ticket: ticket._id,
      order: order?._id,
      technician: technician._id,
      customer: customer._id,
      scheduledAt: start,
      durationHours: SERVICE_VISIT_HOURS,
      location: {
        address: addressText,
        mapUrl: address.mapUrl || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(addressText)}`,
      },
      equipment: [order?.system?.name || order?.package?.name].filter(Boolean),
      notes,
      statusHistory: [{ status: 'scheduled', by: byUserId }],
    });
    await TechnicianProfile.updateOne({ user: technician._id }, { $inc: { activeJobs: 1 } });
  }

  const when = formatWhen(start);
  const how = moving ? (auto ? 'moved automatically' : 'moved') : auto ? 'booked automatically' : 'scheduled';
  ticket.set({
    status: 'visit_scheduled',
    assignedTechnician: technician._id,
    appointment: appointment._id,
    visitConfirmation: { status: confirmedByCustomer ? 'confirmed' : 'pending', at: new Date() },
  });
  ticket.history.push({ status: 'visit_scheduled', note: `Visit ${how}: ${technician.name} on ${when}`, by: byUserId });
  ticket.messages.push({
    from: 'system',
    text: `A technician visit is ${how}: ${technician.name} on ${when}. ${confirmedByCustomer ? 'The customer chose this time.' : 'Please confirm this time or ask for another time below.'}`,
  });
  await ticket.save();

  runInBackground(createInAppNotification({
    userId: technician._id,
    type: moving ? 'service_visit_moved' : 'service_visit_assigned',
    title: moving ? 'Service visit updated' : 'New service visit assigned',
    text: `${ticket.ticketId} · ${CATEGORY_LABELS[ticket.category]} · ${when}`,
    link: `/technician/jobs/${appointment._id}`,
    payload: { ticketId: ticket.ticketId, appointmentId: appointment._id },
  }), 'technician visit in-app notification');
  if (previousTechnicianId && String(previousTechnicianId) !== String(technician._id)) {
    runInBackground(createInAppNotification({
      userId: previousTechnicianId,
      type: 'service_visit_reassigned',
      title: 'Service visit reassigned',
      text: `${ticket.ticketId} has been reassigned and is no longer in your schedule.`,
      link: '/technician/schedule',
      payload: { ticketId: ticket.ticketId, appointmentId: appointment._id },
    }), 'previous technician reassignment in-app notification');
  }

  runInBackground(
    notifyVisitScheduled({ ticket, customer, order, technician, appointment, categoryLabel: CATEGORY_LABELS[ticket.category], auto, moved: Boolean(moving), confirmed: confirmedByCustomer }),
    'visit_scheduled emails',
  );
  emitVisitScheduled({
    ticket,
    customer,
    technician,
    appointment,
    categoryLabel: CATEGORY_LABELS[ticket.category],
    moved: Boolean(moving),
    confirmed: confirmedByCustomer && !notifyCustomerOnSelection,
  });
  if (auto) emitVisitAutoBooked({ ticket, customer, technician, appointment, categoryLabel: CATEGORY_LABELS[ticket.category] });
  return appointment;
}

// Books or moves a portal customer's visit on the exact requested day and part of day.
// Only a qualified, available technician is considered. The current appointment is ignored
// while searching for a replacement, then the selected slot is checked again before saving.
export async function scheduleCustomerRequestedVisit({ ticket, preferredYmd, window }) {
  if (!OPEN_TICKET_STATUSES.includes(ticket.status)) {
    throw ApiError.conflict('This ticket is no longer open, so its visit cannot be scheduled');
  }
  const existing = ticket.appointment ? await Appointment.findById(ticket.appointment) : null;
  const moving = existing && ACTIVE_VISIT_STATUSES.includes(existing.status);
  if (moving && existing.status !== 'scheduled') {
    throw ApiError.conflict('The technician has already started this visit, so it cannot be moved');
  }

  const order = ticket.order ? await Order.findById(ticket.order, 'address').lean() : null;
  const address = order?.address || ticket.address || {};
  const unavailable = 'No technician is free for this date and time. Select another date or time.';
  const slots = await findFreeSlots({
    fromYmd: preferredYmd,
    days: 1,
    hours: SERVICE_VISIT_HOURS,
    window: VISIT_WINDOWS[window] || null,
    skills: VISIT_SKILLS[ticket.category],
    address,
    limit: 6,
    strictSkills: true,
    excludeAppointmentId: moving ? existing._id : null,
  });

  for (const slot of slots) {
    const start = new Date(slot.start);
    const slotProblem = await checkSlotFree(slot.technician._id, start, SERVICE_VISIT_HOURS, moving ? existing._id : null);
    if (slotProblem) continue;
    const technician = await User.findOne({ _id: slot.technician._id, role: 'technician', isActive: true });
    if (!technician) continue;
    try {
      const appointment = await bookServiceVisit({
        ticket,
        technician,
        start,
        notes: `Customer selected ${preferredYmd} (${window}) in the portal`,
        byUserId: ticket.customer,
        confirmedByCustomer: true,
        notifyCustomerOnSelection: true,
      });
      return { appointment, technician, moved: Boolean(moving) };
    } catch (error) {
      // Another request may have taken the slot after the search. Try the next exact-day slot.
      if (error instanceof ApiError && error.status === 409 && error.details?.some((detail) => detail.field === 'scheduledAt')) continue;
      throw error;
    }
  }

  throw ApiError.conflict(unavailable, [
    { field: 'date', message: unavailable },
    { field: 'window', message: unavailable },
  ]);
}

// Books the best technician at the earliest free slot (scheduling engine, skills from the
// category). If nobody is free, the ticket waits for the admin (noted on the ticket).
export async function autoBookVisit(ticket) {
  const order = ticket.order ? await Order.findById(ticket.order, 'address preferredDate').lean() : { address: ticket.address };
  const suggestions = await suggestTechnicians(order, null, {
    hours: SERVICE_VISIT_HOURS,
    skills: VISIT_SKILLS[ticket.category],
    preferredYmd: pkDateString(1),
  });
  // Best eligible technician; otherwise anyone free (the admin email says the skills are missing).
  const best = suggestions.find((s) => s.eligible) || suggestions.find((s) => s.earliestSlot);
  if (!best) {
    ticket.messages.push({ from: 'system', text: 'No technician is free in the next 30 days. Our team will arrange the visit with you.' });
    ticket.history.push({ status: ticket.status, note: 'Automatic visit booking failed: no free technician' });
    await ticket.save();
    return null;
  }
  try {
    const technician = await User.findById(best.technician._id);
    const reason = ticket.safetyRelated ? 'a safety ticket' : 'a bot escalation';
    const note = best.eligible ? `Booked automatically for ${reason}` : `Booked automatically for ${reason}; missing skill: ${best.missingSkills.join(', ')}`;
    return await bookServiceVisit({ ticket, technician, start: new Date(best.earliestSlot), notes: note, auto: true });
  } catch (err) {
    console.warn(`[tickets] automatic visit booking for ${ticket.ticketId} failed:`, err.message);
    ticket.history.push({ status: ticket.status, note: `Automatic visit booking failed: ${err.message}` });
    await ticket.save();
    return null;
  }
}

// For the chatbot (Day 3): opens a ticket for a case the bot could not resolve, with the steps
// the customer already tried and the AI escalation reason (shown to support and in the alert).
// needsTechnician = true books a visit automatically (like a safety ticket).
export function createTicketFromBot({ customerId, orderId, category = 'other', description, attemptedSteps = [], escalationReason, channel = 'bot', needsTechnician = false, safetyReported = false, handoff = false }) {
  return createTicket({
    customerId,
    orderId,
    category,
    description,
    source: channel === 'whatsapp' ? 'whatsapp' : 'bot',
    attemptedSteps,
    escalationReason,
    needsTechnician,
    safetyReported,
    handoff,
  });
}
