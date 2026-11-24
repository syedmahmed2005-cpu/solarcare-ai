// Counter model (shared): atomic sequence numbers for readable IDs such as
// SC-2026-0001 (orders) and TK-2026-0001 (tickets).
import mongoose from 'mongoose';

const counterSchema = new mongoose.Schema(
  {
    _id: { type: String, required: true }, // e.g. "order-2026"
    seq: { type: Number, default: 0 },
  },
  { versionKey: false },
);

// Increases the counter for `key` and returns the new number.
counterSchema.statics.next = async function next(key) {
  const doc = await this.findOneAndUpdate(
    { _id: key },
    { $inc: { seq: 1 } },
    { returnDocument: 'after', upsert: true },
  );
  return doc.seq;
};

// Builds "<PREFIX>-<YEAR>-<0001>" using a per-prefix, per-year counter.
export async function nextReadableId(prefix) {
  const year = new Date().getFullYear();
  const seq = await Counter.next(`${prefix.toLowerCase()}-${year}`);
  return `${prefix}-${year}-${String(seq).padStart(4, '0')}`;
}

const Counter = mongoose.model('Counter', counterSchema);
export default Counter;
