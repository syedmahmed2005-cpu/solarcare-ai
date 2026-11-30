// Knowledge-base service: extracts PDF/text files, splits documents into searchable chunks,
// creates Gemini embeddings and retrieves the closest approved passages for RAG.
import { PDFParse } from 'pdf-parse';
import KnowledgeDoc from '../models/KnowledgeDoc.js';
import KnowledgeChunk from '../models/KnowledgeChunk.js';
import { embedText } from './ai.js';

const MAX_CHUNK_CHARS = 1400;
const CHUNK_OVERLAP = 180;

// Project-owned starter content; equipment-specific manuals must come from manufacturers.
export const STARTER_DOCUMENTS = [
  {
    title: 'SolarCare customer FAQ',
    type: 'faq',
    content: `Solar estimates and quotations
SolarCare estimates are preliminary and remain subject to a physical site inspection, roof condition, shading, wiring condition and final technical confirmation. Estimated generation and savings depend on sunlight, weather, electricity tariff and net-metering rules.

Orders and advance payments
A customer can save an estimate or choose a standard package, then place an order with an installation address and preferred date. SolarCare issues a readable order number. The customer submits a bank-transfer reference and proof image for the configured advance amount. An administrator verifies or rejects the proof before scheduling.

Installation tracking
Order stages are Pending, Payment Verified, Scheduled, In Progress and Completed. Scheduling depends on verified payment, technician availability and stock. The customer can follow the timeline in the portal.

Receipts, warranty and support
Payment and installation receipts appear in the customer portal. Warranty starts when installation is completed. A customer should report a problem through Support Tickets with the order number, a clear description and photos when safe to take them. Safety-related complaints are escalated for a technician visit.`,
  },
  {
    title: 'Solar electrical safety guide',
    type: 'guide',
    content: `Stop self-service troubleshooting when there are sparks, smoke, a burning smell, melted or exposed wires, electric shock, unusual heat, fire, water near electrical equipment, or a breaker that repeatedly trips. Keep people away from the equipment and do not touch panels, cables, breakers or the inverter casing.

If it can be done without approaching the hazard, use the clearly labelled solar isolator or main supply switch. Do not open an inverter, distribution box or battery enclosure. Do not attempt temporary wiring repairs. For smoke, fire, shock or immediate danger, leave the area and contact local emergency services.

Report the issue in SolarCare Support Tickets and include the order number, what happened, when it started and any visible error code. Only take a photo from a safe distance. SolarCare will classify the case as safety-related and arrange qualified technical support.`,
  },
  {
    title: 'SolarCare warranty and service policy',
    type: 'policy',
    content: `Warranty coverage begins on the recorded installation completion date. The customer's warranty certificate lists each covered item, its model or specification, the coverage period and the valid-until date. The periods configured by SolarCare for panels, inverter, battery and installation workmanship are applied when the warranty is activated.

Coverage includes manufacturing defects in listed equipment and SolarCare installation workmanship for the periods shown on the certificate. Coverage does not include misuse, unauthorised repairs or modifications, deliberate damage, natural disasters, or grid electrical surges unless a written product warranty explicitly includes them.

To request service, the customer should open a Support Ticket in the portal using the related order. SolarCare records the complaint, warranty status, messages, appointment, technician notes and service outcome. Safety complaints cannot be closed as resolved until the required technician visit is completed.`,
  },
  {
    title: 'Preventive solar maintenance guide',
    type: 'guide',
    content: `Check the monitoring app or inverter display regularly for unexpected drops in generation or repeated error codes. Compare performance over similar sunny days instead of expecting identical production every day. Weather, dust, shade and seasonal daylight change output.

Inspect panels only from a safe ground-level position. Do not climb onto a roof, touch wiring or open electrical equipment. Arrange trained cleaning or maintenance when panels have visible heavy dust, bird droppings or debris. Avoid abrasive tools and unsafe high-pressure cleaning.

Keep the inverter area dry, ventilated and free from stored objects. Never cover ventilation openings. Report unusual noise, heat, smell, warning lights or repeated shutdowns through a Support Ticket. Keep receipts, warranty records and service history in the SolarCare portal for future visits.`,
  },
];

