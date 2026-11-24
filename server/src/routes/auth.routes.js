// Auth module routes (all interfaces): /api/auth/register, /api/auth/login, /api/auth/me.
// The request body rules (zod schemas) are defined here next to the routes that use them.
import { Router } from 'express';
import { z } from 'zod';
import { register, login, me } from '../controllers/auth.controller.js';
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

const router = Router();

router.post('/auth/register', validate(registerSchema), register);
router.post('/auth/login', validate(loginSchema), login);
router.get('/auth/me', protect, me);

export default router;
