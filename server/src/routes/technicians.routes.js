// Technicians module routes. Technician interface: /api/technician/... (dashboard, jobs, status,
// notes, photos, completion, availability). Admin interface: /api/admin/technicians
// (create, list, edit, deactivate). n8n: /api/internal/technicians/today-jobs and
// /api/internal/appointments/* (reminders, ETA + location request, overdue jobs).
import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import {
  getDashboard, listMyJobs, getMyJob, updateJobStatus, addJobNote, uploadJobPhotos, completeJob,
  getMyAvailability, updateMyAvailability, listTodayJobsForSchedule,
  listRemindersDue, markReminderSent, listEtaDue, markEtaSent, listOverdueJobs, markOverdueJobsAlerted, listTechnicians, createTechnician, updateTechnician, resetTechnicianPassword,
} from '../controllers/technicians.controller.js';
import { allow, internalOnly } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { uploadPhotos, MAX_PHOTOS_PER_UPLOAD } from '../middleware/upload.js';
import { pkPhoneField, passwordField, pkDateString } from '../utils/helpers.js';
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

// Technician: move a job to "On the way" or "In progress".
const jobStatusSchema = z.object({
  status: z.enum(['en_route', 'in_progress'], { error: 'Choose "On the way" or "In progress"' }),
});

// Technician: a work note.
const jobNoteSchema = z.object({
  text: z.string({ error: 'Write a note' }).trim().min(2, { error: 'Write a note' }).max(1000, { error: 'Keep the note under 1000 characters' }),
});

// Technician: optional final note when completing.
const completeJobSchema = z.object({
  note: z.string().trim().max(1000, { error: 'Keep the note under 1000 characters' }).optional(),
});

// Technician: own working days, hours and leave days (maximum jobs per day stays with the admin).
const myAvailabilitySchema = z
  .object({
    workDays: z.array(z.number().int().min(0).max(6)).min(1, { error: 'Choose at least one working day' }),
    startHour: z.coerce.number().int().min(5).max(20),
    endHour: z.coerce.number().int().min(8).max(23),
    leaveDays: z
      .array(
        z
          .string()
          .regex(/^\d{4}-\d{2}-\d{2}$/, { error: 'Use a valid date' })
          .refine((d) => d >= pkDateString(), { error: 'Leave days must be today or later' })
          .refine((d) => d <= pkDateString(365), { error: 'Leave days must be within the next year' }),
      )
      .max(60, { error: 'At most 60 leave days' })
      .default([]),
  })
  .refine((a) => a.endHour - a.startHour >= 6, { error: 'The working day must be at least 6 hours long', path: ['endHour'] });

// n8n: a list of record ids (e.g. the overdue jobs it is about to alert on).
const idListSchema = z.object({
  ids: z.array(z.string().refine((v) => mongoose.isValidObjectId(v), { error: 'Invalid id' })).max(200).default([]),
});

const router = Router();

// Technician interface
router.get('/technician/dashboard', allow('technician'), getDashboard);
router.get('/technician/jobs', allow('technician'), listMyJobs);
router.get('/technician/jobs/:id', allow('technician'), getMyJob);
router.patch('/technician/jobs/:id/status', allow('technician'), validate(jobStatusSchema), updateJobStatus);
router.post('/technician/jobs/:id/notes', allow('technician'), validate(jobNoteSchema), addJobNote);
router.post('/technician/jobs/:id/photos', allow('technician'), uploadPhotos.array('photos', MAX_PHOTOS_PER_UPLOAD), uploadJobPhotos);
router.post('/technician/jobs/:id/complete', allow('technician'), validate(completeJobSchema), completeJob);
router.get('/technician/availability', allow('technician'), getMyAvailability);
router.put('/technician/availability', allow('technician'), validate(myAvailabilitySchema), updateMyAvailability);

// Admin interface

router.get('/admin/technicians', allow('admin'), listTechnicians);
router.post('/admin/technicians', allow('admin'), validate(createTechnicianSchema), createTechnician);
router.patch('/admin/technicians/:id', allow('admin'), validate(updateTechnicianSchema), updateTechnician);
router.patch('/admin/technicians/:id/password', allow('admin'), validate(z.object({ password: passwordField() })), resetTechnicianPassword);

// n8n (internal): today's jobs per technician for the morning WhatsApp schedule
router.get('/internal/technicians/today-jobs', internalOnly, listTodayJobsForSchedule);
// n8n (internal): appointment reminders (about 24 h before)
router.get('/internal/appointments/reminders-due', internalOnly, listRemindersDue);
router.post('/internal/appointments/:id/reminder-sent', internalOnly, markReminderSent);
// n8n (internal): ETA + location request shortly before a visit or when the technician is on the way
router.get('/internal/appointments/eta-due', internalOnly, listEtaDue);
router.post('/internal/appointments/:id/eta-sent', internalOnly, markEtaSent);
// n8n (internal): overdue installations / visits for the admin alert (each at most every 12 h)
router.get('/internal/appointments/overdue', internalOnly, listOverdueJobs);
router.post('/internal/appointments/overdue/alerted', internalOnly, validate(idListSchema), markOverdueJobsAlerted);

export default router;
