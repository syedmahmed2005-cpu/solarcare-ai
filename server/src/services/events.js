// Events service: tells n8n that something happened, so n8n can send the WhatsApp messages
// (the backend never calls WAHA). emitEvent POSTs { event, occurredAt, data } to
// N8N_WEBHOOK_BASE + /solarcare-events with the X-Internal-Key header. Fire and forget: it never
// throws and never delays the request; failures are only logged. One emit function per event below.
import { config } from '../config/env.js';
import Setting from '../models/Setting.js';
import Order from '../models/Order.js';
import Warranty from '../models/Warranty.js';
import ChatSession from '../models/ChatSession.js';
import { pkShortDate, pkClock } from '../utils/helpers.js';

const TIMEOUT_MS = 5000;

// Full website link for a path, e.g. link('/customer/orders/SC-2026-0001').
const link = (path) => `${config.clientUrl}${path}`;

// Date and 12-hour time / day only, in Pakistan time ("Thu, 10 Dec" + "9:00 AM" / "10 Dec 2026").
// (whenText = both on one line).
const pkWhen = (d) => ({ dateText: pkShortDate(d), timeText: pkClock(d), whenText: d ? `${pkShortDate(d)}, ${pkClock(d)}` : '' });
const pkDay = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Karachi' }) : '');

// A message recipient: role, name and WhatsApp number (923XXXXXXXXX, or null when unknown).
const person = (role, user) => ({ role, name: user?.name || null, phone: user?.phone || null });

// Name of what an order is for (designed system or package).
const systemNameOf = (order) => order?.system?.name || order?.package?.name || 'Solar system';

/**
 * The language each number last used in the WhatsApp chat: { '923...': 'en' | 'roman' | 'ur' }.
 * Numbers that never wrote are missing; their messages are in English.
 */
export async function chatLanguages(phones) {
  const list = [...new Set(phones.filter(Boolean))];
  if (!list.length) return {};
  const sessions = await ChatSession.find({ channel: 'whatsapp', phone: { $in: list } }, 'phone language').lean();
  return Object.fromEntries(sessions.filter((s) => s.language).map((s) => [s.phone, s.language]));
}

// Adds `language` to people ({ phone }) so n8n writes to each one in their own language.
export async function withLanguages(people) {
  const languages = await chatLanguages(people.map((p) => p.phone)).catch(() => ({}));
  return people.map((p) => ({ ...p, language: languages[p.phone] || 'en' }));
}

// Support and admin WhatsApp numbers from the settings (admin page or .env fallback).
export async function staffNumbers() {
  const { supportWhatsapp, adminWhatsapp } = await Setting.getMany(['supportWhatsapp', 'adminWhatsapp']);
  const [support, admin] = await withLanguages([
    { role: 'support', name: 'SolarCare Support', phone: supportWhatsapp || null },
    { role: 'admin', name: 'SolarCare Admin', phone: adminWhatsapp || null },
  ]);
  return { support, admin };
}

/**
 * Sends one event to n8n. Never throws; returns true when n8n accepted it.
 * Callers do not await it (fire and forget).
 */
