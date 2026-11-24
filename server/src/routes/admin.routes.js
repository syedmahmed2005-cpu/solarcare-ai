// /api/admin — every route requires a logged-in admin.
import { Router } from 'express';
import { protect } from '../middleware/auth.js';
import { requireRole } from '../middleware/roles.js';
import { validate } from '../middleware/validate.js';
import {
  rejectPaymentSchema, scheduleSchema, inventoryItemSchema, inventoryUpdateSchema, stockAdjustSchema,
  createTechnicianSchema, updateTechnicianSchema, settingsSchema, packageUpdateSchema,
} from '../validators/admin.schemas.js';
import {
  dashboard, listOrders, getOrder, approvePayment, rejectPayment, scheduleSuggestions, scheduleOrder,
} from '../controllers/admin/orders.controller.js';
import { listInventory, createItem, updateItem, adjustItem, itemMovements, deleteItem } from '../controllers/admin/inventory.controller.js';
import { listTechnicians, createTechnician, updateTechnician, listCustomers, getCustomer } from '../controllers/admin/people.controller.js';
import { getAdminSettings, updateAdminSettings, updatePackage } from '../controllers/admin/settings.controller.js';

const router = Router();
router.use(protect, requireRole('admin'));

router.get('/', (req, res) => res.json({ success: true, area: 'admin', user: { id: req.user._id, name: req.user.name, role: req.user.role } }));
router.get('/dashboard', dashboard);

router.get('/orders', listOrders);
router.get('/orders/:orderId', getOrder);
router.post('/orders/:orderId/payment/approve', approvePayment);
router.post('/orders/:orderId/payment/reject', validate(rejectPaymentSchema), rejectPayment);
router.get('/orders/:orderId/schedule-suggestions', scheduleSuggestions);
router.post('/orders/:orderId/schedule', validate(scheduleSchema), scheduleOrder);

router.get('/inventory', listInventory);
router.post('/inventory', validate(inventoryItemSchema), createItem);
router.patch('/inventory/:id', validate(inventoryUpdateSchema), updateItem);
router.post('/inventory/:id/adjust', validate(stockAdjustSchema), adjustItem);
router.get('/inventory/:id/movements', itemMovements);
router.delete('/inventory/:id', deleteItem);

router.get('/technicians', listTechnicians);
router.post('/technicians', validate(createTechnicianSchema), createTechnician);
router.patch('/technicians/:id', validate(updateTechnicianSchema), updateTechnician);

router.get('/customers', listCustomers);
router.get('/customers/:id', getCustomer);

router.get('/settings', getAdminSettings);
router.put('/settings', validate(settingsSchema), updateAdminSettings);
router.patch('/packages/:id', validate(packageUpdateSchema), updatePackage);

export default router;
