// ChatSession model (role-aware assistant): one conversation on a portal or WhatsApp,
// with messages, escalation flag and linked ticket. A WhatsApp conversation also keeps its
// menu / flow state.
import mongoose from 'mongoose';

const messageSchema = new mongoose.Schema(
  {
    role: { type: String, enum: ['user', 'bot', 'agent', 'system'], required: true },
    text: { type: String, required: true },
    sources: [String], // knowledge-base titles used for the answer
    at: { type: Date, default: Date.now },
  },
  { _id: false },
);

const chatSessionSchema = new mongoose.Schema(
  {
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // portal actor; optional for anonymous visitors (legacy field name)
    channel: { type: String, enum: ['web', 'whatsapp', 'chatwoot'], required: true },
    phone: { type: String, index: true }, // WhatsApp identity
    externalConversationId: { type: String, index: true }, // Chatwoot conversation id
    externalContactId: String, // Chatwoot API-inbox source id for this WhatsApp contact
    messages: [messageSchema],
    escalated: { type: Boolean, default: false },
    escalationReason: String,
    ticket: { type: mongoose.Schema.Types.ObjectId, ref: 'Ticket' },
    // Structured handoff proposed by the assistant; a ticket is created only after confirmation.
    pendingEscalation: {
      category: String,
      description: String,
      attemptedSteps: [String],
      reason: String,
      needsTechnician: Boolean,
      safetyRelated: Boolean,
      wantsHuman: Boolean,
      relatedOrderCode: String,
    },
    lastMessageAt: { type: Date, default: Date.now },
    // The last 100 incoming provider message ids. WhatsApp also uses these timestamps for its
    // 20-per-hour rate limit; Chatwoot uses the ids to make webhook retries idempotent.
    recentInbound: [{ _id: false, id: String, at: Date, handled: String }],
    recentOutbound: [{ _id: false, id: String, at: Date, handled: String }],
    whatsappOptOut: { type: Boolean, default: false },
    // WhatsApp only: language of the chat (en, roman or ur), kept when an answer is just a number.
    language: String,
    // WhatsApp only: where the conversation is in the menu or a step-by-step flow
    // (services/whatsappFlows.js). Empty = no flow; a flow untouched for 24 hours is closed.
    flow: {
      name: String, // menu | assistant | booking | rating
      step: String,
      expects: String, // input the step waits for: choice, text, number, date, image, confirm, rating, review
      answers: mongoose.Schema.Types.Mixed, // answers collected so far
      order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
      ticket: { type: mongoose.Schema.Types.ObjectId, ref: 'Ticket' },
      appointment: { type: mongoose.Schema.Types.ObjectId, ref: 'Appointment' },
      startedAt: Date,
      updatedAt: Date,
    },
  },
  { timestamps: true },
);

export default mongoose.model('ChatSession', chatSessionSchema);
