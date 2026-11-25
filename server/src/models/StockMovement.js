// StockMovement model (inventory module): log of every stock change — manual adjustments,
// opening stock, reservations for installations and consumption when they are completed.
import mongoose from 'mongoose';

// Audit log of every stock change (manual adjustments, reservations for installations, etc.).
export const MOVEMENT_TYPES = ['adjustment', 'reservation', 'release', 'consumption', 'initial'];

const stockMovementSchema = new mongoose.Schema(
  {
    item: { type: mongoose.Schema.Types.ObjectId, ref: 'InventoryItem', required: true, index: true },
    sku: String,
    type: { type: String, enum: MOVEMENT_TYPES, required: true },
    quantityChange: { type: Number, default: 0 }, // change to on-hand quantity
    reservedChange: { type: Number, default: 0 }, // change to reserved quantity
    quantityAfter: Number,
    reservedAfter: Number,
    reason: String,
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
    by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

export default mongoose.model('StockMovement', stockMovementSchema);
