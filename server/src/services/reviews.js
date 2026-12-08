// Reviews service (reviews module): saves a customer's rating of one completed job, for the
// website and for WhatsApp (one review per job). The stars are stored as given; Gemini adds
// sentiment and themes (keyword rule only if Gemini fails). A rating of 1 or 2 stars alerts the
// admin by email and WhatsApp.
import mongoose from 'mongoose';
import Review from '../models/Review.js';
import Appointment from '../models/Appointment.js';
import TechnicianProfile from '../models/TechnicianProfile.js';
import { ApiError } from '../utils/ApiError.js';
import { runInBackground } from '../utils/helpers.js';
import { analyzeReview } from './ai.js';
import { CATEGORY_LABELS } from './tickets.js';
import { notifyLowRating } from './notify.js';
import { emitLowRating } from './events.js';

export const LOW_RATING_STARS = 2; // this many stars or fewer alerts the admin

// ---- Keyword fallback (used only when Gemini fails, or when the review has no words) ----
const POSITIVE_WORDS = /\b(great|excellent|good|professional|clean|quick|fast|on time|punctual|polite|helpful|recommend|satisfied|happy|neat|friendly|thank\w*)\b/gi;
const NEGATIVE_WORDS = /\b(late|delay\w*|slow|rude|dirty|mess\w*|broke\w*|damage\w*|poor|bad|worst|unprofessional|not working|problem\w*|issue\w*|expensive|overcharg\w*|disappoint\w*)\b/gi;
const THEME_WORDS = {
  punctuality: /on time|late|delay|punctual/i,
  'clean work': /clean|mess|dirty|neat/i,
  communication: /explain|call|inform|communicat|polite|rude/i,
  'technical skill': /professional|skill|expert|fixed|wiring|working/i,
  price: /price|cost|expensive|cheap|charge/i,
  speed: /quick|fast|slow/i,
};

// Sentiment and themes from keywords (and the stars when the words are balanced).
function keywordAnalysis(stars, text = '') {
  const positive = (text.match(POSITIVE_WORDS) || []).length;
  const negative = (text.match(NEGATIVE_WORDS) || []).length;
  let sentiment;
  if (positive > negative) sentiment = 'positive';
  else if (negative > positive) sentiment = 'negative';
  else sentiment = stars >= 4 ? 'positive' : stars === 3 ? 'neutral' : 'negative';
  const themes = Object.entries(THEME_WORDS)
    .filter(([, re]) => re.test(text))
    .map(([theme]) => theme)
    .slice(0, 4);
  return { sentiment, themes };
}

// Sentiment and themes of a review: Gemini reads the words; stars alone need no AI call.
async function analyseReview({ stars, text, jobType }) {
  if (!text) return { ...keywordAnalysis(stars), analyzedBy: 'keywords' };
  try {
    return { ...(await analyzeReview({ stars, text, jobType })), analyzedBy: 'gemini' };
  } catch (err) {
    console.warn('[reviews] Gemini analysis failed, using keywords:', err.message);
    return { ...keywordAnalysis(stars, text), analyzedBy: 'keywords' };
  }
}

// Recalculates a technician's average rating and review count from all their reviews.
async function refreshTechnicianRating(technicianId) {
  const [stats] = await Review.aggregate([
    { $match: { technician: new mongoose.Types.ObjectId(String(technicianId)) } },
    { $group: { _id: null, avg: { $avg: '$stars' }, count: { $sum: 1 } } },
  ]);
  await TechnicianProfile.updateOne(
    { user: technicianId },
    { $set: { ratingAvg: stats ? Math.round(stats.avg * 100) / 100 : 0, ratingCount: stats?.count || 0 } },
  );
}

// Short description of a job for lists ("Installation · SC-2026-0001" or "Service visit · TK-…").
export function jobLabel(appt) {
  if (appt.type === 'service') return `Service visit${appt.ticket ? ` · ${appt.ticket.ticketId} (${CATEGORY_LABELS[appt.ticket.category]})` : ''}`;
  return `Installation${appt.order ? ` · ${appt.order.orderId}` : ''}`;
}

// Tells the admin about a 1 or 2 star rating: email (Brevo) + WhatsApp (event for n8n).
async function alertLowRating(review) {
  const job = await Appointment.findById(review.appointment)
    .populate('customer', 'name phone')
    .populate('technician', 'name')
    .populate('order', 'orderId')
    .populate('ticket', 'ticketId category')
    .lean();
  if (!job) return;
  const details = { review, customer: job.customer, technician: job.technician, jobName: jobLabel(job) };
  emitLowRating(details);
  await notifyLowRating(details);
}

/**
 * Saves the customer's rating of one completed job (once per job). Used by the website (stars +
 * words) and by WhatsApp (stars first; the words follow through addReviewText).
 * @throws ApiError when the job is not the customer's, not completed or already reviewed
 */
export async function saveReview({ customerId, appointmentId, stars, text = '', source = 'web' }) {
  const job = await Appointment.findOne({ _id: appointmentId, customer: customerId });
  if (!job) throw ApiError.notFound('This job was not found in your account');
  if (job.status !== 'completed') throw ApiError.conflict('You can review a job once it is completed');
  if (await Review.exists({ appointment: job._id })) throw ApiError.conflict('You have already reviewed this job');

  const words = String(text || '').trim().slice(0, 2000);
  const review = await Review.create({
    customer: customerId,
    technician: job.technician,
    appointment: job._id,
    jobType: job.type,
    order: job.order,
    ticket: job.ticket,
    stars,
    text: words,
    source,
    ...(await analyseReview({ stars, text: words, jobType: job.type })),
  });
  await refreshTechnicianRating(job.technician);
  if (stars <= LOW_RATING_STARS) runInBackground(alertLowRating(review), 'Low rating alert');
  return review;
}

// Adds the customer's words to a rating that was given as stars only (WhatsApp). The Gemini
// analysis runs in the background so the chat is answered at once; a low rating alerts the admin
// again, now with the words. Returns the review, or null when there is nothing to add to.
export async function addReviewText({ customerId, appointmentId, text }) {
  const words = String(text || '').trim().slice(0, 2000);
  const review = await Review.findOne({ appointment: appointmentId, customer: customerId });
  if (!review || review.text || !words) return null;
  review.text = words;
  await review.save();
  runInBackground((async () => {
    Object.assign(review, await analyseReview({ stars: review.stars, text: words, jobType: review.jobType }));
    await review.save();
    if (review.stars <= LOW_RATING_STARS) await alertLowRating(review);
  })(), 'Review analysis');
  return review;
}
