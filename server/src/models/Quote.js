// Quote model (quotes module): the Smart Requirement Form inputs and the estimator result
// saved by a customer, and the order placed from it.
import mongoose from 'mongoose';
import { PROPERTY_TYPES } from '../services/estimator.js';

const quoteSchema = new mongoose.Schema(
  {
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true }, // optional for public estimates
    inputs: {
      propertyType: { type: String, enum: PROPERTY_TYPES },
      location: String,
      roofAreaSqft: Number,
      monthlyUnits: Number,
      acs: { type: Number, default: 0 },
      fans: { type: Number, default: 0 },
      otherAppliances: [String], // keys from estimator APPLIANCES
      budget: Number,
    },
    result: {
      dailyUnits: Number,
      energyKw: Number,
      connectedLoadKw: Number,
      loadKw: Number,
      requiredKw: Number,
      recommendedKw: Number,
      package: { type: mongoose.Schema.Types.ObjectId, ref: 'Package' },
      estimatedPrice: Number,
      estimatedMonthlyGeneration: Number,
      coveragePercent: Number,
      roofAreaNeededSqft: Number,
      assumptions: [String],
      warnings: [String],
    },
    status: { type: String, enum: ['draft', 'saved', 'ordered'], default: 'draft' },
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
  },
  { timestamps: true },
);

export default mongoose.model('Quote', quoteSchema);
