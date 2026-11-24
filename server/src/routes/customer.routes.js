// /api/customer — every route requires a logged-in customer.
import { Router } from 'express';
import { protect } from '../middleware/auth.js';
import { requireRole } from '../middleware/roles.js';
import { validate } from '../middleware/validate.js';
import { uploadImage } from '../middleware/upload.js';
import { estimateSchema } from '../validators/quote.schemas.js';
import { createOrderSchema, paymentSchema } from '../validators/order.schemas.js';
import {
  overview, saveQuote, listQuotes, getQuote, createOrder, listOrders, getOrder, submitPayment,
} from '../controllers/customer.controller.js';

const router = Router();
router.use(protect, requireRole('customer'));

router.get('/', overview);

router.get('/quotes', listQuotes);
router.post('/quotes', validate(estimateSchema), saveQuote);
router.get('/quotes/:id', getQuote);

router.get('/orders', listOrders);
router.post('/orders', validate(createOrderSchema), createOrder);
router.get('/orders/:orderId', getOrder);
router.post('/orders/:orderId/payment', uploadImage.single('screenshot'), validate(paymentSchema), submitPayment);

export default router;
