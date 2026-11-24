// Inventory module controller (admin interface): list, add, edit and delete stock items,
// manual stock adjustments and the per-item stock history.
import mongoose from 'mongoose';
import InventoryItem from '../models/InventoryItem.js';
import StockMovement from '../models/StockMovement.js';
import Package from '../models/Package.js';
import { ApiError } from '../utils/ApiError.js';

// Finds an inventory item by id or stops with 404.
async function findItem(id) {
  if (!mongoose.isValidObjectId(id)) throw ApiError.notFound('Inventory item not found');
  const item = await InventoryItem.findById(id);
  if (!item) throw ApiError.notFound('Inventory item not found');
  return item;
}

// GET /api/admin/inventory — all items, grouped by category.
export async function listItems(req, res) {
  const items = await InventoryItem.find().sort({ category: 1, name: 1 });
  res.json({ success: true, items });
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
