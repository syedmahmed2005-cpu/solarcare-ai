// Customers module routes (admin interface): /api/admin/customers (list with search)
// and /api/admin/customers/:id (one customer with orders, quotes and payments).
import { Router } from 'express';
import { listCustomers, getCustomer } from '../controllers/customers.controller.js';
import { allow } from '../middleware/auth.js';

const router = Router();

router.get('/admin/customers', allow('admin'), listCustomers);
router.get('/admin/customers/:id', allow('admin'), getCustomer);

export default router;
