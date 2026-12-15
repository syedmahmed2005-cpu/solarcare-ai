// Reviews module controller. Customer: jobs waiting for a review and the customer's reviews;
// rate a completed installation or service visit (1-5 stars + text, saved by services/reviews.js).
// Technician: own reviews and average rating. Admin: reviews with filters and a per-technician
// summary of recurring issues (Gemini). Internal (n8n): jobs due a rating request, and marking
// one as sent.
import mongoose from 'mongoose';
import Review, { SENTIMENTS } from '../models/Review.js';
import Appointment from '../models/Appointment.js';
import TechnicianProfile from '../models/TechnicianProfile.js';
import User from '../models/User.js';
import ChatSession from '../models/ChatSession.js';
import { ApiError } from '../utils/ApiError.js';
import { config } from '../config/env.js';
import { summarizeTechnicianReviews } from '../services/ai.js';
import { saveReview, jobLabel } from '../services/reviews.js';
import { withLanguages } from '../services/events.js';
import { STEP_FLOWS, FLOW_EXPIRY_HOURS } from '../services/whatsappFlows.js';
import { followUpMessagesToSend } from './notifications.controller.js';

// =====================================================================
// Customer interface
// =====================================================================

// GET /api/customer/reviews — completed jobs waiting for a review, and the customer's reviews.
export async function listMyReviews(req, res) {
  const [jobs, reviews] = await Promise.all([
    Appointment.find({ customer: req.user._id, status: 'completed' })
      .sort({ completedAt: -1 })
      .populate('technician', 'name')
      .populate('order', 'orderId')
      .populate('ticket', 'ticketId category')
      .select('type completedAt technician order ticket')
      .lean(),
    Review.find({ customer: req.user._id }).sort({ createdAt: -1 }).populate('technician', 'name').lean(),
  ]);
  const reviewed = new Set(reviews.map((r) => String(r.appointment)));
  const toReview = jobs.filter((j) => !reviewed.has(String(j._id))).map((j) => ({ ...j, label: jobLabel(j) }));
  const labels = Object.fromEntries(jobs.map((j) => [String(j._id), jobLabel(j)]));
  res.json({
    success: true,
    toReview,
    // Customers see their own stars and text; sentiment/themes are for the team.
    reviews: reviews.map(({ sentiment, themes, analyzedBy, ...r }) => ({ ...r, label: labels[String(r.appointment)] })),
  });
}

// POST /api/customer/reviews — rates one completed job (once).
export async function createReview(req, res) {
  const { appointmentId, stars, text } = req.body;
  const review = await saveReview({ customerId: req.user._id, appointmentId, stars, text, source: 'web' });
  res.status(201).json({ success: true, review: { _id: review._id, stars: review.stars, text: review.text, createdAt: review.createdAt } });
}

// =====================================================================
// Technician interface
// =====================================================================

// GET /api/technician/reviews — the technician's own reviews, average and star distribution.
export async function listMyTechnicianReviews(req, res) {
  const reviews = await Review.find({ technician: req.user._id })
    .sort({ createdAt: -1 })
    .populate('customer', 'name')
    .populate('order', 'orderId')
    .populate('ticket', 'ticketId')
    .lean();
  const distribution = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const r of reviews) distribution[r.stars] += 1;
  const avg = reviews.length ? reviews.reduce((sum, r) => sum + r.stars, 0) / reviews.length : 0;
  res.json({
    success: true,
    average: Math.round(avg * 100) / 100,
    count: reviews.length,
    distribution,
    reviews: reviews.map((r) => ({
      _id: r._id,
      stars: r.stars,
      text: r.text,
      themes: r.themes,
      sentiment: r.sentiment,
      jobType: r.jobType,
      createdAt: r.createdAt,
      customer: r.customer?.name?.split(' ')[0] || 'Customer',
      reference: r.ticket?.ticketId || r.order?.orderId,
    })),
  });
}

// =====================================================================
// Admin interface
// =====================================================================

