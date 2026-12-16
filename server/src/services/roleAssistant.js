// Role-scoped facts and deterministic answers for the Admin and Technician assistants.
// Every database query is constrained by the authenticated role; technicians can only
// receive their own assigned appointments.
import Appointment from '../models/Appointment.js';
import InventoryItem from '../models/InventoryItem.js';
import Order from '../models/Order.js';
import TechnicianProfile from '../models/TechnicianProfile.js';
import Ticket from '../models/Ticket.js';
import { PAYMENT_ADMIN_FILTER } from './paymentFlow.js';
import { pkDateString } from '../utils/helpers.js';

const ACTIVE_APPOINTMENT_STATUSES = ['scheduled', 'en_route', 'in_progress'];
const OPEN_TICKET_STATUSES = ['open', 'in_review', 'visit_scheduled'];
const STAFF_DATA_PATTERN = /\b(appointment|appointments|job|jobs|schedule|summary|today|tomorrow|yesterday|aaj|kal|date|orders?|payments?|revenue|tickets?|inventory|stock|overdue|visits?|installations?)\b/i;
const ymdFormatter = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit', day: '2-digit' });

const addDays = (ymd, days) => {
  const date = new Date(`${ymd}T12:00:00+05:00`);
  date.setUTCDate(date.getUTCDate() + days);
  return ymdFormatter.format(date);
};

const validYmd = (value) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return null;
  const date = new Date(`${value}T12:00:00+05:00`);
  return !Number.isNaN(date.getTime()) && ymdFormatter.format(date) === value ? value : null;
};

// Reads the common dates staff use in chat. Ambiguous "kal" means tomorrow unless
// the message also says "yesterday"/"guzishta".
export function parseRoleAssistantDate(text, today = pkDateString()) {
  const value = String(text || '').toLowerCase();
  const iso = value.match(/\b(20\d{2}-\d{2}-\d{2})\b/)?.[1];
  if (iso && validYmd(iso)) return iso;
  const typed = value.match(/\b(\d{1,2})[\/-](\d{1,2})[\/-](20\d{2})\b/);
  if (typed) {
    const ymd = `${typed[3]}-${typed[2].padStart(2, '0')}-${typed[1].padStart(2, '0')}`;
    if (validYmd(ymd)) return ymd;
  }
  if (/\b(yesterday|guzishta kal|pichla kal)\b/i.test(value)) return addDays(today, -1);
  if (/\b(tomorrow|kal)\b/i.test(value)) return addDays(today, 1);
  if (/\b(today|aaj)\b/i.test(value)) return today;
  return null;
}

export function isStaffDataQuestion(question) {
  return STAFF_DATA_PATTERN.test(String(question || ''));
}

const dayRange = (ymd) => {
  const start = new Date(`${ymd}T00:00:00+05:00`);
  return { start, end: new Date(start.getTime() + 86400000) };
};

export function technicianAppointmentFilter(technicianId, start, end) {
  return {
    technician: technicianId,
    status: { $ne: 'cancelled' },
    scheduledAt: { $gte: start, $lt: end },
  };
}

const pkDateTime = (value) => new Date(value).toLocaleString('en-GB', {
  weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Karachi',
});

const appointmentFact = (job) => ({
  id: String(job._id),
  type: job.type,
  status: job.status,
  scheduledAt: pkDateTime(job.scheduledAt),
  customerName: job.customer?.name || 'Customer',
  customerPhone: job.customer?.phone ? `+${job.customer.phone}` : '',
  address: job.location?.address || job.order?.address?.line1 || '',
  mapUrl: job.location?.mapUrl || job.order?.address?.mapUrl || '',
  orderCode: job.order?.orderId || '',
  ticketId: job.ticket?.ticketId || '',
  summary: job.ticket?.aiSummary || job.ticket?.description || job.notes || '',
});

