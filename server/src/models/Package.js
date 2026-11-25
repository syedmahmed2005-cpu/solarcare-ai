// Package model (packages module): a solar system offered for sale — size, panels,
// inverter, battery, price, warranty and the parts list used for the stock check.
import mongoose from 'mongoose';

const packageSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    systemType: { type: String, enum: ['on-grid', 'hybrid', 'off-grid'], default: 'hybrid' },
    capacityKw: { type: Number, required: true, min: 0.5 },
    panels: {
      model: String,
      wattage: Number,
      count: Number,
    },
    inverter: {
      model: String,
      capacityKw: Number,
    },
    battery: {
      model: String,
      capacityKwh: Number,
    },
    price: { type: Number, required: true, min: 0 }, // PKR
    estimatedMonthlyUnits: Number,
    warrantyYears: {
      panels: { type: Number, default: 10 },
      inverter: { type: Number, default: 5 },
      installation: { type: Number, default: 1 },
    },
    specs: [String],
    // Bill of materials: inventory needed to install one system (checked/reserved when scheduling)
    components: [
      {
        _id: false,
        sku: { type: String, required: true, uppercase: true, trim: true },
        quantity: { type: Number, required: true, min: 0 },
      },
    ],
    description: String,
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);

// Parts list for a system of `capacityKw` built from this package: per-kW parts (panels, structure,
// cable, connectors) are scaled to the size and rounded up; parts needed once per system
// (quantity 1, e.g. the inverter or battery) stay at 1. Used for custom-size orders.
export function componentsForSize(pkg, capacityKw) {
  const ratio = capacityKw / pkg.capacityKw;
  return (pkg.components || []).map((c) => ({
    sku: c.sku,
    quantity: c.quantity <= 1 ? c.quantity : Math.ceil(c.quantity * ratio - 1e-9),
  }));
}

export default mongoose.model('Package', packageSchema);
