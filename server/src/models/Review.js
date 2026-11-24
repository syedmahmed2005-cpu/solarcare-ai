// Review model (reviews module, Day 3): the customer's own star rating and text; Gemini only
// adds sentiment and themes.
import mongoose from 'mongoose';

const reviewSchema = new mongoose.Schema(
  {
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    technician: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
    order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order' },
    ticket: { type: mongoose.Schema.Types.ObjectId, ref: 'Ticket' },
    stars: { type: Number, required: true, min: 1, max: 5 },
    text: { type: String, trim: true, maxlength: 2000 },
    sentiment: { type: String, enum: ['positive', 'neutral', 'negative'] },
    themes: [String],
  },
  { timestamps: true },
);

export default mongoose.model('Review', reviewSchema);
