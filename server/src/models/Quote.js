import mongoose from 'mongoose';

const quoteSchema = new mongoose.Schema(
  {
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User' }, // optional for public estimates
    inputs: {
      propertyType: { type: String, enum: ['house', 'apartment', 'shop', 'office', 'factory', 'farm', 'other'] },
      location: String,
      roofAreaSqft: Number,
      monthlyUnits: Number,
      acs: { type: Number, default: 0 },
      fans: { type: Number, default: 0 },
      otherAppliances: String,
      budget: Number,
    },
    result: {
      dailyUnits: Number,
      recommendedKw: Number,
      package: { type: mongoose.Schema.Types.ObjectId, ref: 'Package' },
      estimatedPrice: Number,
      assumptions: [String],
    },
    status: { type: String, enum: ['draft', 'saved', 'ordered'], default: 'draft' },
  },
  { timestamps: true },
);

export default mongoose.model('Quote', quoteSchema);
