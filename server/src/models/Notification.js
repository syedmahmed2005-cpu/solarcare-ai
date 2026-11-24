// Notification model (notifications, used by services/notify.js): a log of every email or
// WhatsApp message — sent, failed or skipped — with the error if any.
import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
    channel: { type: String, enum: ['email', 'whatsapp', 'in_app'], required: true },
    type: { type: String, required: true }, // e.g. "order_placed", "payment_verified"
    to: String,
    payload: mongoose.Schema.Types.Mixed,
    // skipped = not sent on purpose (e.g. demo *.test address or service not configured)
    status: { type: String, enum: ['queued', 'sent', 'failed', 'skipped'], default: 'queued' },
    providerId: String, // e.g. Brevo messageId
    error: String,
    read: { type: Boolean, default: false },
  },
  { timestamps: true },
);

export default mongoose.model('Notification', notificationSchema);
