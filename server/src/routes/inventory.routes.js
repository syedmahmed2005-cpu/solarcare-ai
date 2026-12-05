// Inventory module routes (admin interface): /api/admin/inventory — list, add, edit,
// delete, stock adjustments and stock history. n8n: /api/internal/inventory/low-stock (+ /alerted).
// Request body rules are defined here.
import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { listItems, createItem, updateItem, adjustItem, listMovements, deleteItem, listLowStockDue, markLowStockAlerted } from '../controllers/inventory.controller.js';
import { allow, internalOnly } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { INVENTORY_CATEGORIES } from '../models/InventoryItem.js';

const itemSchema = z.object({
  name: z.string({ error: 'Name is required' }).trim().min(2, { error: 'Name is required' }).max(120),
  category: z.enum(INVENTORY_CATEGORIES, { error: 'Choose a category' }),
  sku: z.string({ error: 'SKU is required' }).trim().toUpperCase().regex(/^[A-Z0-9-]{3,30}$/, { error: 'SKU: 3–30 letters, numbers or dashes' }),
  quantity: z.coerce.number().int({ error: 'Whole numbers only' }).min(0, { error: 'Cannot be negative' }).max(1000000).default(0),
  unit: z.string().trim().min(1).max(20).default('pcs'),
  lowStockThreshold: z.coerce.number().int().min(0, { error: 'Cannot be negative' }).max(1000000).default(5),
  unitCost: z.preprocess((v) => (v === '' || v == null ? undefined : v), z.coerce.number().min(0).max(100000000).optional()),
});

// When editing, the quantity changes only through stock adjustments.
const itemUpdateSchema = itemSchema.omit({ quantity: true }).partial();

const adjustSchema = z.object({
  change: z.coerce
    .number({ error: 'Enter the quantity to add or remove' })
    .int({ error: 'Whole numbers only' })
    .refine((n) => n !== 0, { error: 'The change cannot be zero' }),
  reason: z.string({ error: 'Enter a reason' }).trim().min(3, { error: 'Enter a reason (e.g. "New shipment received")' }).max(200),
});

const router = Router();

router.get('/admin/inventory', allow('admin'), listItems);
router.post('/admin/inventory', allow('admin'), validate(itemSchema), createItem);
router.patch('/admin/inventory/:id', allow('admin'), validate(itemUpdateSchema), updateItem);
router.post('/admin/inventory/:id/adjust', allow('admin'), validate(adjustSchema), adjustItem);
router.get('/admin/inventory/:id/movements', allow('admin'), listMovements);
router.delete('/admin/inventory/:id', allow('admin'), deleteItem);

// n8n (internal): low-stock alerts to the admin
const idListSchema = z.object({
  ids: z.array(z.string().refine((v) => mongoose.isValidObjectId(v), { error: 'Invalid id' })).max(500).default([]),
});
router.get('/internal/inventory/low-stock', internalOnly, listLowStockDue);
router.post('/internal/inventory/low-stock/alerted', internalOnly, validate(idListSchema), markLowStockAlerted);

export default router;
