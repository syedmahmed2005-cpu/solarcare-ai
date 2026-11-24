// Appointment model (orders / scheduling, later tickets): an installation or service visit
// with technician, customer, time, location and status.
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
    etaSent: { type: Boolean, default: false },
    location: {
      address: String,
      lat: Number,
      lng: Number,
      mapUrl: String,
    },
    equipment: [String],
    notes: String,
    photos: [String],
    completedAt: Date,
  },
  { timestamps: true },
);

export default mongoose.model('Appointment', appointmentSchema);
