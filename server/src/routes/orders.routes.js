// Orders module routes. Customer: /api/customer/orders (place, list, view, pay), receipts and
// service history.
// Admin: /api/admin/orders (list, view, approve/reject payment, schedule installation).
import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import {
  createOrder, listMyOrders, getMyOrder, getMyWallet, submitPayment, retryPaymentVerification, listMyReceipts, getMyReceipt, getMyServiceHistory,
  listOrders, getOrder, approvePayment, rejectPayment, approvePaymentReview, rejectPaymentReview, setPaymentDueDate, getScheduleSuggestions, scheduleOrder,
} from '../controllers/orders.controller.js';
import { allow } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { uploadImage } from '../middleware/upload.js';
import { pkDateString } from '../utils/helpers.js';

const MAX_ADVANCE_BOOKING_DAYS = 120;
// Zod field for a MongoDB id sent in the body.
const objectIdField = (label) => z.string({ error: `Choose a ${label}` }).refine((v) => mongoose.isValidObjectId(v), { error: `Invalid ${label}` });

// Customer: place an order from a saved quote OR a package.
const createOrderSchema = z
  .object({
    quoteId: objectIdField('quote').optional(),
    packageId: objectIdField('package').optional(),
    address: z.object(
      {
        line1: z.string({ error: 'Enter the installation address' }).trim().min(5, { error: 'Enter the full house / street address' }).max(200),
        area: z.string({ error: 'Enter the area or society' }).trim().min(2, { error: 'Enter the area or society' }).max(80),
        city: z.string().trim().min(2).max(60).default('Lahore'),
      },
      { error: 'Enter the installation address' },
    ),
    preferredDate: z
      .string({ error: 'Choose a preferred installation date' })
      .regex(/^\d{4}-\d{2}-\d{2}$/, { error: 'Choose a preferred installation date' })
      .refine((d) => d >= pkDateString(1), { error: 'The preferred date must be tomorrow or later' })
      .refine((d) => d <= pkDateString(MAX_ADVANCE_BOOKING_DAYS), { error: `Choose a date within the next ${MAX_ADVANCE_BOOKING_DAYS} days` }),
    customerNotes: z.string().trim().max(500, { error: 'Notes can be at most 500 characters' }).optional(),
  })
  .refine((o) => Boolean(o.quoteId) !== Boolean(o.packageId), { error: 'Choose either a saved quote or a package', path: ['quoteId'] });

// Customer: advance payment proof (the screenshot comes as a file).
const paymentSchema = z.object({
  amount: z
    .string({ error: 'Enter the amount you paid' })
    .trim()
    .regex(/^\d+(?:\.\d{1,2})?$/, { error: 'Enter a valid amount with at most two decimal places' })
    .transform(Number)
    .refine((value) => value > 0, { error: 'Enter an amount greater than zero' })
    .refine((value) => value <= 100000000, { error: 'The payment amount is too large' }),
});

// Admin: reject a payment proof.
const rejectPaymentSchema = z.object({
  reason: z
    .string({ error: 'Enter a reason for the customer' })
    .trim()
    .min(5, { error: 'Explain the reason in a few words (at least 5 characters)' })
    .max(300, { error: 'Keep the reason under 300 characters' }),
});

// Admin: last day to pay the order balance (null removes the due date).
const paymentDueSchema = z.object({
  dueDate: z.iso.date({ error: 'Choose a valid due date' }).nullable(),
});

// Admin: confirm an installation slot.
const scheduleSchema = z.object({
  technicianId: objectIdField('technician'),
  scheduledAt: z.iso.datetime({ offset: true, error: 'Choose a valid date and time' }),
  allowShortage: z.boolean().optional().default(false),
  notes: z.string().trim().max(500).optional(),
});

const router = Router();

// Customer interface
router.post('/customer/orders', allow('customer'), validate(createOrderSchema), createOrder);
router.get('/customer/orders', allow('customer'), listMyOrders);
router.get('/customer/orders/:orderId', allow('customer'), getMyOrder);
router.get('/customer/wallet', allow('customer'), getMyWallet);
router.post('/customer/orders/:orderId/payment', allow('customer'), uploadImage.single('screenshot'), validate(paymentSchema), submitPayment);
router.post('/customer/orders/:orderId/payment/retry', allow('customer'), retryPaymentVerification);
router.get('/customer/receipts', allow('customer'), listMyReceipts);
router.get('/customer/receipts/:receiptNo', allow('customer'), getMyReceipt);
router.get('/customer/service-history', allow('customer'), getMyServiceHistory);

// Admin interface
router.get('/admin/orders', allow('admin'), listOrders);
router.get('/admin/orders/:orderId', allow('admin'), getOrder);
router.post('/admin/orders/:orderId/payment/approve', allow('admin'), approvePayment);
router.post('/admin/orders/:orderId/payment/reject', allow('admin'), validate(rejectPaymentSchema), rejectPayment);
router.post('/admin/orders/:orderId/payment-reviews/:reviewId/approve', allow('admin'), approvePaymentReview);
router.post('/admin/orders/:orderId/payment-reviews/:reviewId/reject', allow('admin'), validate(rejectPaymentSchema), rejectPaymentReview);
router.patch('/admin/orders/:orderId/payment-due', allow('admin'), validate(paymentDueSchema), setPaymentDueDate);
router.get('/admin/orders/:orderId/schedule-suggestions', allow('admin'), getScheduleSuggestions);
router.post('/admin/orders/:orderId/schedule', allow('admin'), validate(scheduleSchema), scheduleOrder);

export default router;