// GET /api/admin/reviews?technician=&sentiment=&stars=&jobType= — reviews plus a summary per technician.
export async function listReviews(req, res) {
  const { technician, sentiment, stars, jobType } = req.query;
  const filter = {};
  if (technician && mongoose.isValidObjectId(technician)) filter.technician = technician;
  if (SENTIMENTS.includes(sentiment)) filter.sentiment = sentiment;
  if (/^[1-5]$/.test(stars || '')) filter.stars = Number(stars);
  if (jobType === 'installation' || jobType === 'service') filter.jobType = jobType;

  const [reviews, perTech, technicians] = await Promise.all([
    Review.find(filter)
      .sort({ createdAt: -1 })
      .limit(200)
      .populate('customer', 'name')
      .populate('technician', 'name')
      .populate('order', 'orderId')
      .populate('ticket', 'ticketId')
      .lean(),
    Review.aggregate([
      {
        $group: {
          _id: '$technician',
          average: { $avg: '$stars' },
          count: { $sum: 1 },
          positive: { $sum: { $cond: [{ $eq: ['$sentiment', 'positive'] }, 1, 0] } },
          neutral: { $sum: { $cond: [{ $eq: ['$sentiment', 'neutral'] }, 1, 0] } },
          negative: { $sum: { $cond: [{ $eq: ['$sentiment', 'negative'] }, 1, 0] } },
          oneStar: { $sum: { $cond: [{ $eq: ['$stars', 1] }, 1, 0] } },
          fiveStar: { $sum: { $cond: [{ $eq: ['$stars', 5] }, 1, 0] } },
        },
      },
    ]),
    User.find({ role: 'technician' }, 'name isActive').sort({ name: 1 }).lean(),
  ]);
  const profiles = await TechnicianProfile.find({ user: { $in: technicians.map((t) => t._id) } }, 'user reviewSummary').lean();
  const statsOf = Object.fromEntries(perTech.map((p) => [String(p._id), p]));
  const summaryOf = Object.fromEntries(profiles.map((p) => [String(p.user), p.reviewSummary]));

  res.json({
    success: true,
    reviews,
    technicians: technicians.map((t) => {
      const st = statsOf[String(t._id)];
      return {
        _id: t._id,
        name: t.name,
        isActive: t.isActive,
        average: st ? Math.round(st.average * 100) / 100 : 0,
        count: st?.count || 0,
        oneStar: st?.oneStar || 0,
        fiveStar: st?.fiveStar || 0,
        sentiment: { positive: st?.positive || 0, neutral: st?.neutral || 0, negative: st?.negative || 0 },
        summary: summaryOf[String(t._id)]?.generatedAt ? summaryOf[String(t._id)] : null,
      };
    }),
  });
}

// POST /api/admin/reviews/summary/:technicianId — Gemini summary of recurring issues and strengths
// (from the latest 30 reviews); if Gemini fails, the most common themes of weaker reviews.
export async function generateTechnicianSummary(req, res) {
  const { technicianId } = req.params;
  if (!mongoose.isValidObjectId(technicianId)) throw ApiError.notFound('Technician not found');
  const technician = await User.findOne({ _id: technicianId, role: 'technician' }, 'name');
  if (!technician) throw ApiError.notFound('Technician not found');
  const reviews = await Review.find({ technician: technicianId }).sort({ createdAt: -1 }).limit(30).lean();
  if (!reviews.length) throw ApiError.conflict(`${technician.name} has no reviews yet`);

  let summary;
  try {
    summary = { ...(await summarizeTechnicianReviews({ technicianName: technician.name, reviews })), generatedBy: 'gemini' };
  } catch (err) {
    console.warn('[reviews] Gemini summary failed, using themes:', err.message);
    const count = (list) => {
      const c = {};
      for (const r of list) for (const t of r.themes || []) c[t] = (c[t] || 0) + 1;
      return Object.entries(c).sort((a, b) => b[1] - a[1]).map(([t, n]) => `${t} (${n})`);
    };
    const weak = reviews.filter((r) => r.sentiment !== 'positive' || r.stars <= 3);
    const strong = reviews.filter((r) => r.sentiment === 'positive' && r.stars >= 4);
    summary = {
      summary: `Based on the themes of ${reviews.length} review${reviews.length > 1 ? 's' : ''} (Gemini was unavailable).`,
      issues: count(weak).slice(0, 5),
      strengths: count(strong).slice(0, 5),
      generatedBy: 'themes',
    };
  }
  const reviewSummary = { ...summary, reviewCount: reviews.length, generatedAt: new Date() };
  await TechnicianProfile.updateOne({ user: technicianId }, { $set: { reviewSummary } });
  res.json({ success: true, technician: { _id: technician._id, name: technician.name }, summary: reviewSummary });
}

