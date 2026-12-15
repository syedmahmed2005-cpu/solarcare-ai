// Inventory module controller (admin interface): list, add, edit and delete stock items,
// manual stock adjustments and the per-item stock history. Internal (n8n): low-stock alerts.
import mongoose from 'mongoose';
import InventoryItem from '../models/InventoryItem.js';
import InventorySupplier from '../models/InventorySupplier.js';
import StockMovement from '../models/StockMovement.js';
import Package from '../models/Package.js';
import { ApiError } from '../utils/ApiError.js';
import { requestNow } from '../utils/helpers.js';
import { config } from '../config/env.js';
import { staffNumbers, withLanguages } from '../services/events.js';

// Finds an inventory item by id or stops with 404.
async function findItem(id) {
  if (!mongoose.isValidObjectId(id)) throw ApiError.notFound('Inventory item not found');
  const item = await InventoryItem.findById(id);
  if (!item) throw ApiError.notFound('Inventory item not found');
  return item;
}

// GET /api/admin/inventory — all items, grouped by category.
export async function listItems(req, res) {
  const [items, suppliers] = await Promise.all([
    InventoryItem.find().sort({ category: 1, name: 1 }).populate('supplier', 'name phone email isActive'),
    InventorySupplier.find().sort({ isActive: -1, name: 1 }).lean(),
  ]);
  res.json({ success: true, items, suppliers });
}

export async function listSuppliers(req, res) {
  const suppliers = await InventorySupplier.find().sort({ isActive: -1, name: 1 }).lean();
  res.json({ success: true, suppliers });
}

export async function createSupplier(req, res) {
  const supplier = await InventorySupplier.create(req.body);
  res.status(201).json({ success: true, supplier });
}

export async function updateSupplier(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw ApiError.notFound('Supplier not found');
  const supplier = await InventorySupplier.findByIdAndUpdate(req.params.id, { $set: req.body }, { new: true, runValidators: true });
  if (!supplier) throw ApiError.notFound('Supplier not found');
  // A phone/status change should alert this supplier about currently-low assigned items
  // on the next workflow run instead of waiting for the old three-day repeat window.
  await InventoryItem.updateMany({ supplier: supplier._id }, { $unset: { lowStockAlert: 1 } });
  res.json({ success: true, supplier });
}

// POST /api/admin/inventory — adds an item; opening stock is logged as a movement.
export async function createItem(req, res) {
  if (await InventoryItem.exists({ sku: req.body.sku })) {
    throw ApiError.conflict('An item with this SKU already exists', [{ field: 'sku', message: 'This SKU is already used' }]);
  }
  const { quantity, ...fields } = req.body;
  const item = await InventoryItem.create({ ...fields, quantity: 0 });
  if (quantity > 0) await InventoryItem.adjustStock(item._id, quantity, 'Opening stock', req.user._id);
  res.status(201).json({ success: true, item: await InventoryItem.findById(item._id) });
}

// PATCH /api/admin/inventory/:id — edits name, SKU, category, unit, alert level or cost.
export async function updateItem(req, res) {
  const item = await findItem(req.params.id);
  if (req.body.sku && req.body.sku !== item.sku) {
    if (await InventoryItem.exists({ sku: req.body.sku })) {
      throw ApiError.conflict('An item with this SKU already exists', [{ field: 'sku', message: 'This SKU is already used' }]);
    }
    if (await Package.exists({ 'components.sku': item.sku })) {
      throw ApiError.conflict('This SKU is used in a package parts list, so it cannot be renamed', [{ field: 'sku', message: 'Used by a package' }]);
    }
  }
  item.set(req.body);
  if (['supplier', 'reorderQuantity', 'lowStockThreshold'].some((field) => Object.hasOwn(req.body, field))) {
    item.set('lowStockAlert', undefined);
  }
  await item.save();
  res.json({ success: true, item });
}

// POST /api/admin/inventory/:id/adjust — adds or removes stock with a reason.
export async function adjustItem(req, res) {
  const item = await InventoryItem.adjustStock(req.params.id, req.body.change, req.body.reason, req.user._id);
  res.json({ success: true, item });
}