async function buildTechnicianContext(user, question) {
  const requestedDate = parseRoleAssistantDate(question) || pkDateString();
  const { start, end } = dayRange(requestedDate);
  const monthStart = new Date(`${pkDateString().slice(0, 7)}-01T00:00:00+05:00`);
  const todayStart = dayRange(pkDateString()).start;
  const jobsQuery = Appointment.find(technicianAppointmentFilter(user._id, start, end))
    .sort({ scheduledAt: 1 })
    .populate('customer', 'name phone')
    .populate('order', 'orderId address system')
    .populate('ticket', 'ticketId description aiSummary category priority safetyRelated')
    .lean();

  const [jobs, nextJob, upcoming, overdue, completedThisMonth, profile] = await Promise.all([
    jobsQuery,
    Appointment.findOne({ technician: user._id, status: { $in: ACTIVE_APPOINTMENT_STATUSES }, scheduledAt: { $gte: new Date() } })
      .sort({ scheduledAt: 1 })
      .populate('customer', 'name phone')
      .populate('order', 'orderId address system')
      .populate('ticket', 'ticketId description aiSummary category priority safetyRelated')
      .lean(),
    Appointment.countDocuments({ technician: user._id, status: { $in: ACTIVE_APPOINTMENT_STATUSES }, scheduledAt: { $gte: todayStart } }),
    Appointment.countDocuments({ technician: user._id, status: { $in: ACTIVE_APPOINTMENT_STATUSES }, scheduledAt: { $lt: todayStart } }),
    Appointment.countDocuments({ technician: user._id, status: 'completed', completedAt: { $gte: monthStart } }),
    TechnicianProfile.findOne({ user: user._id }).select('skills serviceAreas availability leaveDays ratingAvg ratingCount').lean(),
  ]);

  return {
    role: 'technician',
    isAuthenticated: true,
    staffName: user.name,
    requestedDate,
    appointments: jobs.map(appointmentFact),
    nextAppointment: nextJob ? appointmentFact(nextJob) : null,
    workload: { upcoming, overdue, completedThisMonth },
    profile: profile ? {
      skills: profile.skills || [],
      serviceAreas: profile.serviceAreas || [],
      workingHours: `${profile.availability?.startHour ?? 9}:00–${profile.availability?.endHour ?? 18}:00`,
      maxJobsPerDay: profile.availability?.maxJobsPerDay || 3,
      ratingAvg: profile.ratingAvg || 0,
      ratingCount: profile.ratingCount || 0,
    } : null,
  };
}

async function buildAdminContext(user, question) {
  const requestedDate = parseRoleAssistantDate(question) || pkDateString();
  const { start, end } = dayRange(requestedDate);
  const inDay = { $gte: start, $lt: end };
  const [ordersRaw, verifiedRaw, appointments, ticketsCreated, openTickets, pendingPayments, inventory] = await Promise.all([
    Order.aggregate([{ $match: { createdAt: inDay, status: { $ne: 'cancelled' } } }, { $group: { _id: null, count: { $sum: 1 }, value: { $sum: '$totalAmount' } } }]),
    Order.aggregate([
      { $match: { 'payment.verifiedAt': inDay, 'payment.status': { $in: ['verified', 'partially_paid', 'fully_paid'] } } },
      { $group: { _id: null, count: { $sum: 1 }, amount: { $sum: { $ifNull: ['$payment.receivedAmount', { $ifNull: ['$payment.amount', 0] }] } } } },
    ]),
    Appointment.find({ scheduledAt: inDay, status: { $ne: 'cancelled' } })
      .sort({ scheduledAt: 1 })
      .populate('technician', 'name')
      .populate('customer', 'name')
      .populate('order', 'orderId address')
      .populate('ticket', 'ticketId aiSummary description priority safetyRelated')
      .lean(),
    Ticket.countDocuments({ createdAt: inDay }),
    Ticket.countDocuments({ status: { $in: OPEN_TICKET_STATUSES } }),
    Order.countDocuments(PAYMENT_ADMIN_FILTER),
    InventoryItem.find().select('name sku quantity reserved unit lowStockThreshold reorderQuantity').lean(),
  ]);

  const statusCounts = appointments.reduce((counts, job) => ({ ...counts, [job.status]: (counts[job.status] || 0) + 1 }), {});
  const lowStock = inventory
    .map((item) => ({ ...item, available: (item.quantity || 0) - (item.reserved || 0) }))
    .filter((item) => item.available <= item.lowStockThreshold)
    .map((item) => ({ name: item.name, sku: item.sku, available: item.available, unit: item.unit, reorderQuantity: item.reorderQuantity }));

  return {
    role: 'admin',
    isAuthenticated: true,
    staffName: user.name,
    requestedDate,
    dailySummary: {
      orders: { count: ordersRaw[0]?.count || 0, valuePkr: ordersRaw[0]?.value || 0 },
      verifiedPayments: { count: verifiedRaw[0]?.count || 0, amountPkr: verifiedRaw[0]?.amount || 0 },
      appointments: { total: appointments.length, byStatus: statusCounts },
      ticketsCreated,
    },
    currentAttention: { openTickets, pendingPayments, lowStockCount: lowStock.length },
    appointments: appointments.map((job) => ({ ...appointmentFact(job), technicianName: job.technician?.name || 'Unassigned' })),
    lowStock: lowStock.slice(0, 20),
  };
}

export async function buildStaffContext(user, question) {
  if (user.role === 'technician') return buildTechnicianContext(user, question);
  if (user.role === 'admin') return buildAdminContext(user, question);
  throw new Error('Staff assistant context requires an admin or technician');
}

const response = (answer, suggestedQuestions = []) => ({
  answer,
  outOfScope: false,
  escalationNeeded: false,
  needsTechnician: false,
  safetyRelated: false,
  category: 'other',
  escalationReason: '',
  escalationDescription: '',
  attemptedSteps: [],
  relatedOrderCode: '',
  suggestedQuestions,
});

