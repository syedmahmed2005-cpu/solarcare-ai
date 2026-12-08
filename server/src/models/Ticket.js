// Ticket model (tickets module): a customer complaint with readable ID (TK-2026-0001), linked
// order (or an address, for a system SolarCare did not install), category, photos, priority and
// safety flag (classified by Gemini), warranty check, messages between customer and support,
// status history and the service visit.
import mongoose from 'mongoose';
import { nextReadableId } from './Counter.js';

// Open -> In review -> Visit scheduled -> Resolved -> Closed
export const TICKET_STATUSES = ['open', 'in_review', 'visit_scheduled', 'resolved', 'closed'];
export const OPEN_TICKET_STATUSES = ['open', 'in_review', 'visit_scheduled'];
// Statuses that still wait for the support team (used for the overdue flag).
export const AWAITING_ACTION_STATUSES = ['open', 'in_review'];
export const TICKET_CATEGORIES = ['no_power', 'low_output', 'inverter_error', 'panel_damage', 'wiring', 'billing', 'other'];
export const TICKET_PRIORITIES = ['normal', 'high'];

const ticketSchema = new mongoose.Schema(
  {
    ticketId: { type: String, unique: true }, // TK-2026-0001
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    // Empty for a visit booked on WhatsApp for a system SolarCare did not install; then `address` is set.
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', index: true },
    address: { line1: String, area: String, city: String },
    category: { type: String, enum: TICKET_CATEGORIES, required: true },
    description: { type: String, required: true, maxlength: 2000 },
    photos: [String], // Cloudinary URLs
    priority: { type: String, enum: TICKET_PRIORITIES, default: 'normal' },
    safetyRelated: { type: Boolean, default: false },
    safetyReason: String,
    requiresVisit: { type: Boolean, default: false }, // safety tickets always need a technician
    status: { type: String, enum: TICKET_STATUSES, default: 'open', index: true },
    source: { type: String, enum: ['web', 'bot', 'whatsapp', 'admin'], default: 'web' },

    // Classification (Gemini, or the keyword rule when Gemini fails)
    classifiedBy: { type: String, enum: ['gemini', 'keywords'] },
    aiSummary: String,
    aiSuggestedCategory: { type: String, enum: TICKET_CATEGORIES },

    // From the chatbot (later): what the customer already tried and why the bot escalated
    attemptedSteps: [String],
    escalationReason: String,

    // Warranty at the time of the complaint
    warranty: {
      underWarranty: Boolean,
      part: String, // e.g. "Inverter"
      endDate: Date,
      note: String,
    },

    // Later reports of the same problem (duplicate detection links them here)
    linkedReports: [
      {
        _id: false,
        description: String,
        photos: [String],
        source: String,
        reason: String, // why it was treated as a duplicate
        at: { type: Date, default: Date.now },
      },
    ],

    // Conversation between the customer and support (and system notes)
    messages: [
      {
        _id: false,
        from: { type: String, enum: ['customer', 'admin', 'technician', 'system'] },
        by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        text: String,
        at: { type: Date, default: Date.now },
      },
    ],

    assignedTechnician: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    appointment: { type: mongoose.Schema.Types.ObjectId, ref: 'Appointment' },
    // The customer's answer to the booked visit time (asked in the portal)
    visitConfirmation: {
      status: { type: String, enum: ['pending', 'confirmed', 'change_requested'] },
      note: String, // e.g. the times that suit the customer better
      at: Date,
    },
    resolvedAt: Date,
    closedAt: Date,
    overdueAlertedAt: Date, // last n8n overdue alert to the admin (repeated at most every 12 hours)
    // n8n "Pending Ticket Follow-ups": per kind (confirm_visit, confirm_resolved, admin_stale) and per
    // waiting period (since), how many were sent (max 3) and when the last one went (once per 24 h).
    followUps: [
      {
        _id: false,
        kind: String,
        since: Date,
        count: { type: Number, default: 0 },
        lastAt: Date,
      },
    ],
    history: [
      {
        _id: false,
        status: { type: String, enum: TICKET_STATUSES },
        note: String,
        by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        at: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true },
);

// Gives a new ticket its readable ID and first history entry.
ticketSchema.pre('validate', async function assignTicketId() {
  if (this.isNew && !this.ticketId) this.ticketId = await nextReadableId('TK');
  if (this.isNew && !this.history?.length) this.history = [{ status: this.status, note: 'Ticket created', by: this.customer }];
});

// True when the ticket has waited for the support team longer than `overdueHours`.
export function isTicketOverdue(ticket, overdueHours, now = new Date()) {
  return AWAITING_ACTION_STATUSES.includes(ticket.status) && now - new Date(ticket.createdAt) > overdueHours * 3600000;
}

export default mongoose.model('Ticket', ticketSchema);