// GET /api/admin/inventory/:id/movements — the last 50 stock changes for an item.
export async function listMovements(req, res) {
  const item = await findItem(req.params.id);
  const movements = await StockMovement.find({ item: item._id })
    .sort({ createdAt: -1 })
    .limit(50)
    .populate('by', 'name')
    .populate('order', 'orderId')
    .lean();
  res.json({ success: true, movements });
}

// DELETE /api/admin/inventory/:id — only for items not used by packages and with nothing reserved.
export async function deleteItem(req, res) {
  const item = await findItem(req.params.id);
  if (item.reserved > 0) throw ApiError.conflict('This item has stock reserved for scheduled installations and cannot be deleted');
  if (await Package.exists({ 'components.sku': item.sku })) {
    throw ApiError.conflict('This item is part of a package parts list and cannot be deleted');
  }
  await item.deleteOne();
  res.json({ success: true });
}

// =====================================================================
// Internal (n8n): low-stock alerts
// =====================================================================

// An item is alerted again only when its available stock changes or after this many days.
const LOW_STOCK_REPEAT_DAYS = 3;

// Items whose available stock (on hand minus reserved) is at or below their alert level.
export async function findLowStockItems(filter = {}) {
  const base = config.clientUrl;
  const items = await InventoryItem.find(filter).sort({ category: 1, name: 1 }).populate('supplier', 'name phone isActive').lean();
  return items
    .map((i) => ({
      id: i._id,
      name: i.name,
      sku: i.sku,
      unit: i.unit,
      quantity: i.quantity,
      reserved: i.reserved || 0,
      available: (i.quantity || 0) - (i.reserved || 0),
      lowStockThreshold: i.lowStockThreshold,
      reorderQuantity: i.reorderQuantity || 1,
      supplier: i.supplier?.isActive ? { id: i.supplier._id, name: i.supplier.name, phone: i.supplier.phone } : null,
      lastAlert: i.lowStockAlert?.at ? i.lowStockAlert : null,
      link: `${base}/admin/inventory?low=1`,
    }))
    .filter((i) => i.available <= i.lowStockThreshold)
    .sort((a, b) => a.available - a.lowStockThreshold - (b.available - b.lowStockThreshold));
}

// True when a low item may be alerted now: never alerted, its level changed, or 3+ days passed.
const lowStockAlertDue = (item, now) =>
  !item.lastAlert || item.lastAlert.available !== item.available || now - new Date(item.lastAlert.at) >= LOW_STOCK_REPEAT_DAYS * 86400000;

// GET /api/internal/inventory/low-stock?now=ISO — low-stock items to alert the admin and
// assigned suppliers about (`due`), plus the admin WhatsApp recipient.
export async function listLowStockDue(req, res) {
  const now = requestNow(req);
  const low = await findLowStockItems();
  const { admin } = await staffNumbers();
  const due = low.filter((i) => lowStockAlertDue(i, now));
  const suppliers = await withLanguages(due.map((i) => i.supplier || {}));
  res.json({ success: true, now, repeatDays: LOW_STOCK_REPEAT_DAYS, totalLow: low.length, admin, due: due.map((i, n) => ({ ...i, supplier: i.supplier && suppliers[n] })) });
}

// POST /api/internal/inventory/low-stock/alerted { ids } — n8n marks items as alerted (before
// sending) with their current level; returns only the ids it marked (each is checked again).
export async function markLowStockAlerted(req, res) {
  const now = new Date();
  const low = await findLowStockItems({ _id: { $in: req.body.ids } });
  const marked = [];
  for (const item of low.filter((i) => lowStockAlertDue(i, now))) {
    await InventoryItem.updateOne({ _id: item.id }, { $set: { lowStockAlert: { at: now, available: item.available } } });
    marked.push(item.id);
  }
  res.json({ success: true, count: marked.length, ids: marked });
}

// Low-stock items by id (still low now), for the admin alert email.
export async function lowStockItemsByIds(ids = []) {
  if (!ids.length) return [];
  return findLowStockItems({ _id: { $in: ids } });
}
