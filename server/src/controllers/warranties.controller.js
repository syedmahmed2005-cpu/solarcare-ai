// Warranties module controller (customer interface): the customer's warranties with equipment,
// start and end dates, days left and status, and one warranty for the printable page.
// Warranties are created automatically when an installation is completed (Warranty.activateForOrder).
import mongoose from 'mongoose';
import Warranty from '../models/Warranty.js';
import { ApiError } from '../utils/ApiError.js';

const DAY_MS = 86400000;

// Whole days from now until `date` (0 when it has passed).
const daysLeft = (date, now) => Math.max(0, Math.ceil((new Date(date) - now) / DAY_MS));

// Adds days left and the current status to a warranty and each equipment line.
function warrantyView(w) {
  const now = new Date();
  const status = w.status === 'void' ? 'void' : new Date(w.endDate) > now ? 'active' : 'expired';
  return {
    ...w,
    status,
    daysLeft: status === 'active' ? daysLeft(w.endDate, now) : 0,
    equipment: (w.equipment || []).map((e) => ({
      ...e,
      status: status !== 'void' && new Date(e.endDate) > now ? 'active' : 'expired',
      daysLeft: daysLeft(e.endDate, now),
    })),
  };
}

const ORDER_FIELDS = 'orderId system package address installation.completedAt installation.receiptNo installation.technician';

// GET /api/customer/warranties — all the customer's warranties, newest first.
export async function listMyWarranties(req, res) {
  const warranties = await Warranty.find({ customer: req.user._id })
    .sort({ startDate: -1 })
    .populate({ path: 'order', select: ORDER_FIELDS, populate: { path: 'package', select: 'name capacityKw' } })
    .lean();
  res.json({ success: true, warranties: warranties.map(warrantyView) });
}

// GET /api/customer/warranties/:id — one warranty with the customer and installer (printable page).
export async function getMyWarranty(req, res) {
  if (!mongoose.isValidObjectId(req.params.id)) throw ApiError.notFound('Warranty not found');
  const warranty = await Warranty.findOne({ _id: req.params.id, customer: req.user._id })
    .populate({
      path: 'order',
      select: ORDER_FIELDS,
      populate: [
        { path: 'package', select: 'name capacityKw' },
        { path: 'installation.technician', select: 'name' },
      ],
    })
    .populate('customer', 'name email phone')
    .lean();
  if (!warranty) throw ApiError.notFound('Warranty not found');
  res.json({ success: true, warranty: warrantyView(warranty) });
}
