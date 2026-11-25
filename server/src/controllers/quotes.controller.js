// Quotes module controller: the Smart Requirement Form estimator (public) and
// saved quotes in the customer interface. The calculation itself lives in services/estimator.js.
import mongoose from 'mongoose';
import Quote from '../models/Quote.js';
import { ApiError } from '../utils/ApiError.js';
import { estimate, getEstimatorConfig } from '../services/estimator.js';

const PACKAGE_FIELDS = 'name capacityKw systemType price panels inverter battery warrantyYears specs';
// Populates the recommended package and the package of each option card.
const QUOTE_POPULATE = [
  { path: 'result.package', select: PACKAGE_FIELDS },
  { path: 'result.options.package', select: PACKAGE_FIELDS },
];

// GET /api/estimator/config — appliance list and constants for the form (public).
export async function estimatorConfig(req, res) {
  res.json({ success: true, config: await getEstimatorConfig() });
}

// POST /api/estimator/estimate — calculates a recommendation without saving it (public).
export async function runEstimate(req, res) {
  res.json({ success: true, inputs: req.body, result: await estimate(req.body) });
}

// POST /api/customer/quotes — recalculates on the server and saves the quote with the
// option card the customer chose ('recommended' or 'budget') (customer).
export async function saveQuote(req, res) {
  const { option, ...inputs } = req.body;
  const result = await estimate(inputs);
  if (!result.options.some((o) => o.key === option)) {
    throw ApiError.badRequest('This option is not available for your inputs. Please calculate the estimate again.');
  }
  const quote = await Quote.create({
    customer: req.user._id,
    inputs,
    result: {
      ...result,
      package: result.package._id,
      options: result.options.map((o) => ({ ...o, package: o.package._id })),
    },
    selectedOption: option,
    status: 'saved',
  });
  await quote.populate(QUOTE_POPULATE);
  res.status(201).json({ success: true, quote });
}

// GET /api/customer/quotes — the customer's saved quotes, newest first.
export async function listMyQuotes(req, res) {
  const quotes = await Quote.find({ customer: req.user._id })
    .sort({ createdAt: -1 })
    .populate(QUOTE_POPULATE)
    .populate('order', 'orderId status')
    .lean();
  res.json({ success: true, quotes });
}

// GET /api/customer/quotes/:id — one of the customer's quotes.
export async function getMyQuote(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw ApiError.notFound('Quote not found');
  const quote = await Quote.findOne({ _id: req.params.id, customer: req.user._id })
    .populate(QUOTE_POPULATE)
    .populate('order', 'orderId status')
    .lean();
  if (!quote) throw ApiError.notFound('Quote not found');
  res.json({ success: true, quote });
}