// =====================================================================
// Internal (n8n): rating requests
// =====================================================================

// GET /api/internal/reviews/requests-due?days=14 — completed jobs in the last N days with no
// review and no rating request sent yet, with what the request message needs. The customer can
// answer the WhatsApp request with 1 to 5 in the chat (see the WhatsApp controller).
export async function listRatingRequestsDue(req, res) {
  const days = Math.min(60, Math.max(1, Number(req.query.days) || 14));
  const since = new Date(Date.now() - days * 86400000);
  const jobs = await Appointment.find({ status: 'completed', completedAt: { $gte: since }, ratingRequestSentAt: { $exists: false } })
    .populate('customer', 'name email phone')
    .populate('technician', 'name')
    .populate('order', 'orderId')
    .populate('ticket', 'ticketId category')
    .lean();
  const reviewed = new Set((await Review.find({ appointment: { $in: jobs.map((j) => j._id) } }, 'appointment').lean()).map((r) => String(r.appointment)));
  // A customer in the middle of a WhatsApp step flow (for example a technician booking) is asked
  // on a later run, so the "reply 1 to 5" request never lands inside another question.
  const busySessions = await ChatSession.find({
    channel: 'whatsapp',
    phone: { $in: jobs.map((j) => j.customer?.phone).filter(Boolean) },
    'flow.name': { $in: STEP_FLOWS },
    'flow.updatedAt': { $gte: new Date(Date.now() - FLOW_EXPIRY_HOURS * 3600000) },
  }, 'phone').lean();
  const busy = new Set(busySessions.map((s) => s.phone));
  const base = config.clientUrl;
  const due = jobs
    .filter((j) => !reviewed.has(String(j._id)) && !busy.has(j.customer?.phone))
    .map((j) => ({
      appointmentId: j._id,
      jobType: j.type,
      job: jobLabel(j),
      completedAt: j.completedAt,
      technician: j.technician?.name,
      customer: j.customer && { name: j.customer.name, email: j.customer.email, phone: j.customer.phone },
      reviewUrl: `${base}/customer/reviews?job=${j._id}`,
    }));
  const customers = await withLanguages(due.map((j) => j.customer || {}));
  res.json({ success: true, days, count: due.length, jobs: due.map((j, i) => ({ ...j, customer: j.customer && customers[i] })) });
}

// POST /api/internal/reviews/requests/:appointmentId/sent — n8n marks a rating request as sent
// (only once: n8n marks before sending and skips the job when alreadySent is true).
export async function markRatingRequestSent(req, res) {
  if (!mongoose.isValidObjectId(req.params.appointmentId)) throw ApiError.notFound('Job not found');
  const job = await Appointment.findOneAndUpdate(
    { _id: req.params.appointmentId, status: 'completed', ratingRequestSentAt: { $exists: false } },
    { $set: { ratingRequestSentAt: new Date() } },
    { returnDocument: 'after' },
  );
  // `send`: the messages still to go out (all on the first run, only the failed ones on a retry).
  if (job) return res.json({ success: true, appointmentId: job._id, alreadySent: false, ratingRequestSentAt: job.ratingRequestSentAt, send: followUpMessagesToSend(job, 'rating') });
  const existing = await Appointment.findOne({ _id: req.params.appointmentId, status: 'completed' }, 'ratingRequestSentAt').lean();
  if (!existing) throw ApiError.notFound('Completed job not found');
  res.json({ success: true, appointmentId: existing._id, alreadySent: true, ratingRequestSentAt: existing.ratingRequestSentAt });
}
