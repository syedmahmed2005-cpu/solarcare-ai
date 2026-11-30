// KnowledgeDoc model (knowledge base, Day 3): an uploaded manual, FAQ or policy document
// used by the AI assistant.
import mongoose from 'mongoose';

const knowledgeDocSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    type: { type: String, enum: ['manual', 'faq', 'policy', 'guide', 'other'], default: 'other' },
    sourceKind: { type: String, enum: ['starter', 'text', 'file'], default: 'text' },
    sourceUrl: String, // Cloudinary URL of the uploaded file
    sourcePublicId: String,
    originalFilename: String,
    mimeType: String,
    content: { type: String, select: false }, // kept for editing and re-indexing
    characterCount: { type: Number, default: 0 },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    chunkCount: { type: Number, default: 0 },
    status: { type: String, enum: ['processing', 'indexed', 'failed'], default: 'processing' },
    error: String,
  },
  { timestamps: true },
);

export default mongoose.model('KnowledgeDoc', knowledgeDocSchema);
