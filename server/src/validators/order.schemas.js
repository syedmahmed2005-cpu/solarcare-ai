import { z } from 'zod';
import mongoose from 'mongoose';
import { pkDateString } from '../utils/dates.js';

const objectId = (label) =>
  z.string().refine((v) => mongoose.isValidObjectId(v), { error: `Invalid ${label}` });

export const MAX_ADVANCE_BOOKING_DAYS = 120;

export const createOrderSchema = z
  .object({
    quoteId: objectId('quote').optional(),
    packageId: objectId('package').optional(),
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
  .refine((o) => Boolean(o.quoteId) !== Boolean(o.packageId), {
    error: 'Choose either a saved quote or a package',
    path: ['quoteId'],
  });

export const paymentSchema = z.object({
  reference: z
    .string({ error: 'Enter the transaction reference' })
    .trim()
    .min(4, { error: 'The transaction reference must be at least 4 characters' })
    .max(60, { error: 'The transaction reference is too long' })
    .regex(/^[A-Za-z0-9\-/# ]+$/, { error: 'Use only letters, numbers, spaces, - / or #' }),
});