export function staffFallbackAnswer(question, account) {
  const lower = String(question || '').toLowerCase();
  if (account.role === 'technician') {
    const jobs = account.appointments || [];
    if (/\boverdue\b/.test(lower)) return response(`You currently have ${account.workload?.overdue || 0} overdue assigned job(s).`, ['Show my appointments today', 'What is my next appointment?']);
    if (/\b(completed|complete).{0,20}(month|mahina)|\bmonth.{0,20}(completed|complete)\b/.test(lower)) return response(`You have completed ${account.workload?.completedThisMonth || 0} job(s) this month.`, ['What is my next appointment?', 'Show my appointments today']);
    if (/\bnext\b/.test(lower)) {
      const next = account.nextAppointment;
      return next
        ? response(`Your next appointment is ${next.scheduledAt}: ${next.type} for ${next.customerName}${next.orderCode ? ` (${next.orderCode})` : ''}, ${next.status.replaceAll('_', ' ')}${next.address ? `, ${next.address}` : ''}.`, ['Show all appointments today', 'How many overdue jobs do I have?'])
        : response('You have no upcoming assigned appointment.', ['Show my appointments today', 'How many jobs have I completed this month?']);
    }
    if (!jobs.length) return response(
      `You have no assigned appointments on ${account.requestedDate}. You currently have ${account.workload?.upcoming || 0} upcoming and ${account.workload?.overdue || 0} overdue job(s).`,
      ['What is my next appointment?', 'How many jobs have I completed this month?'],
    );
    const lines = jobs.map((job, index) => `${index + 1}. ${job.scheduledAt} — ${job.type}, ${job.customerName}${job.orderCode ? `, ${job.orderCode}` : ''}${job.ticketId ? `, ${job.ticketId}` : ''}, ${job.status.replaceAll('_', ' ')}${job.address ? `, ${job.address}` : ''}`);
    return response(
      `Your assigned appointments for ${account.requestedDate}:\n${lines.join('\n')}`,
      ['Which job is next?', 'Show my overdue jobs'],
    );
  }

  const s = account.dailySummary || {};
  const a = account.currentAttention || {};
  // A question may ask about payments and stock together; then both parts are answered.
  const paymentsText = /\b(payment|payments)\b/.test(lower) && /\b(pending|backlog|attention|review|submitted|verif\w*)\b/.test(lower)
    ? `${a.pendingPayments || 0} submitted payment(s) currently need attention. On ${account.requestedDate}, ${s.verifiedPayments?.count || 0} payment(s) totalling ${Number(s.verifiedPayments?.amountPkr || 0).toLocaleString('en-PK')} PKR were verified.`
    : '';
  if (/\b(inventory|stock)\b/.test(lower)) {
    const items = account.lowStock || [];
    const stockText = items.length
      ? `Low-stock inventory (${items.length}):\n${items.map((item, index) => `${index + 1}. ${item.name} (${item.sku}): ${item.available} ${item.unit} available; reorder ${item.reorderQuantity}`).join('\n')}`
      : 'No inventory item is currently at or below its low-stock threshold.';
    return response([paymentsText, stockText].filter(Boolean).join('\n\n'), ["Give me today's full summary", items.length ? 'Show the payment backlog' : 'Show appointments today']);
  }
  if (paymentsText) return response(paymentsText, ["Give me today's full summary", 'Which inventory items are low?']);
  if (/\b(appointment|appointments|schedule|jobs?|visits?|installations?)\b/.test(lower)) {
    const appointments = account.appointments || [];
    return appointments.length
      ? response(`Appointments for ${account.requestedDate}:\n${appointments.map((job, index) => `${index + 1}. ${job.scheduledAt} — ${job.type}, ${job.customerName}, ${job.technicianName}${job.orderCode ? `, ${job.orderCode}` : ''}, ${job.status.replaceAll('_', ' ')}`).join('\n')}`, ["Give me today's full summary", 'Show the payment backlog'])
      : response(`There are no active appointments on ${account.requestedDate}.`, ["Give me today's full summary", 'Which inventory items are low?']);
  }
  const jobs = s.appointments?.byStatus || {};
  const summary = [
    `Admin summary for ${account.requestedDate}:`,
    `• Orders: ${s.orders?.count || 0} (${Number(s.orders?.valuePkr || 0).toLocaleString('en-PK')} PKR)`,
    `• Verified payments: ${s.verifiedPayments?.count || 0} (${Number(s.verifiedPayments?.amountPkr || 0).toLocaleString('en-PK')} PKR)`,
    `• Appointments: ${s.appointments?.total || 0} (${Object.entries(jobs).map(([status, count]) => `${status.replaceAll('_', ' ')} ${count}`).join(', ') || 'none'})`,
    `• Tickets created: ${s.ticketsCreated || 0}`,
    `Current attention: ${a.openTickets || 0} open tickets, ${a.pendingPayments || 0} submitted payments, ${a.lowStockCount || 0} low-stock items.`,
  ];
  return response(summary.join('\n'), ['List appointments for this date', 'Which inventory items are low?', 'Show the payment backlog']);
}
