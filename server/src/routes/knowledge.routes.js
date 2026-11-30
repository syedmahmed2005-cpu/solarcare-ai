// Knowledge-base routes: admin document management, starter guides, Gemini indexing and
// retrieval testing. The chatbot later reuses the same knowledge service.
import { Router } from 'express';
import { z } from 'zod';
import {
  createDocument,
  deleteDocument,
  getDocument,
  installStarterDocuments,
  listDocuments,
  reindexDocument,
  testSearch,
  updateDocument,
} from '../controllers/knowledge.controller.js';
import { allow } from '../middleware/auth.js';
import { uploadDocument } from '../middleware/upload.js';
import { validate } from '../middleware/validate.js';

const TYPES = ['manual', 'faq', 'policy', 'guide', 'other'];
const createSchema = z.object({
  title: z.string().trim().min(3, { error: 'Enter a document title' }).max(160),
  type: z.enum(TYPES).default('other'),
  content: z.string().trim().max(300000, { error: 'Document text is too long' }).optional().default(''),
});
const updateSchema = z
  .object({
    title: z.string().trim().min(3).max(160).optional(),
    type: z.enum(TYPES).optional(),
    content: z.string().trim().min(80, { error: 'Document needs at least 80 characters' }).max(300000).optional(),
  })
  .refine((body) => Object.keys(body).length > 0, { error: 'Change at least one field' });
const searchSchema = z.object({
  query: z.string().trim().min(3, { error: 'Enter a search question' }).max(500),
  limit: z.coerce.number().int().min(1).max(10).optional().default(5),
});

const router = Router();

router.get('/admin/knowledge-base', allow('admin'), listDocuments);
router.post('/admin/knowledge-base/starter', allow('admin'), installStarterDocuments);
router.post('/admin/knowledge-base/search', allow('admin'), validate(searchSchema), testSearch);
router.post('/admin/knowledge-base', allow('admin'), uploadDocument.single('file'), validate(createSchema), createDocument);
router.get('/admin/knowledge-base/:id', allow('admin'), getDocument);
router.patch('/admin/knowledge-base/:id', allow('admin'), validate(updateSchema), updateDocument);
router.post('/admin/knowledge-base/:id/reindex', allow('admin'), reindexDocument);
router.delete('/admin/knowledge-base/:id', allow('admin'), deleteDocument);

export default router;
