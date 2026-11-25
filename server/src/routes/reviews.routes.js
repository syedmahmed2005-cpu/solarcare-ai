// Reviews module routes. Customer: /api/customer/reviews (jobs to review, rate a job).
// Technician: /api/technician/reviews (own reviews and average). Admin: /api/admin/reviews
// (filters, per-technician Gemini summary). n8n: /api/internal/reviews/* (rating requests).
import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import {
  listMyReviews, createReview, listMyTechnicianReviews, listReviews, generateTechnicianSummary,
  listRatingRequestsDue, markRatingRequestSent,
} from '../controllers/reviews.controller.js';
import { allow, internalOnly } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';

// Customer: one review for one completed job.
const reviewSchema = z.object({
  appointmentId: z.string({ error: 'Choose the job to review' }).refine((v) => mongoose.isValidObjectId(v), { error: 'Choose the job to review' }),
  stars: z.coerce.number({ error: 'Choose 1 to 5 stars' }).int({ error: 'Choose 1 to 5 stars' }).min(1, { error: 'Choose 1 to 5 stars' }).max(5, { error: 'Choose 1 to 5 stars' }),
  text: z
    .string({ error: 'Write a few words about the service' })
    .trim()
    .min(5, { error: 'Write a few words about the service (at least 5 characters)' })
    .max(2000, { error: 'Keep the review under 2000 characters' }),
});

const router = Router();

router.get('/customer/reviews', allow('customer'), listMyReviews);
router.post('/customer/reviews', allow('customer'), validate(reviewSchema), createReview);

router.get('/technician/reviews', allow('technician'), listMyTechnicianReviews);

router.get('/admin/reviews', allow('admin'), listReviews);
router.post('/admin/reviews/summary/:technicianId', allow('admin'), generateTechnicianSummary);

router.get('/internal/reviews/requests-due', internalOnly, listRatingRequestsDue);
router.post('/internal/reviews/requests/:appointmentId/sent', internalOnly, markRatingRequestSent);

export default router;
