// Technicians module routes. Technician interface: /api/technician.
// Admin interface: /api/admin/technicians (create, list, edit, deactivate).
import { Router } from 'express';
import { z } from 'zod';
import { technicianHome, listTechnicians, createTechnician, updateTechnician } from '../controllers/technicians.controller.js';
import { allow } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { pkPhoneField, passwordField } from '../utils/helpers.js';
import { TECH_SKILLS } from '../models/TechnicianProfile.js';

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
  phone: pkPhoneField(),
  skills: z.array(z.enum(TECH_SKILLS)).min(1, { error: 'Choose at least one skill' }),
  serviceAreas: z.array(z.string().trim().min(2).max(60)).min(1, { error: 'Add at least one service area' }).max(20),
  availability: availabilitySchema,
};

const createTechnicianSchema = z.object({ ...technicianFields, password: passwordField() });
const updateTechnicianSchema = z.object({ ...technicianFields, isActive: z.boolean() }).partial();

const router = Router();

router.get('/technician', allow('technician'), technicianHome);

router.get('/admin/technicians', allow('admin'), listTechnicians);
router.post('/admin/technicians', allow('admin'), validate(createTechnicianSchema), createTechnician);
router.patch('/admin/technicians/:id', allow('admin'), validate(updateTechnicianSchema), updateTechnician);

export default router;
