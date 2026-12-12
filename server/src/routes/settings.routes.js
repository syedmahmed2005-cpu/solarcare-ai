// Settings module routes: /api/settings/public (website) and /api/admin/settings
// (admin Settings page: read and save). Request body rules are defined here.
import { Router } from 'express';
import { z } from 'zod';
import { INVERTER_SIZES } from '../services/estimator.js';
import { getPublicSettings, getAdminSettings, updateAdminSettings } from '../controllers/settings.controller.js';
import { allow } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { normalizePkPhone, isValidPkMobile } from '../utils/helpers.js';

// Optional WhatsApp number: an empty string clears it.
const optionalPhoneField = z
  .string()
  .trim()
  .transform((v) => (v ? normalizePkPhone(v) : ''))
  .refine((v) => v === '' || isValidPkMobile(v), { error: 'Enter a Pakistani mobile number like 0300 1234567' });

const settingsSchema = z.object({
  advancePaymentPercent: z.coerce
    .number({ error: 'Enter the advance percentage' })
    .int({ error: 'Whole numbers only' })
    .min(20, { error: 'The advance must be at least 20%' })
    .max(25, { error: 'The advance cannot be more than 25%' }),
  electricityRatePerUnit: z.coerce
    .number({ error: 'Enter the electricity rate per unit' })
    .min(1, { error: 'At least Rs 1 per unit' })
    .max(500, { error: 'At most Rs 500 per unit' }),
  panelWattage: z.coerce
    .number({ error: 'Enter the panel wattage' })
    .int({ error: 'Whole watts only' })
    .min(100, { error: 'At least 100 W' })
    .max(1000, { error: 'At most 1000 W' }),
  maxDcAcRatio: z.coerce
    .number({ error: 'Enter the DC/AC ratio' })
    .min(1, { error: 'At least 1.00 (panels never above the inverter rating)' })
    .max(1.5, { error: 'At most 1.50' }),
  minBestValueSavingPct: z.coerce
    .number({ error: 'Enter the minimum saving for Best value' })
    .min(0, { error: 'At least 0%' })
    .max(50, { error: 'At most 50%' }),
  panelRatePerKw: z.coerce
    .number({ error: 'Enter the panel rate per kW' })
    .min(10000, { error: 'At least Rs 10,000 per kW' })
    .max(1000000, { error: 'At most Rs 1,000,000 per kW' }),
  installationFee: z.coerce.number({ error: 'Enter the installation fee' }).min(0, { error: 'Cannot be negative' }).max(5000000),
  // One price per standard inverter size, e.g. { "3": 160000, "5": 230000, ... }
  inverterPrices: z.object(
    Object.fromEntries(
      INVERTER_SIZES.map((kw) => [
        String(kw),
        z.coerce.number({ error: `Enter the ${kw} kW inverter price` }).min(10000, { error: 'At least Rs 10,000' }).max(10000000),
      ]),
    ),
    { error: 'Enter the inverter prices' },
  ),
  // Warranty period in years per part, activated when an installation is completed
  warrantyYears: z.object(
    Object.fromEntries(
      ['panels', 'inverter', 'battery', 'installation'].map((part) => [
        part,
        z.coerce.number({ error: 'Enter the years' }).int({ error: 'Whole years only' }).min(0, { error: 'At least 0' }).max(30, { error: 'At most 30 years' }),
      ]),
    ),
    { error: 'Enter the warranty periods' },
  ),
  ticketOverdueHours: z.coerce
    .number({ error: 'Enter the hours' })
    .int({ error: 'Whole hours only' })
    .min(1, { error: 'At least 1 hour' })
    .max(720, { error: 'At most 720 hours (30 days)' }),
  supportWhatsapp: optionalPhoneField,
  adminWhatsapp: optionalPhoneField,
  adminNotificationEmail: z.string().trim().toLowerCase().pipe(z.email({ error: 'Enter a valid email address' })),
  paymentAccounts: z
    .array(
      z.object({
        method: z.string().trim().min(2, { error: 'Enter the method (e.g. Bank transfer)' }).max(40),
        title: z.string().trim().min(2, { error: 'Enter the account title' }).max(80),
        account: z.string().trim().min(4, { error: 'Enter the account number' }).max(60),
        iban: z.string().trim().max(60).optional().default(''),
      }),
    )
    .max(5, { error: 'Up to 5 accounts' }),
});

const router = Router();

router.get('/settings/public', getPublicSettings);
router.get('/admin/settings', allow('admin'), getAdminSettings);
router.put('/admin/settings', allow('admin'), validate(settingsSchema), updateAdminSettings);

export default router;
