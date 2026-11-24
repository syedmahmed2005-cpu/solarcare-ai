import mongoose from 'mongoose';

export const INVENTORY_CATEGORIES = ['panel', 'inverter', 'battery', 'structure', 'cable', 'protection', 'accessory', 'other'];

const inventoryItemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    category: { type: String, enum: INVENTORY_CATEGORIES, default: 'other' },
    sku: { type: String, required: true, unique: true, uppercase: true, trim: true },
    quantity: { type: Number, default: 0, min: 0 },
    unit: { type: String, default: 'pcs' },
    lowStockThreshold: { type: Number, default: 5, min: 0 },
    unitCost: Number, // PKR
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } },
);

inventoryItemSchema.virtual('isLowStock').get(function isLowStock() {
  return this.quantity <= this.lowStockThreshold;
});

export default mongoose.model('InventoryItem', inventoryItemSchema);
