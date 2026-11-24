import { z } from 'zod';
import { APPLIANCES, PROPERTY_TYPES } from '../services/estimator.js';

const APPLIANCE_KEYS = APPLIANCES.map((a) => a.key);

// Empty strings from HTML forms become undefined for optional numbers.
const optionalNumber = (schema) =>
  z.preprocess((v) => (v === '' || v === null ? undefined : v), schema.optional());

export const estimateSchema = z.object({
  propertyType: z.enum(PROPERTY_TYPES, { error: 'Choose a property type' }),
  location: z.string().trim().max(120).optional().default(''),
  monthlyUnits: z.coerce
    .number({ error: 'Enter your average monthly units' })
    .min(50, { error: 'Monthly units must be at least 50' })
    .max(30000, { error: 'Monthly units look too high — please check your bill' }),
  acs: z.coerce.number().int().min(0).max(30, { error: 'Up to 30 ACs' }).default(0),
  fans: z.coerce.number().int().min(0).max(100, { error: 'Up to 100 fans' }).default(0),
  otherAppliances: z.array(z.enum(APPLIANCE_KEYS)).max(APPLIANCE_KEYS.length).default([]),
  roofAreaSqft: optionalNumber(z.coerce.number().min(50, { error: 'Roof area must be at least 50 sq ft' }).max(100000)),
  budget: optionalNumber(z.coerce.number().min(10000, { error: 'Budget must be at least Rs 10,000' }).max(100000000)),
});
