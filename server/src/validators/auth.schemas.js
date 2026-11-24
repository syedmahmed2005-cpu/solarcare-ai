import { z } from 'zod';
import { normalizePkPhone, isValidPkMobile } from '../utils/phone.js';

const email = z
  .string({ error: 'Email is required' })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: 'Enter a valid email address' }));

const password = z
  .string({ error: 'Password is required' })
  .min(8, { error: 'Password must be at least 8 characters' })
  .max(72, { error: 'Password must be at most 72 characters' })
  .regex(/[A-Za-z]/, { error: 'Password must contain a letter' })
  .regex(/\d/, { error: 'Password must contain a number' });

const phone = z
  .string({ error: 'Phone number is required' })
  .trim()
  .transform(normalizePkPhone)
  .refine(isValidPkMobile, { error: 'Enter a Pakistani mobile number like 0300 1234567' });

// Public registration always creates a customer; technicians are created by the admin.
export const registerSchema = z.object({
  name: z
    .string({ error: 'Name is required' })
    .trim()
    .min(2, { error: 'Name must be at least 2 characters' })
    .max(80, { error: 'Name is too long' }),
  email,
  phone,
  password,
});

export const loginSchema = z.object({
  email,
  password: z.string({ error: 'Password is required' }).min(1, { error: 'Password is required' }),
});
