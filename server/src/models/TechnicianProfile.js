// TechnicianProfile model (technicians module): skills, service areas, working days and
// hours, leave days and workload of a technician. Used by the scheduling engine.
import mongoose from 'mongoose';

export const TECH_SKILLS = ['installation', 'inverter', 'battery', 'wiring', 'maintenance', 'net-metering'];

const technicianProfileSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, unique: true },
    skills: [{ type: String, enum: TECH_SKILLS }],
    serviceAreas: [{ type: String, trim: true }],
    availability: {
      workDays: { type: [Number], default: [1, 2, 3, 4, 5, 6] }, // 0 = Sunday
      startHour: { type: Number, default: 9, min: 0, max: 23 },
      endHour: { type: Number, default: 18, min: 1, max: 24 },
      maxJobsPerDay: { type: Number, default: 3, min: 1 },
    },
    leaveDays: [Date],
    activeJobs: { type: Number, default: 0, min: 0 },
    ratingAvg: { type: Number, default: 0, min: 0, max: 5 },
    ratingCount: { type: Number, default: 0, min: 0 },
    // Gemini summary of this technician's reviews for the admin (generated on request)
    reviewSummary: {
      summary: String,
      issues: [String],
      strengths: [String],
      generatedBy: { type: String, enum: ['gemini', 'themes'] },
      reviewCount: Number,
      generatedAt: Date,
    },
  },
  { timestamps: true },
);

export default mongoose.model('TechnicianProfile', technicianProfileSchema);
