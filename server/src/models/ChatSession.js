// ChatSession model (customer assistant): one conversation on the web portal or WhatsApp,
// with messages, escalation flag and linked ticket.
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
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // optional for anonymous visitors
    channel: { type: String, enum: ['web', 'whatsapp', 'chatwoot'], required: true },
    phone: { type: String, index: true }, // WhatsApp identity
    externalConversationId: { type: String, index: true }, // Chatwoot conversation id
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
      relatedOrderCode: String,
    },
    lastMessageAt: { type: Date, default: Date.now },
    // WhatsApp only: the last 100 incoming WAHA message ids (duplicate check, 20-per-hour rate limit)
    // and STOP for a number without a SolarCare account (customers use User.whatsappOptOut).
    recentInbound: [{ _id: false, id: String, at: Date, handled: String }],
    whatsappOptOut: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export default mongoose.model('ChatSession', chatSessionSchema);
