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
    reminderSent: { type: Boolean, default: false },
    ratingRequestSentAt: Date, // set by n8n through /api/internal/reviews/requests/:id/sent
    etaSent: { type: Boolean, default: false },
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
