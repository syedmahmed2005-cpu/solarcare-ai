// Tickets module routes. Customer: /api/customer/tickets (create with photos, list, view, reply,
// confirm the visit or ask for another time).
// Admin: /api/admin/tickets (list with filters, view, reply, change status, book or move a service
// visit). n8n: /api/internal/tickets/overdue (+ /alerted) and /api/internal/tickets/follow-ups-due
// (+ /follow-ups/sent) (X-Internal-Key).
import { Router } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import {
  createMyTicket, listMyTickets, getMyTicket, replyToMyTicket, respondToVisit, requestVisitSchedule,
  listTickets, getTicket, replyToTicket, updateTicketStatus, getVisitSuggestions, scheduleVisit,
  listOverdueTickets, markOverdueTicketsAlerted, listTicketFollowUpsDue, markTicketFollowUpsSent, TICKET_FOLLOW_UP_KINDS,
} from '../controllers/tickets.controller.js';
import { allow, internalOnly } from '../middleware/auth.js';
import { validate } from '../middleware/validate.js';
import { uploadPhotos, MAX_PHOTOS_PER_UPLOAD } from '../middleware/upload.js';
import { TICKET_CATEGORIES } from '../models/Ticket.js';
import { pkDateString } from '../utils/helpers.js';

// Zod field for a MongoDB id sent in the body.
const objectIdField = (label) => z.string({ error: `Choose ${label}` }).refine((v) => mongoose.isValidObjectId(v), { error: `Choose ${label}` });

// Customer: new complaint (multipart form; photos come as files).
const createTicketSchema = z.object({
  orderId: objectIdField('the order this is about'),
  category: z.enum(TICKET_CATEGORIES, { error: 'Choose what the problem is about' }),
  description: z
    .string({ error: 'Describe the problem' })
    .trim()
    .min(10, { error: 'Describe the problem in a few words (at least 10 characters)' })
    .max(2000, { error: 'Keep the description under 2000 characters' }),
});

// Customer or admin: a reply in the ticket conversation.
const replySchema = z.object({
  text: z.string({ error: 'Write a reply' }).trim().min(2, { error: 'Write a reply' }).max(2000, { error: 'Keep the reply under 2000 characters' }),
});

// Customer: confirm the booked visit or ask for another time (with the times that suit).
const visitResponseSchema = z
  .object({
    response: z.enum(['confirm', 'change'], { error: 'Choose confirm or ask for another time' }),
    note: z.string().trim().max(500).optional(),
  })
  .refine((b) => b.response === 'confirm' || (b.note && b.note.length >= 5), { error: 'Tell us which days or times suit you better', path: ['note'] });

// Customer: choose an exact day and part of day for automatic technician assignment.
const customerVisitScheduleSchema = z.object({
  date: z
    .iso.date({ error: 'Choose a valid visit date' })
    .refine((date) => date >= pkDateString(1), { error: 'Choose tomorrow or a later date' })
    .refine((date) => date <= pkDateString(30), { error: 'Choose a date within the next 30 days' }),
  window: z.enum(['morning', 'afternoon', 'evening'], { error: 'Choose a time of day' }),
});

// Admin: move the ticket to another status (resolving needs a note for the customer).
const statusSchema = z
  .object({
    status: z.enum(['in_review', 'resolved', 'closed'], { error: 'Choose a status' }),
    note: z.string().trim().max(1000).optional(),
  })
  .refine((b) => b.status !== 'resolved' || (b.note && b.note.length >= 5), { error: 'Explain what was done (at least 5 characters)', path: ['note'] });

// Admin: book a service visit.
const visitSchema = z.object({
  technicianId: objectIdField('a technician'),
  scheduledAt: z.iso.datetime({ offset: true, error: 'Choose a valid date and time' }),
  notes: z.string().trim().max(500).optional(),
});

// n8n: a list of record ids (e.g. the overdue tickets it is about to alert on).
const idListSchema = z.object({
  ids: z.array(z.string().refine((v) => mongoose.isValidObjectId(v), { error: 'Invalid id' })).max(200).default([]),
});

// n8n: the ticket follow-ups it is about to send.
const followUpsSentSchema = z.object({
  items: z
    .array(z.object({ id: z.string().refine((v) => mongoose.isValidObjectId(v), { error: 'Invalid id' }), kind: z.enum(TICKET_FOLLOW_UP_KINDS) }))
    .max(200)
    .default([]),
});

const router = Router();

// Customer interface
router.get('/customer/tickets', allow('customer'), listMyTickets);
router.post('/customer/tickets', allow('customer'), uploadPhotos.array('photos', MAX_PHOTOS_PER_UPLOAD), validate(createTicketSchema), createMyTicket);
router.get('/customer/tickets/:ticketId', allow('customer'), getMyTicket);
router.post('/customer/tickets/:ticketId/replies', allow('customer'), validate(replySchema), replyToMyTicket);
router.post('/customer/tickets/:ticketId/visit-response', allow('customer'), validate(visitResponseSchema), respondToVisit);
router.post('/customer/tickets/:ticketId/visit-schedule', allow('customer'), validate(customerVisitScheduleSchema), requestVisitSchedule);

// Admin interface
router.get('/admin/tickets', allow('admin'), listTickets);
router.get('/admin/tickets/:ticketId', allow('admin'), getTicket);
router.post('/admin/tickets/:ticketId/replies', allow('admin'), validate(replySchema), replyToTicket);
router.patch('/admin/tickets/:ticketId/status', allow('admin'), validate(statusSchema), updateTicketStatus);
router.get('/admin/tickets/:ticketId/visit-suggestions', allow('admin'), getVisitSuggestions);
router.post('/admin/tickets/:ticketId/visit', allow('admin'), validate(visitSchema), scheduleVisit);

// n8n (internal): tickets waiting longer than the ticketOverdueHours setting
router.get('/internal/tickets/overdue', internalOnly, listOverdueTickets);
router.post('/internal/tickets/overdue/alerted', internalOnly, validate(idListSchema), markOverdueTicketsAlerted);
// n8n (internal): pending ticket follow-ups (customer) and stale-ticket nudges (admin)
router.get('/internal/tickets/follow-ups-due', internalOnly, listTicketFollowUpsDue);
router.post('/internal/tickets/follow-ups/sent', internalOnly, validate(followUpsSentSchema), markTicketFollowUpsSent);

export default router;
