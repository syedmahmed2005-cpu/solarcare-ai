// Tickets service (tickets module): creates complaint tickets for the website and, later, the
// chatbot (createTicketFromBot). Steps: duplicate check (same order + category within 7 days,
// or Gemini says it is the same problem), Gemini classification (category check, safety,
// summary) with a keyword fallback for safety, warranty check, and the "ticket created" emails.
import Ticket, { OPEN_TICKET_STATUSES } from '../models/Ticket.js';
import Order from '../models/Order.js';
import User from '../models/User.js';
import Warranty from '../models/Warranty.js';
import { ApiError } from '../utils/ApiError.js';
import { runInBackground } from '../utils/helpers.js';
import { classifyComplaint } from './ai.js';
import { notifyTicketCreated } from './notify.js';

export const CATEGORY_LABELS = {
  no_power: 'No power',
  low_output: 'Low output',
  inverter_error: 'Inverter error',
  panel_damage: 'Panel damage',
  wiring: 'Wiring / electrical',
  billing: 'Billing',
  other: 'Other',
};

// Fallback only (when Gemini fails): words that make a complaint safety-related.
export const SAFETY_KEYWORDS = /\b(sparks?|sparking|burn(ing|t)?|smell of burning|smoke|smoking|fire|flames?|shocks?|shocked|electrocut\w*|melt(ed|ing)?|short[- ]circuit)\b/i;

// What the customer must do at once when a complaint is safety-related.
export const SAFETY_ADVICE = [
  'Switch off the solar isolator (DC switch) and the solar AC breaker, if you can reach them safely.',
  'Do not touch the panels, inverter, battery or any wires.',
  'Keep children and pets away. If there is smoke or fire, leave the area and call Rescue 1122.',
  'A technician will contact you to arrange a visit — please do not switch the system back on until then.',
];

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

/**
 * Creates a ticket, or links the report to an existing open ticket when it is a duplicate.
 * @returns {Promise<{ ticket, duplicate: boolean, reason?: string }>}
 */
export async function createTicket({ customerId, orderId, category, description, photos = [], source = 'web', attemptedSteps = [], escalationReason = '' }) {
  const order = await Order.findOne({ _id: orderId, customer: customerId });
  if (!order) throw ApiError.badRequest('Choose one of your orders', [{ field: 'orderId', message: 'Choose one of your orders' }]);

  // Open tickets for the same order in the last 7 days (for both duplicate checks).
  const since = new Date(Date.now() - DUPLICATE_WINDOW_DAYS * DAY_MS);
  const recentOpen = await Ticket.find({ customer: customerId, order: order._id, status: { $in: OPEN_TICKET_STATUSES }, createdAt: { $gte: since } }).sort({ createdAt: -1 });
  const sameCategory = recentOpen.find((t) => t.category === category);

  const result = await classify({
    category,
    description,
    openTickets: recentOpen.map((t) => ({ ticketId: t.ticketId, category: t.category, summary: t.aiSummary || t.description.slice(0, 160) })),
  });
  // Wiring / electrical complaints are always safety-related (category rule).
  const safetyRelated = result.safetyRelated || category === 'wiring';
  const safetyReason = result.safetyReason || (category === 'wiring' ? 'Wiring / electrical faults can cause shocks or fire.' : '');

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
    await duplicate.save();
    return { ticket: duplicate, duplicate: true, reason };
  }

  // 2. New ticket.
  const ticket = await Ticket.create({
    customer: customerId,
    order: order._id,
    category,
    description,
    photos,
    source,
    priority: safetyRelated ? 'high' : 'normal',
    safetyRelated,
    safetyReason: safetyRelated ? safetyReason : undefined,
    requiresVisit: safetyRelated,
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
  return { ticket, duplicate: false };
}

// For the chatbot (Day 3): opens a ticket for a case the bot could not resolve, with the steps
// the customer already tried and the AI escalation reason (shown to support and in the alert).
export function createTicketFromBot({ customerId, orderId, category = 'other', description, attemptedSteps = [], escalationReason, channel = 'bot' }) {
  return createTicket({
    customerId,
    orderId,
    category,
    description,
    source: channel === 'whatsapp' ? 'whatsapp' : 'bot',
    attemptedSteps,
    escalationReason,
  });
}