// Normalises extracted text while keeping paragraph boundaries useful for retrieval.
export function normaliseKnowledgeText(text) {
  return String(text || '')
    .replace(/\r\n?/g, '\n')
    .replace(/[\t ]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// Splits text at paragraph/sentence boundaries with a small overlap for context continuity.
export function chunkKnowledgeText(text) {
  const clean = normaliseKnowledgeText(text);
  if (!clean) return [];
  const chunks = [];
  let start = 0;
  while (start < clean.length) {
    let end = Math.min(start + MAX_CHUNK_CHARS, clean.length);
    if (end < clean.length) {
      const paragraph = clean.lastIndexOf('\n\n', end);
      const sentence = clean.lastIndexOf('. ', end);
      const boundary = Math.max(paragraph > start + 700 ? paragraph : -1, sentence > start + 700 ? sentence + 1 : -1);
      if (boundary > start) end = boundary;
    }
    const chunk = clean.slice(start, end).trim();
    if (chunk) chunks.push(chunk);
    if (end >= clean.length) break;
    start = Math.max(start + 1, end - CHUNK_OVERLAP);
  }
  return chunks;
}

// Extracts searchable text from a PDF, TXT or Markdown upload held in memory.
export async function extractKnowledgeFile(file) {
  if (file.mimetype === 'application/pdf' || file.originalname.toLowerCase().endsWith('.pdf')) {
    const parser = new PDFParse({ data: new Uint8Array(file.buffer) });
    try {
      const result = await parser.getText();
      return normaliseKnowledgeText(result.text);
    } finally {
      await parser.destroy();
    }
  }
  return normaliseKnowledgeText(file.buffer.toString('utf8'));
}

// Replaces a document's chunks only after every new embedding has been created successfully.
export async function indexKnowledgeDocument(doc, content = doc.content) {
  const clean = normaliseKnowledgeText(content);
  const chunks = chunkKnowledgeText(clean);
  if (clean.length < 80 || !chunks.length) throw new Error('Document needs at least 80 characters of useful text');

  doc.content = clean;
  doc.characterCount = clean.length;
  doc.status = 'processing';
  doc.error = undefined;
  await doc.save();

  try {
    const indexed = [];
    for (let index = 0; index < chunks.length; index += 1) {
      const embedding = await embedText(`${doc.title}\n\n${chunks[index]}`, 'RETRIEVAL_DOCUMENT');
      indexed.push({ doc: doc._id, index, text: chunks[index], embedding });
    }
    await KnowledgeChunk.deleteMany({ doc: doc._id });
    await KnowledgeChunk.insertMany(indexed);
    doc.chunkCount = indexed.length;
    doc.status = 'indexed';
    doc.error = undefined;
    await doc.save();
    return doc;
  } catch (error) {
    doc.status = 'failed';
    doc.error = String(error.message || error).slice(0, 500);
    await doc.save().catch(() => {});
    throw error;
  }
}

// Cosine similarity for the Node fallback when an Atlas Vector Search index is unavailable.
function cosineSimilarity(a, b) {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let index = 0; index < Math.min(a.length, b.length); index += 1) {
    dot += a[index] * b[index];
    normA += a[index] * a[index];
    normB += b[index] * b[index];
  }
  return normA && normB ? dot / Math.sqrt(normA * normB) : 0;
}

// Returns the most relevant indexed passages; this same function will feed the chatbot.
export async function searchKnowledge(query, limit = 5) {
  const queryEmbedding = await embedText(query, 'RETRIEVAL_QUERY');
  const chunks = await KnowledgeChunk.find().select('+embedding').populate('doc', 'title type sourceUrl status').lean();
  return chunks
    .filter((chunk) => chunk.doc?.status === 'indexed' && chunk.embedding?.length)
    .map((chunk) => ({
      chunkId: chunk._id,
      text: chunk.text,
      score: cosineSimilarity(queryEmbedding, chunk.embedding),
      document: { id: chunk.doc._id, title: chunk.doc.title, type: chunk.doc.type, sourceUrl: chunk.doc.sourceUrl },
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((result) => ({ ...result, score: Math.round(result.score * 1000) / 1000 }));
}

// Keyword retrieval fallback used when the embedding service is temporarily unavailable.
export async function searchKnowledgeLexical(query, limit = 5) {
  const words = [...new Set(String(query).toLowerCase().match(/[a-z0-9]{3,}/g) || [])];
  if (!words.length) return [];
  const chunks = await KnowledgeChunk.find().populate('doc', 'title type sourceUrl status').lean();
  return chunks
    .filter((chunk) => chunk.doc?.status === 'indexed')
    .map((chunk) => {
      const haystack = `${chunk.doc.title} ${chunk.text}`.toLowerCase();
      const matches = words.filter((word) => haystack.includes(word)).length;
      return {
        chunkId: chunk._id,
        text: chunk.text,
        score: matches / words.length,
        document: { id: chunk.doc._id, title: chunk.doc.title, type: chunk.doc.type, sourceUrl: chunk.doc.sourceUrl },
      };
    })
    .filter((result) => result.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((result) => ({ ...result, score: Math.round(result.score * 1000) / 1000 }));
}
