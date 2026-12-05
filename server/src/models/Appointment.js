// Appointment model (orders / scheduling and the technician interface, later tickets): an
// installation or service visit with technician, customer, time, location, status, the
// technician's notes and photos.
import mongoose from 'mongoose';

export const APPOINTMENT_STATUSES = ['scheduled', 'en_route', 'in_progress', 'completed', 'cancelled', 'missed'];

const appointmentSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['installation', 'service'], required: true },
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
    ticket: { type: mongoose.Schema.Types.ObjectId, ref: 'Ticket' },
    technician: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    scheduledAt: { type: Date, required: true, index: true },
    durationHours: { type: Number, default: 3 },
    status: { type: String, enum: APPOINTMENT_STATUSES, default: 'scheduled' },
    // Follow-ups sent by n8n (each only once): reminder about 24 h before, ETA + location request
    // shortly before the visit or when the technician is on the way, rating request after completion.
    reminderSent: { type: Boolean, default: false },
    reminderSentAt: Date, // set through /api/internal/appointments/:id/reminder-sent
    etaSent: { type: Boolean, default: false },
    etaSentAt: Date, // set through /api/internal/appointments/:id/eta-sent (also the location request time)
    ratingRequestSentAt: Date, // set by n8n through /api/internal/reviews/requests/:id/sent
    // How many times each follow-up was marked as sent. A failed send is unmarked (retried on the
    // next run) through /api/internal/followups/failed until 3 attempts are used.
    followUpAttempts: {
      reminder: { type: Number, default: 0 },
      eta: { type: Number, default: 0 },
      rating: { type: Number, default: 0 },
    },
    followUpLastError: { reminder: String, eta: String, rating: String }, // last failed send, if any
    overdueAlertedAt: Date, // last n8n overdue alert to the admin (repeated at most every 12 hours)
    location: {
      address: String,
      lat: Number,
      lng: Number,
      mapUrl: String,
    },
    equipment: [String],
    notes: String, // admin notes when scheduling
    // Notes the technician adds during the job
    workNotes: [
      {
        _id: false,
        text: String,
        by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        at: { type: Date, default: Date.now },
      },
    ],
    // Every status change: scheduled -> en_route (on the way) -> in_progress -> completed
    statusHistory: [
      {
        _id: false,
        status: { type: String, enum: APPOINTMENT_STATUSES },
        by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        at: { type: Date, default: Date.now },
      },
    ],
    photos: [String], // Cloudinary URLs (installation / service photos)
    startedAt: Date,
    completedAt: Date,
  },
  { timestamps: true },
);

export default mongoose.model('Appointment', appointmentSchema);
