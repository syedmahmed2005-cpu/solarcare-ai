// Warranty model (warranty module, Day 2): equipment warranties activated when an
// installation is completed.
import mongoose from 'mongoose';

const warrantySchema = new mongoose.Schema(
  {
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    equipment: [
      {
        item: String, // e.g. "Solar panels", "Hybrid inverter"
        model: String,
        serial: String,
        warrantyYears: Number,
        endDate: Date,
      },
    ],
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    status: { type: String, enum: ['active', 'expired', 'void'], default: 'active' },
  },
  { timestamps: true },
);

export default mongoose.model('Warranty', warrantySchema);
