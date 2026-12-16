// Auth module routes (all interfaces): /api/auth/register, /api/auth/login, /api/auth/me.
// The request body rules (zod schemas) are defined here next to the routes that use them.
import { Router } from 'express';
import { z } from 'zod';
import { register, login, googleLogin, me, updateProfile, changePassword } from '../controllers/auth.controller.js';
import { protect } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { pkPhoneField, passwordField } from '../utils/helpers.js';

const emailField = z.string({ error: 'Email is required' }).trim().toLowerCase().pipe(z.email({ error: 'Enter a valid email address' }));

const registerSchema = z.object({
  name: z.string({ error: 'Name is required' }).trim().min(2, { error: 'Name must be at least 2 characters' }).max(80, { error: 'Name is too long' }),
  email: emailField,
  phone: pkPhoneField(),
  password: passwordField(),
});

const loginSchema = z.object({
  email: emailField,
  password: z.string({ error: 'Password is required' }).min(1, { error: 'Password is required' }),
});

const googleLoginSchema = z.object({
  credential: z.string({ error: 'Google credential is required' }).min(100, { error: 'Google credential is invalid' }),
});

const profileSchema = z.object({
  name: z.string({ error: 'Name is required' }).trim().min(2, { error: 'Name must be at least 2 characters' }).max(80, { error: 'Name is too long' }),
  phone: pkPhoneField(),
  address: z.object({
    line1: z.string({ error: 'Street address is required' }).trim().min(5, { error: 'Enter a complete street address' }).max(160, { error: 'Street address is too long' }),
    area: z.string({ error: 'Area is required' }).trim().min(2, { error: 'Area is required' }).max(80, { error: 'Area is too long' }),
    city: z.string({ error: 'City is required' }).trim().min(2, { error: 'City is required' }).max(80, { error: 'City is too long' }),
  }),
  whatsappOptOut: z.boolean().optional(),
});

const passwordSchema = z.object({
  currentPassword: z.string({ error: 'Current password is required' }).min(1, { error: 'Current password is required' }),
  newPassword: passwordField(),
});

const router = Router();

router.post('/auth/register', validate(registerSchema), register);
router.post('/auth/login', validate(loginSchema), login);
router.post('/auth/google', validate(googleLoginSchema), googleLogin);
router.get('/auth/me', protect, me);
router.patch('/auth/profile', protect, validate(profileSchema), updateProfile);
router.post('/auth/password', protect, validate(passwordSchema), changePassword);

export default router;
