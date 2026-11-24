// Ticket model (tickets module, Day 2): customer complaints with readable ID (TK-2026-0001),
// severity, safety flag, assigned technician, AI summary and history.
import mongoose from 'mongoose';
import { nextReadableId } from './Counter.js';

export const TICKET_STATUSES = ['open', 'in_progress', 'escalated', 'scheduled', 'resolved', 'closed'];
export const TICKET_CATEGORIES = ['low_output', 'inverter', 'battery', 'wiring', 'panel_damage', 'billing', 'net_metering', 'other'];

const ticketSchema = new mongoose.Schema(
  {
    ticketId: { type: String, unique: true }, // TK-2026-0001
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
    category: { type: String, enum: TICKET_CATEGORIES, default: 'other' },
    description: { type: String, required: true },
    severity: { type: String, enum: ['low', 'medium', 'high', 'critical'], default: 'medium' },
    safetyRelated: { type: Boolean, default: false },
    status: { type: String, enum: TICKET_STATUSES, default: 'open', index: true },
    source: { type: String, enum: ['web', 'whatsapp', 'bot', 'admin'], default: 'web' },
    assignedTechnician: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    appointment: { type: mongoose.Schema.Types.ObjectId, ref: 'Appointment' },
    attemptedSteps: [String],
    aiSummary: String,
    escalationReason: String,
    duplicateOf: { type: mongoose.Schema.Types.ObjectId, ref: 'Ticket' },
    dueAt: Date,
    resolvedAt: Date,
    history: [
      {
        status: String,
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
  if (this.isNew && !this.history?.length) this.history = [{ status: this.status, note: 'Ticket created' }];
});

export default mongoose.model('Ticket', ticketSchema);
