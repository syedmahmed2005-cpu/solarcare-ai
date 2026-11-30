// Warranties module routes. Customer: /api/customer/warranties (list, and one warranty for the
// printable warranty page).
import { Router } from 'express';
import { listMyWarranties, getMyWarranty, listWarranties } from '../controllers/warranties.controller.js';
import { allow } from '../middleware/auth.js';

const router = Router();

router.get('/customer/warranties', allow('customer'), listMyWarranties);
router.get('/customer/warranties/:id', allow('customer'), getMyWarranty);

router.get('/admin/warranties', allow('admin'), listWarranties);

export default router;
