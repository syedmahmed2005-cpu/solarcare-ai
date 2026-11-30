// Quotes module routes: public estimator (/api/estimator/*) and saved quotes
// in the customer interface (/api/customer/quotes).
import { Router } from 'express';
import { z } from 'zod';
import { estimatorConfig, runEstimate, saveQuote, listMyQuotes, getMyQuote, listQuotes } from '../controllers/quotes.controller.js';
import { allow } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { APPLIANCES, PROPERTY_TYPES } from '../services/estimator.js';

// Empty strings from HTML forms become "not given" for optional numbers.
const optionalNumber = (schema) => z.preprocess((v) => (v === '' || v === null ? undefined : v), schema.optional());

// Smart Requirement Form inputs (used for both estimating and saving).
const estimateSchema = z.object({
  propertyType: z.enum(PROPERTY_TYPES, { error: 'Choose a property type' }),
  location: z.string().trim().max(120).optional().default(''),
  monthlyUnits: z.coerce
    .number({ error: 'Enter your average monthly units' })
    .min(50, { error: 'Monthly units must be at least 50' })
    .max(30000, { error: 'Monthly units look too high — please check your bill' }),
  acs: z.coerce.number().int().min(0).max(30, { error: 'Up to 30 ACs' }).default(0),
  fans: z.coerce.number().int().min(0).max(100, { error: 'Up to 100 fans' }).default(0),
  otherAppliances: z.array(z.enum(APPLIANCES.map((a) => a.key))).max(APPLIANCES.length).default([]),
  roofAreaSqft: optionalNumber(z.coerce.number().min(50, { error: 'Roof area must be at least 50 sq ft' }).max(100000)),
  budget: optionalNumber(z.coerce.number().min(10000, { error: 'Budget must be at least Rs 10,000' }).max(100000000)),
});

// Saving a quote: the same inputs plus which option card the customer chose.
const saveQuoteSchema = estimateSchema.extend({
  option: z.enum(['full', 'value', 'budget'], { error: 'Choose one of the option cards' }).default('full'),
});

const router = Router();

router.get('/estimator/config', estimatorConfig);
router.post('/estimator/estimate', validate(estimateSchema), runEstimate);

router.get('/customer/quotes', allow('customer'), listMyQuotes);
router.post('/customer/quotes', allow('customer'), validate(saveQuoteSchema), saveQuote);
router.get('/customer/quotes/:id', allow('customer'), getMyQuote);

router.get('/admin/quotes', allow('admin'), listQuotes);

export default router;
