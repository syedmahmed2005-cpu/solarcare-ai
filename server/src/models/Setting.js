import mongoose from 'mongoose';

// Admin-editable key/value settings (advance %, WhatsApp numbers, estimator constants).
const settingSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, trim: true },
    value: mongoose.Schema.Types.Mixed,
    description: String,
  },
  { timestamps: true },
);

settingSchema.statics.getValue = async function getValue(key, fallback = null) {
  const doc = await this.findOne({ key }).lean();
  return doc ? doc.value : fallback;
};

settingSchema.statics.setValue = function setValue(key, value, description) {
  return this.findOneAndUpdate(
    { key },
    { $set: { value, ...(description ? { description } : {}) } },
    { upsert: true, returnDocument: 'after' },
  );
};

export default mongoose.model('Setting', settingSchema);
