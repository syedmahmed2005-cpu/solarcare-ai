// KnowledgeDoc model (knowledge base, Day 3): an uploaded manual, FAQ or policy document
// used by the AI assistant.
import mongoose from 'mongoose';

const knowledgeDocSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    type: { type: String, enum: ['manual', 'faq', 'policy', 'guide', 'other'], default: 'other' },
    sourceUrl: String, // Cloudinary URL of the uploaded file
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    chunkCount: { type: Number, default: 0 },
    status: { type: String, enum: ['processing', 'indexed', 'failed'], default: 'processing' },
    error: String,
  },
  { timestamps: true },
);

export default mongoose.model('KnowledgeDoc', knowledgeDocSchema);
