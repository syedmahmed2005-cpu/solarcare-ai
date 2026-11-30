// Knowledge-base controller (admin interface): document CRUD, starter guides, indexing and
// retrieval testing. Indexed passages are later reused by the customer-support chatbot.
import mongoose from 'mongoose';
import KnowledgeDoc from '../models/KnowledgeDoc.js';
import KnowledgeChunk from '../models/KnowledgeChunk.js';
import cloudinary, { uploadBuffer } from '../config/cloudinary.js';
import { ApiError } from '../utils/ApiError.js';
import { escapeRegex } from '../utils/helpers.js';
import { extractKnowledgeFile, indexKnowledgeDocument, searchKnowledge, STARTER_DOCUMENTS } from '../services/knowledge.js';

// Finds one document, including its editable source text when requested.
async function findDocument(id, withContent = false) {
  if (!mongoose.isValidObjectId(id)) throw ApiError.notFound('Knowledge document not found');
  let query = KnowledgeDoc.findById(id).populate('uploadedBy', 'name');
  if (withContent) query = query.select('+content');
  const doc = await query;
  if (!doc) throw ApiError.notFound('Knowledge document not found');
  return doc;
}

// GET /api/admin/knowledge-base — filtered documents and counts.
export async function listDocuments(req, res) {
  const { type, status, q } = req.query;
  const filter = {};
  if (['manual', 'faq', 'policy', 'guide', 'other'].includes(type)) filter.type = type;
  if (['processing', 'indexed', 'failed'].includes(status)) filter.status = status;
  if (q && String(q).trim()) filter.title = new RegExp(escapeRegex(String(q).trim()), 'i');

  const [documents, statusCounts, typeCounts] = await Promise.all([
    KnowledgeDoc.find(filter).sort({ updatedAt: -1 }).populate('uploadedBy', 'name').lean(),
    KnowledgeDoc.aggregate([{ $group: { _id: '$status', count: { $sum: 1 } } }]),
    KnowledgeDoc.aggregate([{ $group: { _id: '$type', count: { $sum: 1 } } }]),
  ]);
  res.json({
    success: true,
    documents,
    counts: {
      status: Object.fromEntries(statusCounts.map((row) => [row._id, row.count])),
      type: Object.fromEntries(typeCounts.map((row) => [row._id, row.count])),
      total: await KnowledgeDoc.countDocuments(),
    },
  });
}

// GET /api/admin/knowledge-base/:id — one document with its editable source text.
export async function getDocument(req, res) {
  const document = await findDocument(req.params.id, true);
  res.json({ success: true, document });
}

// POST /api/admin/knowledge-base — creates and indexes pasted text or an uploaded file.
export async function createDocument(req, res) {
  let content = req.body.content || '';
  let upload;
  if (req.file) {
    content = await extractKnowledgeFile(req.file);
    if (!content) throw ApiError.badRequest('No readable text was found in this file');
    upload = await uploadBuffer(req.file.buffer, {
      resource_type: 'raw',
      folder: 'solarcare/knowledge-base',
      use_filename: true,
      unique_filename: true,
      filename_override: req.file.originalname,
    });
  }
  if (!String(content).trim()) throw ApiError.badRequest('Paste document text or upload a PDF, TXT or Markdown file');

  const document = await KnowledgeDoc.create({
    title: req.body.title,
    type: req.body.type,
    sourceKind: req.file ? 'file' : 'text',
    sourceUrl: upload?.secure_url,
    sourcePublicId: upload?.public_id,
    originalFilename: req.file?.originalname,
    mimeType: req.file?.mimetype,
    content,
    uploadedBy: req.user._id,
  });
  try {
    await indexKnowledgeDocument(document, content);
  } catch (error) {
    throw new ApiError(502, `Document was saved but indexing failed: ${error.message}`);
  }
  await document.populate('uploadedBy', 'name');
  res.status(201).json({ success: true, document });
}

// PATCH /api/admin/knowledge-base/:id — changes metadata and re-indexes edited text.
export async function updateDocument(req, res) {
  const document = await findDocument(req.params.id, true);
  if (req.body.title !== undefined) document.title = req.body.title;
  if (req.body.type !== undefined) document.type = req.body.type;
  if (req.body.content !== undefined) {
    document.sourceKind = document.sourceKind === 'starter' ? 'starter' : 'text';
    try {
      await indexKnowledgeDocument(document, req.body.content);
    } catch (error) {
      throw new ApiError(502, `Changes were saved but indexing failed: ${error.message}`);
    }
  } else {
    await document.save();
  }
  await document.populate('uploadedBy', 'name');
  res.json({ success: true, document });
}

// POST /api/admin/knowledge-base/:id/reindex — retries embeddings from stored source text.
export async function reindexDocument(req, res) {
  const document = await findDocument(req.params.id, true);
  if (!document.content) throw ApiError.badRequest('This document has no stored text to index');
  try {
    await indexKnowledgeDocument(document, document.content);
  } catch (error) {
    throw new ApiError(502, `Indexing failed: ${error.message}`);
  }
  res.json({ success: true, document });
}

// DELETE /api/admin/knowledge-base/:id — removes the document, chunks and uploaded source file.
export async function deleteDocument(req, res) {
  const document = await findDocument(req.params.id);
  await KnowledgeChunk.deleteMany({ doc: document._id });
  await document.deleteOne();
  if (document.sourcePublicId) {
    cloudinary.uploader.destroy(document.sourcePublicId, { resource_type: 'raw' }).catch((error) => {
      console.warn(`[knowledge] source cleanup failed: ${error.message}`);
    });
  }
  res.json({ success: true, message: 'Knowledge document deleted' });
}

// POST /api/admin/knowledge-base/starter — installs missing project-owned FAQ/policy guides.
export async function installStarterDocuments(req, res) {
  const existing = await KnowledgeDoc.find({ title: { $in: STARTER_DOCUMENTS.map((doc) => doc.title) } }, 'title').lean();
  const existingTitles = new Set(existing.map((doc) => doc.title));
  const created = [];
  const failed = [];
  for (const starter of STARTER_DOCUMENTS) {
    if (existingTitles.has(starter.title)) continue;
    const document = await KnowledgeDoc.create({ ...starter, sourceKind: 'starter', content: starter.content, uploadedBy: req.user._id });
    try {
      await indexKnowledgeDocument(document, starter.content);
      created.push({ id: document._id, title: document.title, chunks: document.chunkCount });
    } catch (error) {
      failed.push({ id: document._id, title: document.title, error: error.message });
    }
  }
  res.status(created.length ? 201 : 200).json({ success: true, created, existing: [...existingTitles], failed });
}

// POST /api/admin/knowledge-base/search — admin retrieval test used before chatbot wiring.
export async function testSearch(req, res) {
  const results = await searchKnowledge(req.body.query, req.body.limit || 5);
  res.json({ success: true, query: req.body.query, results });
}
