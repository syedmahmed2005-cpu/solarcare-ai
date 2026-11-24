import { z } from 'zod';
import mongoose from 'mongoose';
import { INVENTORY_CATEGORIES } from '../models/InventoryItem.js';
import { TECH_SKILLS } from '../models/TechnicianProfile.js';
import { normalizePkPhone, isValidPkMobile } from '../utils/phone.js';

const objectId = (label) => z.string({ error: `Choose a ${label}` }).refine((v) => mongoose.isValidObjectId(v), { error: `Invalid ${label}` });

const pkPhone = z
  .string({ error: 'Phone number is required' })
  .trim()
  .transform(normalizePkPhone)
  .refine(isValidPkMobile, { error: 'Enter a Pakistani mobile number like 0300 1234567' });

// Optional WhatsApp number in settings: empty string clears it.
const optionalPkPhone = z
  .string()
  .trim()
  .transform((v) => (v ? normalizePkPhone(v) : ''))
  .refine((v) => v === '' || isValidPkMobile(v), { error: 'Enter a Pakistani mobile number like 0300 1234567' });

// ---------- Payments & scheduling ----------

export const rejectPaymentSchema = z.object({
  reason: z
    .string({ error: 'Enter a reason for the customer' })
    .trim()
    .min(5, { error: 'Explain the reason in a few words (at least 5 characters)' })
    .max(300, { error: 'Keep the reason under 300 characters' }),
});

export const scheduleSchema = z.object({
  technicianId: objectId('technician'),
  scheduledAt: z.iso.datetime({ offset: true, error: 'Choose a valid date and time' }),
  allowShortage: z.boolean().optional().default(false),
  notes: z.string().trim().max(500).optional(),
});

// ---------- Inventory ----------

export const inventoryItemSchema = z.object({
  name: z.string({ error: 'Name is required' }).trim().min(2, { error: 'Name is required' }).max(120),
  category: z.enum(INVENTORY_CATEGORIES, { error: 'Choose a category' }),
  sku: z
    .string({ error: 'SKU is required' })
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9-]{3,30}$/, { error: 'SKU: 3–30 letters, numbers or dashes' }),
  quantity: z.coerce.number().int({ error: 'Whole numbers only' }).min(0, { error: 'Cannot be negative' }).max(1000000).default(0),
  unit: z.string().trim().min(1).max(20).default('pcs'),
  lowStockThreshold: z.coerce.number().int().min(0, { error: 'Cannot be negative' }).max(1000000).default(5),
  unitCost: z.preprocess((v) => (v === '' || v == null ? undefined : v), z.coerce.number().min(0).max(100000000).optional()),
});

// On update the quantity is changed only through stock adjustments.
export const inventoryUpdateSchema = inventoryItemSchema.omit({ quantity: true }).partial();

export const stockAdjustSchema = z.object({
  change: z.coerce
    .number({ error: 'Enter the quantity to add or remove' })
    .int({ error: 'Whole numbers only' })
    .refine((n) => n !== 0, { error: 'The change cannot be zero' }),
  reason: z.string({ error: 'Enter a reason' }).trim().min(3, { error: 'Enter a reason (e.g. "New shipment received")' }).max(200),
});

// ---------- Technicians ----------

const availabilitySchema = z
  .object({
    workDays: z.array(z.number().int().min(0).max(6)).min(1, { error: 'Choose at least one working day' }),
    startHour: z.coerce.number().int().min(5).max(20),
    endHour: z.coerce.number().int().min(8).max(23),
    maxJobsPerDay: z.coerce.number().int().min(1).max(6),
  })
  .refine((a) => a.endHour - a.startHour >= 6, { error: 'The working day must be at least 6 hours long', path: ['endHour'] });

const technicianFields = {
  name: z.string({ error: 'Name is required' }).trim().min(2, { error: 'Name is required' }).max(80),
  email: z.string({ error: 'Email is required' }).trim().toLowerCase().pipe(z.email({ error: 'Enter a valid email address' })),
  phone: pkPhone,
  skills: z.array(z.enum(TECH_SKILLS)).min(1, { error: 'Choose at least one skill' }),
  serviceAreas: z
    .array(z.string().trim().min(2).max(60))
    .min(1, { error: 'Add at least one service area' })
    .max(20),
  availability: availabilitySchema,
};

export const createTechnicianSchema = z.object({
  ...technicianFields,
  password: z
    .string({ error: 'Set a starting password' })
    .min(8, { error: 'Password must be at least 8 characters' })
    .max(72)
    .regex(/[A-Za-z]/, { error: 'Password must contain a letter' })
    .regex(/\d/, { error: 'Password must contain a number' }),
});

export const updateTechnicianSchema = z
  .object({ ...technicianFields, isActive: z.boolean() })
  .partial();

// ---------- Settings & packages ----------

export const settingsSchema = z.object({
  advancePaymentPercent: z.coerce
    .number({ error: 'Enter the advance percentage' })
    .int({ error: 'Whole numbers only' })
    .min(5, { error: 'At least 5%' })
    .max(100, { error: 'At most 100%' }),
  supportWhatsapp: optionalPkPhone,
  adminWhatsapp: optionalPkPhone,
  adminNotificationEmail: z.string().trim().toLowerCase().pipe(z.email({ error: 'Enter a valid email address' })),
  paymentAccounts: z
    .array(
      z.object({
        method: z.string().trim().min(2, { error: 'Enter the method (e.g. Bank transfer)' }).max(40),
        title: z.string().trim().min(2, { error: 'Enter the account title' }).max(80),
        account: z.string().trim().min(4, { error: 'Enter the account number / IBAN' }).max(60),
      }),
    )
    .max(5, { error: 'Up to 5 accounts' }),
});

export const packageUpdateSchema = z
  .object({
    price: z.coerce.number({ error: 'Enter a price' }).int({ error: 'Whole rupees only' }).min(10000, { error: 'At least Rs 10,000' }).max(100000000),
    active: z.boolean(),
  })
  .partial();
