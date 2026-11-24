import mongoose from 'mongoose';

// One searchable piece of a KnowledgeDoc. `embedding` holds a 3072-dimension
// gemini-embedding-001 vector; the Atlas Vector Search index must match that size.
const knowledgeChunkSchema = new mongoose.Schema(
  {
    doc: { type: mongoose.Schema.Types.ObjectId, ref: 'KnowledgeDoc', required: true, index: true },
    index: { type: Number, required: true },
    text: { type: String, required: true },
    embedding: { type: [Number], select: false },
  },
  { timestamps: true },
);

export default mongoose.model('KnowledgeChunk', knowledgeChunkSchema);
