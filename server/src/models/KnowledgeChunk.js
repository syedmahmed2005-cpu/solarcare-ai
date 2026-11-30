// KnowledgeChunk model (knowledge base, Day 3): one searchable piece of a document with its
// 3072-dimension gemini-embedding-001 vector for RAG search.
import mongoose from 'mongoose';

// The Atlas Vector Search index on `embedding` must use numDimensions: 3072.
const knowledgeChunkSchema = new mongoose.Schema(
  {
    doc: { type: mongoose.Schema.Types.ObjectId, ref: 'KnowledgeDoc', required: true, index: true },
    index: { type: Number, required: true },
    text: { type: String, required: true },
    embedding: { type: [Number], select: false },
  },
  { timestamps: true },
);

knowledgeChunkSchema.index({ doc: 1, index: 1 }, { unique: true });

export default mongoose.model('KnowledgeChunk', knowledgeChunkSchema);
