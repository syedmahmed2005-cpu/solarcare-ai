// Admin: inventory CRUD and stock adjustments.
import mongoose from 'mongoose';
import InventoryItem from '../../models/InventoryItem.js';
import StockMovement from '../../models/StockMovement.js';
import Package from '../../models/Package.js';
import { ApiError } from '../../utils/ApiError.js';
import { adjustStock } from '../../services/inventory.js';

async function findItem(id) {
  if (!mongoose.isValidObjectId(id)) throw ApiError.notFound('Inventory item not found');
  const item = await InventoryItem.findById(id);
  if (!item) throw ApiError.notFound('Inventory item not found');
  return item;
}

// GET /api/admin/inventory
export async function listInventory(req, res) {
  const items = await InventoryItem.find().sort({ category: 1, name: 1 });
  res.json({ success: true, items });
}

// POST /api/admin/inventory
export async function createItem(req, res) {
  if (await InventoryItem.exists({ sku: req.body.sku })) {
    throw ApiError.conflict('An item with this SKU already exists', [{ field: 'sku', message: 'This SKU is already used' }]);
  }
  const { quantity, ...fields } = req.body;
  const item = await InventoryItem.create({ ...fields, quantity: 0 });
  if (quantity > 0) await adjustStock(item._id, quantity, 'Opening stock', req.user._id);
  res.status(201).json({ success: true, item: await InventoryItem.findById(item._id) });
}

// PATCH /api/admin/inventory/:id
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

// POST /api/admin/inventory/:id/adjust  { change, reason }
export async function adjustItem(req, res) {
  const item = await adjustStock(req.params.id, req.body.change, req.body.reason, req.user._id);
  res.json({ success: true, item });
}

// GET /api/admin/inventory/:id/movements
export async function itemMovements(req, res) {
  const item = await findItem(req.params.id);
  const movements = await StockMovement.find({ item: item._id })
    .sort({ createdAt: -1 })
    .limit(50)
    .populate('by', 'name')
    .populate('order', 'orderId')
    .lean();
  res.json({ success: true, movements });
}

// DELETE /api/admin/inventory/:id — only for items not used by packages and with nothing reserved
export async function deleteItem(req, res) {
  const item = await findItem(req.params.id);
  if (item.reserved > 0) throw ApiError.conflict('This item has stock reserved for scheduled installations and cannot be deleted');
  if (await Package.exists({ 'components.sku': item.sku })) {
    throw ApiError.conflict('This item is part of a package parts list and cannot be deleted');
  }
  await item.deleteOne();
  res.json({ success: true });
}
