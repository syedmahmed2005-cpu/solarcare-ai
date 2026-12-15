// Order model (orders module): a customer's order with readable ID (SC-2026-0001), status
// timeline, advance payment and its history, and the installation details.
import mongoose from 'mongoose';
import { nextReadableId } from './Counter.js';

// Tracking timeline: Pending -> Payment Verified -> Scheduled -> In Progress -> Completed
export const ORDER_STATUSES = ['pending', 'payment_verified', 'scheduled', 'in_progress', 'completed', 'cancelled'];
export const PAYMENT_STATUSES = ['not_submitted', 'submitted', 'partially_paid', 'verified', 'fully_paid', 'rejected'];

const orderSchema = new mongoose.Schema(
  {
    orderId: { type: String, unique: true }, // SC-2026-0001
    customer: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    package: { type: mongoose.Schema.Types.ObjectId, ref: 'Package' }, // set when a fixed package is ordered
    quote: { type: mongoose.Schema.Types.ObjectId, ref: 'Quote' },
    // What was ordered: a fixed package, or a system designed by the estimator
    // (custom = true: panel kW, inverter sizes, price breakdown and the parts list for the stock check).
    system: {
      name: String, // "Home 5 kW" or "10.5 kW solar system"
      capacityKw: Number, // panel kW
      custom: { type: Boolean, default: false },
      panelCount: Number,
      panelWatts: Number,
      inverters: [Number], // inverter sizes in kW
      inverterLabel: String,
      breakdown: { panels: Number, inverter: Number, installation: Number },
      components: [{ _id: false, sku: String, quantity: Number }],
    },
    address: {
      line1: { type: String, required: true },
      area: String,
      city: { type: String, default: 'Lahore' },
      mapUrl: String,
    },
    preferredDate: Date,
    customerNotes: { type: String, maxlength: 500 },
    totalAmount: { type: Number, required: true, min: 0 },
    status: { type: String, enum: ORDER_STATUSES, default: 'pending', index: true },
    statusHistory: [
      {
        status: { type: String, enum: ORDER_STATUSES },
        note: String,
        by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        at: { type: Date, default: Date.now },
      },
    ],
    advancePercent: { type: Number, default: 30, min: 0, max: 100 },
    advanceAmount: Number,
    // Last day (Pakistan time) to pay the full order balance, set by an admin. Empty = no due date, never overdue.
    paymentDueDate: Date,
    payment: {
      reference: String,
      amount: Number,
      // Sum of all approved bank credits for this order. A customer may settle the
      // required advance in more than one transaction.
      receivedAmount: { type: Number, default: 0, min: 0 },
      proofUrl: String,
      status: { type: String, enum: PAYMENT_STATUSES, default: 'not_submitted' },
      submittedAt: Date,
      verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      verifiedAt: Date,
      rejectReason: String,
      rejectedAt: Date,
      receiptNo: String, // cumulative payment receipt, issued on the first verified amount
      verification: {
        method: { type: String, enum: ['admin', 'gmail_meezan'] },
        outcome: { type: String, enum: ['checking', 'matched', 'no_match', 'ambiguous', 'amount_mismatch', 'not_configured', 'unavailable'] },
        // New submissions stop at two checks; max 3 remains for historical records
        // created before the retry policy was shortened.
        attempts: { type: Number, min: 0, max: 3 },
        checkedAt: Date,
        nextRetryAt: Date,
        matchedEmailAt: Date,
        emailFingerprint: { type: String, index: { unique: true, sparse: true } },
      },
    },
    // Every payment event (submitted / verified / rejected), so earlier proofs are never lost.
    paymentHistory: [
      {
        _id: false,
        action: { type: String, enum: ['submitted', 'verified', 'rejected'] },
        reference: String,
        amount: Number,
        proofUrl: String,
        note: String,
        receivedTotal: Number,
        remainingAmount: Number,
        emailFingerprint: String,
        by: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        at: { type: Date, default: Date.now },
      },
    ],
    // Proofs that exhausted automatic checks wait here independently. Keeping
    // them out of `payment` lets the customer submit another instalment while
    // an earlier proof is awaiting an admin decision.
    paymentReviews: [
      {
        reference: String,
        amount: { type: Number, min: 0 },
        proofUrl: String,
        submittedAt: Date,
        status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
        verification: {
          outcome: String,
          attempts: Number,
          checkedAt: Date,
          matchedEmailAt: Date,
          emailFingerprint: String,
        },
        reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        reviewedAt: Date,
        rejectReason: String,
      },
    ],
    installation: {
      technician: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      appointment: { type: mongoose.Schema.Types.ObjectId, ref: 'Appointment' },
      scheduledAt: Date,
      schedulingMethod: { type: String, enum: ['automatic', 'admin'] },
      completedAt: Date,
      photos: [String],
      notes: String,
      // Stock set aside for this installation when it was scheduled
      reservedItems: [{ _id: false, sku: String, name: String, quantity: Number }],
      receiptNo: String, // installation receipt, issued on completion (IR-2026-0001)
    },
    warranty: { type: mongoose.Schema.Types.ObjectId, ref: 'Warranty' }, // activated on completion
    // Service record: one entry per completed service visit
    serviceHistory: [
      {
        _id: false,
        date: Date,
        ticket: { type: mongoose.Schema.Types.ObjectId, ref: 'Ticket' },
        ticketId: String,
        appointment: { type: mongoose.Schema.Types.ObjectId, ref: 'Appointment' },
        technician: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
        technicianName: String,
        problem: String,
        workDone: String,
        photos: [String],
      },
    ],
  },
  { timestamps: true },
);

// Assign the readable order ID and initial history entry on creation.
orderSchema.pre('validate', async function assignOrderId() {
  if (this.isNew && !this.orderId) this.orderId = await nextReadableId('SC');
  if (this.isNew && !this.statusHistory?.length) this.statusHistory = [{ status: this.status, note: 'Awaiting verified advance payment' }];
  if (this.advanceAmount == null && this.totalAmount != null) {
    this.advanceAmount = Math.round((this.totalAmount * this.advancePercent) / 100);
  }
});

// Keep every approved bank alert reserved even after a later instalment replaces
// payment.verification on the order.
orderSchema.index({ 'paymentHistory.emailFingerprint': 1 }, { unique: true, sparse: true });
// A saved quote can have only one payment/order record in progress.
orderSchema.index({ quote: 1 }, { unique: true, sparse: true });

export default mongoose.model('Order', orderSchema);
