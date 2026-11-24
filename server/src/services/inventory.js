// Stock checks, reservations and adjustments. Every change is logged in StockMovement.
import InventoryItem from '../models/InventoryItem.js';
import StockMovement from '../models/StockMovement.js';
import { ApiError } from '../utils/ApiError.js';

// Compares a package's components with available stock (quantity - reserved).
export async function checkStock(components = []) {
  const skus = components.map((c) => c.sku);
  const items = await InventoryItem.find({ sku: { $in: skus } }).lean();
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
}

// Reserves stock for an installation. Reserved may exceed quantity when the admin
// schedules despite a shortage; "available" then shows the shortfall as negative.
export async function reserveStock(components, { order, by }) {
  const reserved = [];
  for (const c of components) {
    const item = await InventoryItem.findOneAndUpdate({ sku: c.sku }, { $inc: { reserved: c.quantity } }, { returnDocument: 'after' });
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
      by,
    });
  }
  return reserved;
}

// Manual stock adjustment (+ received / - damaged, counted, etc.).
export async function adjustStock(itemId, change, reason, by) {
  const item = await InventoryItem.findById(itemId);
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
    type: 'adjustment',
    quantityChange: change,
    quantityAfter: item.quantity,
    reservedAfter: item.reserved,
    reason,
    by,
  });
  return item;
}
