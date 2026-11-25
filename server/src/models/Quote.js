// Quote model (quotes module): the Smart Requirement Form inputs and the estimator result
// saved by a customer, which option they chose (recommended or budget), and the order placed from it.
import mongoose from 'mongoose';
import { PROPERTY_TYPES } from '../services/estimator.js';

// One estimator option card (see services/estimator.js makeOption).
const optionSchema = new mongoose.Schema(
  {
    key: { type: String, enum: ['recommended', 'budget'] },
    title: String,
    custom: Boolean, // true = custom size, priced between two packages
    name: String,
    capacityKw: Number,
    price: Number,
    advanceAmount: Number,
    monthlyGeneration: Number,
    coveragePercent: Number,
    monthlySavings: Number,
    paybackYears: Number,
    package: { type: mongoose.Schema.Types.ObjectId, ref: 'Package' }, // the package, or the nearest one for a custom size
  },
  { _id: false },
);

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
      options: [optionSchema],
      budgetNote: String,
      electricityRatePerUnit: Number,
      assumptions: [String],
      warnings: [String],
    },
    selectedOption: { type: String, enum: ['recommended', 'budget'], default: 'recommended' }, // the card the customer saved
    status: { type: String, enum: ['draft', 'saved', 'ordered'], default: 'draft' },
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
  },
  { timestamps: true },
);

export default mongoose.model('Quote', quoteSchema);
