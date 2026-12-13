// Quote model (quotes module): the Smart Requirement Form inputs and the estimator result
// saved by a customer, which option card they chose, and the order placed from it.
import mongoose from 'mongoose';
import { PROPERTY_TYPES } from '../services/estimator.js';

// Option keys: 'full' (Full coverage), 'value' (Best value), 'budget' (Best within your budget).
// 'recommended' is kept only for quotes saved before component-based sizing.
export const OPTION_KEYS = ['full', 'value', 'budget', 'recommended'];

// One estimator option card (see services/estimator.js makeOption).
const optionSchema = new mongoose.Schema(
  {
    key: { type: String, enum: OPTION_KEYS },
    title: String,
    name: String, // "10.5 kW solar system"
    capacityKw: Number, // panel kW
    panelCount: Number,
    panelWatts: Number,
    inverters: [Number], // inverter sizes in kW, e.g. [12] or [10, 5]
    inverterLabel: String,
    price: Number,
    breakdown: { panels: Number, inverter: Number, installation: Number },
    advanceAmount: Number,
    monthlyGeneration: Number,
    coveragePercent: Number,
    monthlySavings: Number,
    paybackYears: Number,
    closestPackage: { name: String, capacityKw: Number, price: Number }, // information only
    package: { type: mongoose.Schema.Types.ObjectId, ref: 'Package' }, // older quotes only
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
      package: { type: mongoose.Schema.Types.ObjectId, ref: 'Package' }, // older quotes only
      estimatedPrice: Number,
      estimatedMonthlyGeneration: Number,
      coveragePercent: Number,
      roofAreaNeededSqft: Number,
      options: [optionSchema],
      budgetNote: String,
      notes: [String], // roof and budget results shown above the cards
      electricityRatePerUnit: Number,
      assumptions: [String],
      warnings: [String],
    },
    selectedOption: { type: String, enum: OPTION_KEYS, default: 'full' }, // the card the customer saved
    status: { type: String, enum: ['draft', 'saved', 'payment_pending', 'ordered'], default: 'draft' },
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
  },
  { timestamps: true },
);

export default mongoose.model('Quote', quoteSchema);