export async function emitEvent(name, data) {
  if (!config.n8nWebhookBase) {
    console.warn(`[events] ${name} not sent: N8N_WEBHOOK_BASE is not set`);
    return false;
  }
  try {
    const res = await fetch(`${config.n8nWebhookBase.replace(/\/$/, '')}/solarcare-events`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Internal-Key': config.internalApiKey || '' },
      body: JSON.stringify({ event: name, occurredAt: new Date().toISOString(), data }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!res.ok) throw new Error(`n8n answered HTTP ${res.status}`);
    return true;
  } catch (err) {
    console.warn(`[events] ${name} could not reach n8n: ${err.message}`);
    return false;
  }
}

// Runs an event builder in the background so a mistake in it can never break a request.
function fire(name, build) {
  Promise.resolve()
    .then(build)
    .then(async (data) => data && emitEvent(name, { ...data, recipients: await withLanguages(data.recipients) }))
    .catch((err) => console.warn(`[events] ${name} not sent: ${err.message}`));
}

// =====================================================================
// Orders and payments
// =====================================================================

// Order placed -> customer (pay the advance).
export function emitOrderPlaced({ order, customer }) {
  fire('order_placed', () => ({
    recipients: [person('customer', customer)],
    orderId: order.orderId,
    system: systemNameOf(order),
    totalAmount: order.totalAmount,
    advanceAmount: order.advanceAmount,
    advancePercent: order.advancePercent,
    paymentLink: link(`/customer/orders/${order.orderId}/payment`),
    orderLink: link(`/customer/orders/${order.orderId}`),
  }));
}

// Advance payment verified -> customer (receipt).
export function emitPaymentVerified({ order, customer, method }) {
  fire('payment_verified', () => ({
    recipients: [person('customer', customer)],
    orderId: order.orderId,
    receiptNo: order.payment?.receiptNo,
    amount: order.payment?.receivedAmount ?? order.advanceAmount,
    verifiedBy: method || 'admin',
    receiptLink: link(`/customer/receipts/${order.payment?.receiptNo}/print`),
    orderLink: link(`/customer/orders/${order.orderId}`),
  }));
}

// Payment proof rejected -> customer (reason + submit again).
export function emitPaymentRejected({ order, customer }) {
  fire('payment_rejected', () => ({
    recipients: [person('customer', customer)],
    orderId: order.orderId,
    reason: order.payment?.rejectReason || '',
    paymentLink: link(`/customer/orders/${order.orderId}/payment`),
  }));
}

// Installation scheduled -> customer and technician.
export function emitInstallationScheduled({ order, customer, technician, appointment }) {
  fire('installation_scheduled', () => ({
    recipients: [person('customer', customer), person('technician', technician)],
    orderId: order.orderId,
    system: systemNameOf(order),
    scheduledAt: appointment.scheduledAt,
    ...pkWhen(appointment.scheduledAt),
    durationHours: appointment.durationHours,
    address: appointment.location?.address || '',
    mapUrl: appointment.location?.mapUrl || '',
    technician: { name: technician.name, phone: technician.phone || null },
    customer: { name: customer.name, phone: customer.phone || null },
    orderLink: link(`/customer/orders/${order.orderId}`),
    jobLink: link(`/technician/jobs/${appointment._id}`),
  }));
}

// Installation completed -> customer (receipt + warranty).
export function emitInstallationCompleted({ order, customer, technician, warranty }) {
  fire('installation_completed', () => ({
    recipients: [person('customer', customer)],
    orderId: order.orderId,
    system: systemNameOf(order),
    receiptNo: order.installation?.receiptNo,
    completedText: pkDay(order.installation?.completedAt),
    technicianName: technician?.name || '',
    warrantyUntil: pkDay(warranty?.endDate),
    receiptLink: link(`/customer/receipts/${order.installation?.receiptNo}/print`),
    warrantyLink: link('/customer/warranty'),
  }));
}

// =====================================================================
// Tickets and service visits
// =====================================================================

// What support needs to help at once (proposal): customer, order, warranty, installed system,
// service history, steps already tried and the AI escalation reason.
async function supportAlertDetails(ticket, customer) {
  const order = await Order.findById(ticket.order, 'orderId system package installation.completedAt serviceHistory').populate('package', 'name').lean();
  const warranty = order ? await Warranty.findOne({ order: order._id }, 'endDate status').lean() : null;
  const visits = order?.serviceHistory || [];
  const last = visits[visits.length - 1];
  const historyParts = [];
  if (order?.installation?.completedAt) historyParts.push(`installed ${pkDay(order.installation.completedAt)}`);
  historyParts.push(visits.length ? `${visits.length} service visit${visits.length > 1 ? 's' : ''}, last ${pkDay(last.date)} (${last.problem})` : 'no service visits yet');
  return {
    customer: { name: customer?.name || '', phone: customer?.phone || null },
    orderId: order?.orderId || '',
    installedSystem: systemNameOf(order),
    warrantyStatus: ticket.warranty?.note || (warranty ? `Warranty until ${pkDay(warranty.endDate)}` : 'No warranty record'),
    serviceHistory: historyParts.join('; '),
    stepsTried: ticket.attemptedSteps?.length ? ticket.attemptedSteps : [],
    escalationReason: ticket.escalationReason || ticket.safetyReason || ticket.aiSummary || '',
    adminTicketLink: link(`/admin/tickets/${ticket.ticketId}`),
  };
}

// Ticket created -> customer; a safety ticket from the website also alerts support.
export function emitTicketCreated({ ticket, customer, categoryLabel }) {
  fire('ticket_created', async () => {
    const recipients = [person('customer', customer)];
    let supportAlert = null;
    if (ticket.safetyRelated && ticket.source === 'web') {
      recipients.push((await staffNumbers()).support);
      supportAlert = await supportAlertDetails(ticket, customer);
    }
    return {
      recipients,
      ticketId: ticket.ticketId,
      category: categoryLabel,
      safetyRelated: Boolean(ticket.safetyRelated),
      summary: ticket.aiSummary || ticket.description.slice(0, 160),
      ticketLink: link(`/customer/tickets/${ticket.ticketId}`),
      supportAlert,
    };
  });
}

// A chatbot escalation (or a bot report linked to an open ticket) -> support alert.
export function emitBotEscalation({ ticket, customer, categoryLabel, channel }) {
  fire('bot_escalation', async () => ({
    recipients: [(await staffNumbers()).support],
    ticketId: ticket.ticketId,
    category: categoryLabel,
    safetyRelated: Boolean(ticket.safetyRelated),
    channel: channel || ticket.source, // where this report came from (a duplicate keeps the first ticket's source)
    supportAlert: await supportAlertDetails(ticket, customer),
  }));
}

// Visit booked or moved -> customer (confirm in the portal) and technician.
// A time the customer chose on WhatsApp (confirmed) was already confirmed in that chat, so only the technician is told.
export function emitVisitScheduled({ ticket, customer, technician, appointment, categoryLabel, moved = false, confirmed = false }) {
  fire(moved ? 'visit_moved' : 'visit_scheduled', () => ({
    recipients: [...(confirmed ? [] : [person('customer', customer)]), person('technician', technician)],
    ticketId: ticket.ticketId,
    category: categoryLabel,
    safetyRelated: Boolean(ticket.safetyRelated),
    scheduledAt: appointment.scheduledAt,
    ...pkWhen(appointment.scheduledAt),
    durationHours: appointment.durationHours,
    address: appointment.location?.address || '',
    mapUrl: appointment.location?.mapUrl || '',
    technician: { name: technician.name, phone: technician.phone || null },
    customer: { name: customer.name, phone: customer.phone || null },
    ticketLink: link(`/customer/tickets/${ticket.ticketId}`),
    jobLink: link(`/technician/jobs/${appointment._id}`),
  }));
}

// Visit booked automatically (safety / bot escalation) -> admin.
export function emitVisitAutoBooked({ ticket, customer, technician, appointment, categoryLabel }) {
  fire('visit_auto_booked', async () => ({
    recipients: [(await staffNumbers()).admin],
    ticketId: ticket.ticketId,
    category: categoryLabel,
    customer: { name: customer.name, phone: customer.phone || null },
    technician: { name: technician.name, phone: technician.phone || null },
    ...pkWhen(appointment.scheduledAt),
    reason: ticket.safetyReason || ticket.escalationReason || '',
    bookingNote: appointment.notes || '',
    adminTicketLink: link(`/admin/tickets/${ticket.ticketId}`),
  }));
}

// Ticket resolved -> customer.
export function emitTicketResolved({ ticket, customer, resolution, categoryLabel }) {
  fire('ticket_resolved', () => ({
    recipients: [person('customer', customer)],
    ticketId: ticket.ticketId,
    category: categoryLabel,
    resolution: resolution || '',
    ticketLink: link(`/customer/tickets/${ticket.ticketId}`),
  }));
}

// =====================================================================
// Reviews
// =====================================================================

// A 1 or 2 star rating (website or WhatsApp) -> admin.
export function emitLowRating({ review, customer, technician, jobName }) {
  fire('low_rating', async () => ({
    recipients: [(await staffNumbers()).admin],
    stars: review.stars,
    text: review.text || '',
    ratedOn: review.source === 'whatsapp' ? 'WhatsApp' : 'the website',
    job: jobName,
    customer: { name: customer?.name || null, phone: customer?.phone || null },
    technician: { name: technician?.name || null },
    adminReviewsLink: link('/admin/reviews'),
  }));
}
