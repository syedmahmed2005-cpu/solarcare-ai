// Review model (reviews module): the customer's own star rating and text for one completed
// installation or service visit (one review per job), given on the website or on WhatsApp.
// Gemini only adds sentiment and themes (keyword rule when Gemini fails); the stars are never changed.
import mongoose from 'mongoose';

export const SENTIMENTS = ['positive', 'neutral', 'negative'];

const reviewSchema = new mongoose.Schema(
  {
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    technician: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    appointment: { type: mongoose.Schema.Types.ObjectId, ref: 'Appointment', required: true, unique: true },
    jobType: { type: String, enum: ['installation', 'service'], required: true },
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
    ticket: { type: mongoose.Schema.Types.ObjectId, ref: 'Ticket' },
    stars: { type: Number, required: true, min: 1, max: 5 },
    text: { type: String, trim: true, maxlength: 2000 },
    source: { type: String, enum: ['web', 'whatsapp'], default: 'web' }, // where the customer rated
    sentiment: { type: String, enum: SENTIMENTS },
    themes: [String],
    analyzedBy: { type: String, enum: ['gemini', 'keywords'] },
  },
  { timestamps: true },
);

export default mongoose.model('Review', reviewSchema);
