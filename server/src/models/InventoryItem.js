// InventoryItem model (inventory module): stock of panels, inverters, batteries, cables, etc.
// quantity = on hand, reserved = set aside for scheduled installations, available = the difference.
// The static helpers below are the ONLY way stock changes; each change is logged in StockMovement.
import mongoose from 'mongoose';
import StockMovement from './StockMovement.js';
import { ApiError } from '../utils/ApiError.js';

export const INVENTORY_CATEGORIES = ['panel', 'inverter', 'battery', 'structure', 'cable', 'protection', 'accessory', 'other'];

const inventoryItemSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    category: { type: String, enum: INVENTORY_CATEGORIES, default: 'other' },
    sku: { type: String, required: true, unique: true, uppercase: true, trim: true },
    quantity: { type: Number, default: 0, min: 0 },
    reserved: { type: Number, default: 0, min: 0 },
    unit: { type: String, default: 'pcs' },
    lowStockThreshold: { type: Number, default: 5, min: 0 },
    reorderQuantity: { type: Number, default: 10, min: 1 },
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: 'InventorySupplier' },
    unitCost: Number, // PKR
    // Last n8n low-stock alert for this item: alerted again only when `available` changes or after 3 days.
    lowStockAlert: { at: Date, available: Number },
  },
  { timestamps: true, toJSON: { virtuals: true }, toObject: { virtuals: true } },
);

// Stock that can still be promised to new installations (negative = shortfall).
inventoryItemSchema.virtual('available').get(function available() {
  return (this.quantity || 0) - (this.reserved || 0);
});

// True when available stock is at or below the alert level.
inventoryItemSchema.virtual('isLowStock').get(function isLowStock() {
  return (this.quantity || 0) - (this.reserved || 0) <= this.lowStockThreshold;
});

// Compares a package's parts list [{ sku, quantity }] with available stock.
inventoryItemSchema.statics.checkStock = async function checkStock(components = []) {
  const items = await this.find({ sku: { $in: components.map((c) => c.sku) } }).lean();
  const bySku = Object.fromEntries(items.map((i) => [i.sku, i]));
  const lines = components.map((c) => {
    const item = bySku[c.sku];
    const available = item ? (item.quantity || 0) - (item.reserved || 0) : 0;
    return {
      sku: c.sku,
      itemId: item?._id,
      name: item?.name || `Unknown item ${c.sku}`,
      unit: item?.unit || '',
      needed: c.quantity,
      available,
      short: Math.max(0, c.quantity - available),
      missing: !item,
    };
  });
  return { ok: lines.every((l) => l.short === 0), lines };
};

// Reserves the parts for an installation and logs each reservation.
inventoryItemSchema.statics.reserveForOrder = async function reserveForOrder(components, order, userId) {
  const reserved = [];
  for (const c of components) {
    const item = await this.findOneAndUpdate({ sku: c.sku }, { $inc: { reserved: c.quantity } }, { returnDocument: 'after' });
    if (!item) continue;
    reserved.push({ sku: item.sku, name: item.name, quantity: c.quantity });
    await StockMovement.create({
      item: item._id,
      sku: item.sku,
      type: 'reservation',
      reservedChange: c.quantity,
      quantityAfter: item.quantity,
      reservedAfter: item.reserved,
      reason: `Reserved for order ${order.orderId}`,
      order: order._id,
      by: userId,
    });
  }
  return reserved;
};

// Uses up the stock reserved for a completed installation: on-hand and reserved both go
// down by the reserved quantity (never below zero), and each line is logged as consumption.
inventoryItemSchema.statics.consumeForOrder = async function consumeForOrder(reservedItems, order, userId) {
  const consumed = [];
  for (const line of reservedItems || []) {
    const item = await this.findOne({ sku: line.sku });
    if (!item) continue;
    const quantityChange = -Math.min(line.quantity, item.quantity);
    const reservedChange = -Math.min(line.quantity, item.reserved);
    item.quantity += quantityChange;
    item.reserved += reservedChange;
    await item.save();
    consumed.push({ sku: item.sku, name: item.name, quantity: line.quantity });
    await StockMovement.create({
      item: item._id,
      sku: item.sku,
      type: 'consumption',
      quantityChange,
      reservedChange,
      quantityAfter: item.quantity,
      reservedAfter: item.reserved,
      reason: `Installed for order ${order.orderId}`,
      order: order._id,
      by: userId,
    });
  }
  return consumed;
};

// Adds (+) or removes (-) stock by hand with a reason, and logs it.
inventoryItemSchema.statics.adjustStock = async function adjustStock(itemId, change, reason, userId) {
  const item = await this.findById(itemId);
  if (!item) throw ApiError.notFound('Inventory item not found');
  if (item.quantity + change < 0) {
    throw ApiError.badRequest(`Stock cannot go below zero (only ${item.quantity} ${item.unit} in stock)`, [
      { field: 'change', message: `Only ${item.quantity} ${item.unit} in stock` },
    ]);
  }
  item.quantity += change;
  await item.save();
  await StockMovement.create({
    item: item._id,
    sku: item.sku,
    type: change > 0 && reason === 'Opening stock' ? 'initial' : 'adjustment',
    quantityChange: change,
    quantityAfter: item.quantity,
    reservedAfter: item.reserved,
    reason,
    by: userId,
  });
  return item;
};

export default mongoose.model('InventoryItem', inventoryItemSchema);
